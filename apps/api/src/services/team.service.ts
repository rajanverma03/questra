import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

async function assertTeamMembershipUnlocked(tx: Prisma.TransactionClient, teamId: string) {
  const lockedReg = await tx.competitionTeamRegistration.findFirst({
    where: {
      teamId,
      status: "REGISTERED",
      competition: {
        status: { in: ["REGISTRATION_CLOSED", "IN_PROGRESS", "COMPLETED"] },
      },
    },
    select: { id: true },
  });
  if (lockedReg) {
    throw new AppError(409, "TEAM_MEMBERSHIP_LOCKED", "Team membership is locked after competition registration closes");
  }
}

export async function createTeam(userId: string, name: string) {
  return prisma.$transaction(async (tx) => {
    const team = await tx.team.create({
      data: {
        name: name.trim(),
        leaderId: userId,
        status: "ACTIVE",
      },
    });

    await tx.teamMembership.create({
      data: {
        teamId: team.id,
        userId,
        role: "LEADER",
        status: "ACTIVE",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: userId,
        action: "TEAM_CREATED",
        resourceType: "Team",
        resourceId: team.id,
        after: { name: team.name },
      },
      tx
    );

    return team;
  });
}

export async function inviteTeamMember(params: {
  teamId: string;
  actorUserId: string;
  actorEmail: string;
  invitedEmail: string;
}) {
  const normalizedEmail = params.invitedEmail.trim().toLowerCase();
  if (normalizedEmail === params.actorEmail.trim().toLowerCase()) {
    throw new AppError(400, "SELF_INVITE_FORBIDDEN", "Cannot invite yourself");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM teams WHERE id = ${params.teamId} FOR UPDATE`;

    const team = await tx.team.findUnique({ where: { id: params.teamId } });
    if (!team || team.status !== "ACTIVE") {
      throw new AppError(404, "TEAM_NOT_FOUND", "Active team not found");
    }
    if (team.leaderId !== params.actorUserId) {
      throw new AppError(403, "LEADER_REQUIRED", "Only the team leader may invite members");
    }

    await assertTeamMembershipUnlocked(tx, params.teamId);

    const existingMember = await tx.teamMembership.findFirst({
      where: {
        teamId: params.teamId,
        status: "ACTIVE",
        user: { email: normalizedEmail },
      },
      select: { id: true },
    });
    if (existingMember) {
      throw new AppError(409, "ALREADY_TEAM_MEMBER", "User is already an active team member");
    }

    const invitation = await tx.teamInvitation.create({
      data: {
        teamId: params.teamId,
        invitedEmail: normalizedEmail,
        status: "PENDING",
        invitedById: params.actorUserId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "TEAM_INVITATION_CREATED",
        resourceType: "TeamInvitation",
        resourceId: invitation.id,
      },
      tx
    );

    return invitation;
  });
}

export async function acceptTeamInvitation(params: {
  invitationId: string;
  userId: string;
  userEmail: string;
}) {
  const initial = await prisma.teamInvitation.findUnique({
    where: { id: params.invitationId },
    select: { teamId: true },
  });
  if (!initial) {
    throw new AppError(404, "INVITATION_NOT_FOUND", "Team invitation not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM teams WHERE id = ${initial.teamId} FOR UPDATE`;

    const invitation = await tx.teamInvitation.findUnique({ where: { id: params.invitationId } });
    if (
      !invitation ||
      invitation.invitedEmail !== params.userEmail.trim().toLowerCase() ||
      invitation.status !== "PENDING" ||
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppError(404, "INVITATION_UNAVAILABLE", "Team invitation not found or expired");
    }

    const team = await tx.team.findUnique({ where: { id: invitation.teamId } });
    if (!team || team.status !== "ACTIVE") {
      throw new AppError(409, "TEAM_INACTIVE", "Team is not active");
    }

    await assertTeamMembershipUnlocked(tx, invitation.teamId);

    const existing = await tx.teamMembership.findUnique({
      where: { teamId_userId: { teamId: invitation.teamId, userId: params.userId } },
    });
    if (existing && existing.status === "ACTIVE") {
      throw new AppError(409, "ALREADY_TEAM_MEMBER", "Already an active member");
    }

    const membership = existing
      ? await tx.teamMembership.update({
          where: { id: existing.id },
          data: { status: "ACTIVE", role: "MEMBER", joinedAt: new Date(), leftAt: null },
        })
      : await tx.teamMembership.create({
          data: { teamId: invitation.teamId, userId: params.userId, role: "MEMBER", status: "ACTIVE" },
        });

    await tx.teamInvitation.update({
      where: { id: invitation.id },
      data: { status: "ACCEPTED", respondedAt: new Date() },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "TEAM_INVITATION_ACCEPTED",
        resourceType: "TeamMembership",
        resourceId: membership.id,
      },
      tx
    );

    return membership;
  });
}

export async function leaveTeam(teamId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM teams WHERE id = ${teamId} FOR UPDATE`;

    const team = await tx.team.findUnique({ where: { id: teamId } });
    if (!team || team.status !== "ACTIVE") {
      throw new AppError(404, "TEAM_NOT_FOUND", "Active team not found");
    }

    await assertTeamMembershipUnlocked(tx, teamId);

    const membership = await tx.teamMembership.findUnique({
      where: { teamId_userId: { teamId, userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "Active team membership not found");
    }

    await tx.teamMembership.update({
      where: { id: membership.id },
      data: { status: "LEFT", leftAt: new Date() },
    });

    // If leader left, transfer leadership to oldest remaining active member, or deactivate team
    if (team.leaderId === userId) {
      const nextLeader = await tx.teamMembership.findFirst({
        where: { teamId, status: "ACTIVE", userId: { not: userId } },
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      });

      if (nextLeader) {
        await tx.teamMembership.update({
          where: { id: nextLeader.id },
          data: { role: "LEADER" },
        });
        await tx.team.update({
          where: { id: teamId },
          data: { leaderId: nextLeader.userId },
        });
        await writeAuditLog(
          {
            actorType: "SYSTEM",
            actorId: null,
            action: "TEAM_LEADERSHIP_TRANSFERRED",
            resourceType: "Team",
            resourceId: teamId,
            before: { leaderId: userId },
            after: { leaderId: nextLeader.userId },
          },
          tx
        );
        await createInAppNotification(
          {
            userId: nextLeader.userId,
            type: "TEAM_LEADERSHIP_TRANSFERRED",
            title: "Team leadership transferred",
            body: `You are now the leader of team "${team.name}".`,
            entityType: "Team",
            entityId: teamId,
            dedupeKey: `team_leader:${teamId}:${nextLeader.userId}`,
          },
          tx
        );
      } else {
        await tx.team.update({
          where: { id: teamId },
          data: { status: "INACTIVE" },
        });
      }
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: userId,
        action: "TEAM_MEMBER_LEFT",
        resourceType: "TeamMembership",
        resourceId: membership.id,
      },
      tx
    );
  });
}

export async function registerTeamForCompetition(params: {
  competitionId: string;
  teamId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${params.competitionId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM teams WHERE id = ${params.teamId} FOR UPDATE`;

    const competition = await tx.competition.findUnique({
      where: { id: params.competitionId },
      include: { company: { select: { status: true, deletedAt: true } } },
    });
    if (!competition || competition.company.deletedAt || competition.company.status !== "ACTIVE") {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    if (competition.status !== "REGISTRATION_OPEN") {
      throw new AppError(409, "REGISTRATION_CLOSED", "Competition is not currently accepting registrations");
    }
    if (competition.format !== "TEAM") {
      throw new AppError(409, "TEAM_FORMAT_REQUIRED", "Only TEAM competitions accept team registrations");
    }

    const now = new Date();
    if (
      (competition.registrationStartAt && now < competition.registrationStartAt) ||
      (competition.registrationEndAt && now > competition.registrationEndAt)
    ) {
      throw new AppError(409, "OUTSIDE_REGISTRATION_WINDOW", "Outside competition registration window");
    }

    const team = await tx.team.findUnique({ where: { id: params.teamId } });
    if (!team || team.status !== "ACTIVE") {
      throw new AppError(404, "TEAM_NOT_FOUND", "Active team not found");
    }
    if (team.leaderId !== params.actorUserId) {
      throw new AppError(403, "LEADER_REQUIRED", "Only the team leader may register the team");
    }

    const activeMembers = await tx.teamMembership.findMany({
      where: { teamId: params.teamId, status: "ACTIVE" },
      include: { user: { include: { profile: true } } },
    });

    if (competition.minTeamSize && activeMembers.length < competition.minTeamSize) {
      throw new AppError(409, "TEAM_TOO_SMALL", `Team requires at least ${competition.minTeamSize} members`);
    }
    if (competition.maxTeamSize && activeMembers.length > competition.maxTeamSize) {
      throw new AppError(409, "TEAM_TOO_LARGE", `Team exceeds maximum of ${competition.maxTeamSize} members`);
    }

    for (const m of activeMembers) {
      if (!m.user.emailVerified || m.user.profile?.suspendedAt || m.user.profile?.anonymizedAt) {
        throw new AppError(409, "INELIGIBLE_TEAM_MEMBER", "All team members must be verified, active, non-suspended users");
      }
    }

    const existing = await tx.competitionTeamRegistration.findUnique({
      where: { competitionId_teamId: { competitionId: params.competitionId, teamId: params.teamId } },
    });
    if (existing) {
      throw new AppError(409, "ALREADY_REGISTERED", "Team is already registered for this competition");
    }

    const registration = await tx.competitionTeamRegistration.create({
      data: {
        competitionId: params.competitionId,
        teamId: params.teamId,
        status: "REGISTERED",
      },
      include: { team: { select: { id: true, name: true } } },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "TEAM_COMPETITION_REGISTERED",
        resourceType: "CompetitionTeamRegistration",
        resourceId: registration.id,
        companyId: competition.companyId,
        after: { competitionId: params.competitionId, teamId: params.teamId },
      },
      tx
    );

    return registration;
  });
}

export async function withdrawTeamRegistration(params: {
  competitionId: string;
  teamId: string;
  actorUserId: string;
  reason?: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${params.competitionId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM teams WHERE id = ${params.teamId} FOR UPDATE`;

    const team = await tx.team.findUnique({ where: { id: params.teamId } });
    if (!team || team.leaderId !== params.actorUserId) {
      throw new AppError(403, "LEADER_REQUIRED", "Only the team leader may withdraw team registration");
    }

    const existing = await tx.competitionTeamRegistration.findUnique({
      where: { competitionId_teamId: { competitionId: params.competitionId, teamId: params.teamId } },
      include: { competition: true },
    });
    if (!existing || existing.status !== "REGISTERED") {
      throw new AppError(404, "REGISTRATION_NOT_FOUND", "Active team registration not found");
    }

    const updated = await tx.competitionTeamRegistration.update({
      where: { id: existing.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: params.reason ?? null,
      },
      include: { team: { select: { id: true, name: true } } },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "TEAM_COMPETITION_WITHDRAWN",
        resourceType: "CompetitionTeamRegistration",
        resourceId: existing.id,
        companyId: existing.competition.companyId,
      },
      tx
    );

    return updated;
  });
}
