import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

function assertSubmissionWindowOpen(competition: {
  status: string;
  submissionDeadlineAt: Date | null;
}) {
  if (competition.status !== "IN_PROGRESS") {
    throw new AppError(409, "SUBMISSIONS_CLOSED", "Competition is not currently accepting submissions");
  }
  if (competition.submissionDeadlineAt && Date.now() > competition.submissionDeadlineAt.getTime()) {
    throw new AppError(409, "SUBMISSION_DEADLINE_PASSED", "Submission deadline has passed");
  }
}

async function resolveAuthorizedSubmissionOwner(
  tx: Prisma.TransactionClient,
  competitionId: string,
  userId: string
) {
  const competition = await tx.competition.findUnique({
    where: { id: competitionId },
    include: { company: { select: { status: true, deletedAt: true } } },
  });
  if (!competition || competition.company.deletedAt || competition.company.status !== "ACTIVE") {
    throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
  }

  if (competition.format === "SOLO") {
    const reg = await tx.competitionRegistration.findUnique({
      where: { competitionId_userId: { competitionId, userId } },
    });
    if (!reg || reg.status !== "REGISTERED") {
      throw new AppError(403, "NOT_REGISTERED", "Active solo registration required");
    }
    return { competition, ownerType: "SOLO" as const, soloRegistrationId: reg.id, teamRegistrationId: null, isLeader: true };
  }

  const teamReg = await tx.competitionTeamRegistration.findFirst({
    where: {
      competitionId,
      status: "REGISTERED",
      team: {
        status: "ACTIVE",
        memberships: { some: { userId, status: "ACTIVE" } },
      },
    },
    include: { team: true },
  });
  if (!teamReg) {
    throw new AppError(403, "NOT_REGISTERED", "Active team registration required");
  }
  return {
    competition,
    ownerType: "TEAM" as const,
    soloRegistrationId: null,
    teamRegistrationId: teamReg.id,
    isLeader: teamReg.team.leaderId === userId,
  };
}

export async function createSubmission(params: {
  competitionId: string;
  userId: string;
  description: string;
  repositoryUrl?: string | null;
  demoUrl?: string | null;
  videoUrl?: string | null;
  documentUrl?: string | null;
  aiAssistanceDisclosure?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${params.competitionId} FOR UPDATE`;

    const owner = await resolveAuthorizedSubmissionOwner(tx, params.competitionId, params.userId);
    assertSubmissionWindowOpen(owner.competition);

    const existing = await tx.competitionSubmission.findFirst({
      where:
        owner.ownerType === "SOLO"
          ? { soloRegistrationId: owner.soloRegistrationId! }
          : { teamRegistrationId: owner.teamRegistrationId! },
    });
    if (existing) {
      throw new AppError(409, "SUBMISSION_EXISTS", "Submission already exists; create a new version instead");
    }

    const submission = await tx.competitionSubmission.create({
      data: {
        competitionId: params.competitionId,
        ownerType: owner.ownerType,
        soloRegistrationId: owner.soloRegistrationId,
        teamRegistrationId: owner.teamRegistrationId,
        status: "SUBMITTED",
      },
    });

    const version = await tx.submissionVersion.create({
      data: {
        submissionId: submission.id,
        versionNumber: 1,
        description: params.description.trim(),
        repositoryUrl: params.repositoryUrl ?? null,
        demoUrl: params.demoUrl ?? null,
        videoUrl: params.videoUrl ?? null,
        documentUrl: params.documentUrl ?? null,
        aiAssistanceDisclosure: params.aiAssistanceDisclosure ?? null,
        createdById: params.userId,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "SUBMISSION_CREATED",
        resourceType: "CompetitionSubmission",
        resourceId: submission.id,
        companyId: owner.competition.companyId,
        after: { ownerType: owner.ownerType, versionNumber: 1 },
      },
      tx
    );

    await createInAppNotification(
      {
        userId: params.userId,
        type: "SUBMISSION_CREATED",
        title: "Submission received",
        body: `Your submission for "${owner.competition.title}" (v1) was recorded.`,
        entityType: "CompetitionSubmission",
        entityId: submission.id,
        dedupeKey: `sub_created:${submission.id}`,
      },
      tx
    );

    return { submission, version };
  });
}

export async function createSubmissionVersion(params: {
  submissionId: string;
  userId: string;
  description: string;
  repositoryUrl?: string | null;
  demoUrl?: string | null;
  videoUrl?: string | null;
  documentUrl?: string | null;
  aiAssistanceDisclosure?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competition_submissions WHERE id = ${params.submissionId} FOR UPDATE`;

    const submission = await tx.competitionSubmission.findUnique({
      where: { id: params.submissionId },
      include: { competition: true },
    });
    if (!submission) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
    }
    if (submission.status !== "SUBMITTED") {
      throw new AppError(409, "SUBMISSION_NOT_ACTIVE", "Cannot add version to withdrawn or disqualified submission");
    }

    const owner = await resolveAuthorizedSubmissionOwner(tx, submission.competitionId, params.userId);
    const matchesOwner =
      (submission.ownerType === "SOLO" && submission.soloRegistrationId === owner.soloRegistrationId) ||
      (submission.ownerType === "TEAM" && submission.teamRegistrationId === owner.teamRegistrationId);
    if (!matchesOwner) {
      throw new AppError(403, "FORBIDDEN", "Not authorized to revise this submission");
    }

    assertSubmissionWindowOpen(submission.competition);

    const latest = await tx.submissionVersion.findFirst({
      where: { submissionId: submission.id },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextVersion = (latest?.versionNumber ?? 0) + 1;

    const version = await tx.submissionVersion.create({
      data: {
        submissionId: submission.id,
        versionNumber: nextVersion,
        description: params.description.trim(),
        repositoryUrl: params.repositoryUrl ?? null,
        demoUrl: params.demoUrl ?? null,
        videoUrl: params.videoUrl ?? null,
        documentUrl: params.documentUrl ?? null,
        aiAssistanceDisclosure: params.aiAssistanceDisclosure ?? null,
        createdById: params.userId,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "SUBMISSION_VERSION_CREATED",
        resourceType: "SubmissionVersion",
        resourceId: version.id,
        companyId: submission.competition.companyId,
        after: { submissionId: submission.id, versionNumber: nextVersion },
      },
      tx
    );

    return version;
  });
}

export async function withdrawSubmission(params: {
  submissionId: string;
  userId: string;
  reason?: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competition_submissions WHERE id = ${params.submissionId} FOR UPDATE`;

    const submission = await tx.competitionSubmission.findUnique({
      where: { id: params.submissionId },
      include: { competition: true },
    });
    if (!submission) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
    }
    if (submission.status !== "SUBMITTED") {
      throw new AppError(409, "SUBMISSION_NOT_ACTIVE", "Submission is not active");
    }

    const owner = await resolveAuthorizedSubmissionOwner(tx, submission.competitionId, params.userId);
    const matchesOwner =
      (submission.ownerType === "SOLO" && submission.soloRegistrationId === owner.soloRegistrationId) ||
      (submission.ownerType === "TEAM" && submission.teamRegistrationId === owner.teamRegistrationId);
    if (!matchesOwner || !owner.isLeader) {
      throw new AppError(403, "LEADER_REQUIRED", "Only the solo participant or team leader may withdraw this submission");
    }

    const updated = await tx.competitionSubmission.update({
      where: { id: submission.id },
      data: {
        status: "WITHDRAWN",
        withdrawnAt: new Date(),
        withdrawalReason: params.reason ?? null,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "SUBMISSION_WITHDRAWN",
        resourceType: "CompetitionSubmission",
        resourceId: submission.id,
        companyId: submission.competition.companyId,
      },
      tx
    );

    await createInAppNotification(
      {
        userId: params.userId,
        type: "SUBMISSION_WITHDRAWN",
        title: "Submission withdrawn",
        body: `Your submission for "${submission.competition.title}" has been withdrawn.`,
        entityType: "CompetitionSubmission",
        entityId: submission.id,
        dedupeKey: `sub_withdrawn:${submission.id}`,
      },
      tx
    );

    return updated;
  });
}
