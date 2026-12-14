import type { CompanyRole } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";

export async function createInvitation(params: {
  companyId: string;
  actorUserId: string;
  actorEmail: string;
  invitedEmail: string;
  role: CompanyRole;
}) {
  const normalizedEmail = params.invitedEmail.trim().toLowerCase();
  if (normalizedEmail === params.actorEmail.trim().toLowerCase()) {
    throw new AppError(400, "SELF_INVITE_FORBIDDEN", "Cannot invite yourself");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is not active");
    }

    const actorMembership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!actorMembership || actorMembership.status !== "ACTIVE" || actorMembership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may send invitations");
    }

    // Reject if target email belongs to an active or suspended member
    const existingMember = await tx.companyMembership.findFirst({
      where: {
        companyId: params.companyId,
        status: { in: ["ACTIVE", "SUSPENDED"] },
        user: { email: normalizedEmail },
      },
      select: { id: true },
    });
    if (existingMember) {
      throw new AppError(409, "ALREADY_MEMBER", "User is already an active or suspended member");
    }

    // Expire stale pending invitations using DB time
    await tx.$executeRaw`
      UPDATE company_invitations
      SET status = 'EXPIRED', updated_at = NOW()
      WHERE company_id = ${params.companyId}
        AND status = 'PENDING'
        AND expires_at <= NOW()
    `;

    const liveDuplicate = await tx.companyInvitation.findFirst({
      where: { companyId: params.companyId, invitedEmail: normalizedEmail, status: "PENDING" },
      select: { id: true },
    });
    if (liveDuplicate) {
      throw new AppError(409, "DUPLICATE_INVITATION", "A pending invitation already exists for this email");
    }

    const pendingCount = await tx.companyInvitation.count({
      where: { companyId: params.companyId, status: "PENDING" },
    });
    if (pendingCount >= 50) {
      throw new AppError(409, "INVITATION_LIMIT_REACHED", "Maximum of 50 pending invitations per company reached");
    }

    const invitation = await tx.companyInvitation.create({
      data: {
        companyId: params.companyId,
        invitedEmail: normalizedEmail,
        role: params.role,
        source: "OWNER_INVITE",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedById: params.actorUserId,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_INVITATION_CREATED",
        resourceType: "CompanyInvitation",
        resourceId: invitation.id,
        companyId: params.companyId,
        after: { role: params.role },
      },
      tx
    );

    return invitation;
  });
}

export async function acceptInvitation(params: {
  invitationId: string;
  userId: string;
  userEmail: string;
}) {
  const initial = await prisma.companyInvitation.findUnique({
    where: { id: params.invitationId },
    select: { companyId: true },
  });
  if (!initial) {
    throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${initial.companyId} FOR UPDATE`;

    const invitation = await tx.companyInvitation.findUnique({
      where: { id: params.invitationId },
    });
    if (
      !invitation ||
      invitation.companyId !== initial.companyId ||
      invitation.invitedEmail !== params.userEmail.trim().toLowerCase()
    ) {
      throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found");
    }

    if (invitation.status !== "PENDING" || invitation.expiresAt.getTime() <= Date.now()) {
      throw new AppError(409, "INVITATION_UNAVAILABLE", "Invitation is no longer pending or has expired");
    }

    if (invitation.source === "OWNERSHIP_RECOVERY" && invitation.recoveryRequestId) {
      const recovery = await tx.companyOwnershipRecovery.findUnique({
        where: { id: invitation.recoveryRequestId },
      });
      if (!recovery || recovery.status !== "APPROVED" || recovery.targetUserId !== params.userId) {
        throw new AppError(403, "RECOVERY_TARGET_MISMATCH", "Only the exact recovery target user may accept this invitation");
      }
      await tx.companyOwnershipRecovery.update({
        where: { id: recovery.id },
        data: { status: "COMPLETED" },
      });
    }

    const company = await tx.company.findUnique({ where: { id: invitation.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is not active");
    }

    const existingMembership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: invitation.companyId, userId: params.userId } },
    });

    let membershipId: string;
    if (!existingMembership) {
      const created = await tx.companyMembership.create({
        data: {
          companyId: invitation.companyId,
          userId: params.userId,
          role: invitation.role,
          status: "ACTIVE",
          invitedById: invitation.invitedById,
          invitedAt: invitation.createdAt,
        },
      });
      membershipId = created.id;
    } else if (existingMembership.status === "REVOKED") {
      const reactivated = await tx.companyMembership.update({
        where: { id: existingMembership.id },
        data: {
          role: invitation.role,
          status: "ACTIVE",
          statusChangedById: params.userId,
          statusChangedAt: new Date(),
          statusReason: "INVITATION_ACCEPTED",
        },
      });
      membershipId = reactivated.id;
    } else if (existingMembership.status === "ACTIVE" && existingMembership.role === "COMPANY_MANAGER" && invitation.role === "COMPANY_OWNER") {
      const promoted = await tx.companyMembership.update({
        where: { id: existingMembership.id },
        data: {
          role: "COMPANY_OWNER",
          statusChangedById: params.userId,
          statusChangedAt: new Date(),
          statusReason: "INVITATION_ACCEPTED",
        },
      });
      membershipId = promoted.id;
    } else {
      throw new AppError(409, "MEMBERSHIP_CONFLICT", `Cannot accept invitation with membership status ${existingMembership.status}`);
    }

    // Use SQL date_trunc('milliseconds', CURRENT_TIMESTAMP) so deferred trigger matches exact DB timestamp
    const updatedCount = await tx.$executeRaw`
      UPDATE company_invitations
      SET
        status = 'ACCEPTED',
        accepted_by_user_id = ${params.userId},
        accepted_company_id = ${invitation.companyId},
        membership_id = ${membershipId},
        responded_at = date_trunc('milliseconds', CURRENT_TIMESTAMP),
        updated_at = NOW()
      WHERE id = ${invitation.id}
        AND status = 'PENDING'
        AND expires_at > NOW()
    `;
    if (updatedCount !== 1) {
      throw new AppError(409, "INVITATION_CONFLICT", "Invitation could not be accepted");
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "COMPANY_INVITATION_ACCEPTED",
        resourceType: "CompanyInvitation",
        resourceId: invitation.id,
        companyId: invitation.companyId,
        after: { membershipId, role: invitation.role },
      },
      tx
    );

    return tx.companyMembership.findUniqueOrThrow({ where: { id: membershipId } });
  });
}

export async function declineInvitation(params: {
  invitationId: string;
  userId: string;
  userEmail: string;
}) {
  const initial = await prisma.companyInvitation.findUnique({
    where: { id: params.invitationId },
    select: { companyId: true },
  });
  if (!initial) {
    throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${initial.companyId} FOR UPDATE`;

    const invitation = await tx.companyInvitation.findUnique({ where: { id: params.invitationId } });
    if (!invitation || invitation.invitedEmail !== params.userEmail.trim().toLowerCase()) {
      throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found");
    }
    if (invitation.status !== "PENDING") {
      throw new AppError(409, "INVITATION_UNAVAILABLE", "Invitation is not pending");
    }

    await tx.companyInvitation.update({
      where: { id: invitation.id },
      data: { status: "DECLINED", respondedAt: new Date() },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "COMPANY_INVITATION_DECLINED",
        resourceType: "CompanyInvitation",
        resourceId: invitation.id,
        companyId: invitation.companyId,
      },
      tx
    );
  });
}

export async function revokeInvitation(params: {
  companyId: string;
  invitationId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const actorMembership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!actorMembership || actorMembership.status !== "ACTIVE" || actorMembership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may revoke invitations");
    }

    const invitation = await tx.companyInvitation.findUnique({ where: { id: params.invitationId } });
    if (!invitation || invitation.companyId !== params.companyId) {
      throw new AppError(404, "INVITATION_NOT_FOUND", "Invitation not found");
    }
    if (invitation.status !== "PENDING") {
      throw new AppError(409, "INVITATION_UNAVAILABLE", "Only pending invitations can be revoked");
    }

    const updated = await tx.companyInvitation.update({
      where: { id: invitation.id },
      data: {
        status: "REVOKED",
        revokedById: params.actorUserId,
        revokedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_INVITATION_REVOKED",
        resourceType: "CompanyInvitation",
        resourceId: invitation.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}
