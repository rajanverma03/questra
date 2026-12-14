import type { AppealCategory } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

export async function submitAppeal(params: {
  resultId: string;
  appellantId: string;
  submissionId: string;
  category: AppealCategory;
  explanation: string;
  evidenceMeta?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const result = await tx.competitionResult.findUnique({
      where: { id: params.resultId },
      include: { competition: true },
    });
    if (!result || result.status !== "PUBLISHED" || !result.publishedAt) {
      throw new AppError(409, "RESULT_NOT_PUBLISHED", "Appeals can only be submitted against published results");
    }

    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (Date.now() - result.publishedAt.getTime() > sevenDaysMs) {
      throw new AppError(409, "APPEAL_WINDOW_CLOSED", "The 7-day appeal window has closed");
    }

    const submission = await tx.competitionSubmission.findUnique({
      where: { id: params.submissionId },
      include: {
        soloRegistration: true,
        teamRegistration: {
          include: { team: { include: { memberships: { where: { userId: params.appellantId, status: "ACTIVE" } } } } },
        },
      },
    });
    if (!submission || submission.competitionId !== result.competitionId) {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found for this competition");
    }

    const isOwner =
      (submission.ownerType === "SOLO" && submission.soloRegistration?.userId === params.appellantId) ||
      (submission.ownerType === "TEAM" && (submission.teamRegistration?.team.memberships.length ?? 0) > 0);
    if (!isOwner) {
      throw new AppError(403, "FORBIDDEN", "Only affected participants may appeal");
    }

    const existing = await tx.competitionAppeal.findFirst({
      where: {
        appellantId: params.appellantId,
        resultId: params.resultId,
        category: params.category,
      },
    });
    if (existing) {
      throw new AppError(409, "DUPLICATE_APPEAL", "An appeal for this result and category already exists");
    }

    const appeal = await tx.competitionAppeal.create({
      data: {
        competitionId: result.competitionId,
        resultId: result.id,
        appellantId: params.appellantId,
        submissionId: params.submissionId,
        category: params.category,
        explanation: params.explanation.trim(),
        evidenceMeta: params.evidenceMeta ?? null,
        status: "SUBMITTED",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.appellantId,
        action: "APPEAL_SUBMITTED",
        resourceType: "CompetitionAppeal",
        resourceId: appeal.id,
        companyId: result.competition.companyId,
        after: { category: params.category },
      },
      tx
    );

    await createInAppNotification(
      {
        userId: params.appellantId,
        type: "APPEAL_SUBMITTED",
        title: "Appeal received",
        body: `Your appeal for "${result.competition.title}" has been recorded.`,
        entityType: "CompetitionAppeal",
        entityId: appeal.id,
        dedupeKey: `appeal_sub:${appeal.id}`,
      },
      tx
    );

    return appeal;
  });
}

export async function assignAppealReviewer(params: {
  appealId: string;
  reviewerId: string;
  adminUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const appeal = await tx.competitionAppeal.findUnique({
      where: { id: params.appealId },
      include: { competition: true },
    });
    if (!appeal) {
      throw new AppError(404, "APPEAL_NOT_FOUND", "Appeal not found");
    }

    // Independent reviewer: cannot be appellant or original judge of the submission
    if (appeal.appellantId === params.reviewerId) {
      throw new AppError(403, "REVIEWER_CONFLICT", "Appellant cannot review their own appeal");
    }

    const evaluatedSubmission = await tx.competitionEvaluation.findFirst({
      where: { submissionId: appeal.submissionId, judgeId: params.reviewerId },
      select: { id: true },
    });
    if (evaluatedSubmission) {
      throw new AppError(403, "REVIEWER_CONFLICT", "Original judge cannot review an appeal of their own evaluation");
    }

    const updated = await tx.competitionAppeal.update({
      where: { id: appeal.id },
      data: {
        reviewerId: params.reviewerId,
        status: "UNDER_REVIEW",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.adminUserId,
        action: "APPEAL_REVIEWER_ASSIGNED",
        resourceType: "CompetitionAppeal",
        resourceId: appeal.id,
        companyId: appeal.competition.companyId,
        after: { reviewerId: params.reviewerId },
      },
      tx
    );

    return updated;
  });
}

export async function decideAppeal(params: {
  appealId: string;
  reviewerId: string;
  decision: "UPHELD" | "REJECTED" | "CORRECTION_REQUIRED";
  decisionReason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const appeal = await tx.competitionAppeal.findUnique({
      where: { id: params.appealId },
      include: { competition: true },
    });
    if (!appeal || appeal.reviewerId !== params.reviewerId) {
      throw new AppError(403, "FORBIDDEN", "Only the assigned independent reviewer may decide this appeal");
    }
    if (appeal.status !== "UNDER_REVIEW") {
      throw new AppError(409, "INVALID_APPEAL_STATUS", "Appeal is not under review");
    }

    const now = new Date();
    const updated = await tx.competitionAppeal.update({
      where: { id: appeal.id },
      data: {
        status: params.decision,
        decisionReason: params.decisionReason.trim(),
        reviewedAt: now,
        resolvedAt: now,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.reviewerId,
        action: `APPEAL_${params.decision}`,
        resourceType: "CompetitionAppeal",
        resourceId: appeal.id,
        companyId: appeal.competition.companyId,
      },
      tx
    );

    await createInAppNotification(
      {
        userId: appeal.appellantId,
        type: "APPEAL_DECIDED",
        title: "Appeal decision",
        body: `Your appeal for "${appeal.competition.title}" was ${params.decision.toLowerCase()}.`,
        entityType: "CompetitionAppeal",
        entityId: appeal.id,
        dedupeKey: `appeal_dec:${appeal.id}`,
      },
      tx
    );

    return updated;
  });
}
