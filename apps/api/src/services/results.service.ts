import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

export async function prepareResultDraft(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${params.competitionId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await tx.competition.findFirst({
      where: { id: params.competitionId, companyId: params.companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const submissions = await tx.competitionSubmission.findMany({
      where: { competitionId: params.competitionId, status: "SUBMITTED" },
      include: {
        evaluations: {
          where: { status: "SUBMITTED", assignment: { status: "ACTIVE" } },
        },
        versions: { orderBy: { versionNumber: "asc" }, take: 1 },
      },
    });

    if (submissions.length === 0) {
      throw new AppError(409, "NO_SUBMISSIONS", "No eligible submissions found");
    }

    const scored = submissions.map((s) => {
      if (s.evaluations.length === 0) {
        throw new AppError(409, "INCOMPLETE_EVALUATIONS", `Submission ${s.id} has no submitted evaluations`);
      }
      const avg =
        s.evaluations.reduce((sum, e) => sum + (e.weightedTotal ?? 0), 0) / s.evaluations.length;
      const feedbackText = s.evaluations
        .map((e) => e.feedback)
        .filter((f): f is string => Boolean(f))
        .join("\n---\n");
      return {
        submissionId: s.id,
        finalScore: Math.round(avg * 100) / 100,
        submittedAt: s.versions[0]?.submittedAt ?? s.createdAt,
        feedbackText: feedbackText || null,
      };
    });

    // Deterministic sort: highest score, then earliest submission, then submissionId
    scored.sort((a, b) => {
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      const timeDiff = a.submittedAt.getTime() - b.submittedAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.submissionId.localeCompare(b.submissionId);
    });

    const latestResult = await tx.competitionResult.findFirst({
      where: { competitionId: params.competitionId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const nextVersion = (latestResult?.versionNumber ?? 0) + 1;

    const result = await tx.competitionResult.create({
      data: {
        competitionId: params.competitionId,
        versionNumber: nextVersion,
        status: "DRAFT",
        createdById: params.actorUserId,
      },
    });

    const top3 = scored.slice(0, 3);
    const titles = ["1st Place", "2nd Place", "3rd Place"];
    for (let i = 0; i < top3.length; i++) {
      const item = top3[i]!;
      await tx.competitionWinner.create({
        data: {
          resultId: result.id,
          submissionId: item.submissionId,
          rank: i + 1,
          finalScore: item.finalScore,
          awardTitle: titles[i]!,
        },
      });
    }

    for (const item of scored) {
      await tx.resultFeedback.create({
        data: {
          resultId: result.id,
          submissionId: item.submissionId,
          finalScore: item.finalScore,
          feedbackText: item.feedbackText,
        },
      });
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "RESULT_DRAFT_PREPARED",
        resourceType: "CompetitionResult",
        resourceId: result.id,
        companyId: params.companyId,
        after: { versionNumber: nextVersion, winnerCount: top3.length },
      },
      tx
    );

    return tx.competitionResult.findUniqueOrThrow({
      where: { id: result.id },
      include: { winners: { orderBy: { rank: "asc" } } },
    });
  });
}

export async function submitResultForApproval(params: {
  companyId: string;
  resultId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const result = await tx.competitionResult.findUnique({
      where: { id: params.resultId },
      include: { competition: true },
    });
    if (!result || result.competition.companyId !== params.companyId) {
      throw new AppError(404, "RESULT_NOT_FOUND", "Result not found");
    }
    if (result.status !== "DRAFT") {
      throw new AppError(409, "INVALID_RESULT_STATUS", "Only DRAFT results can be submitted for approval");
    }
    return tx.competitionResult.update({
      where: { id: result.id },
      data: { status: "PENDING_APPROVAL" },
    });
  });
}

export async function approveResult(params: {
  companyId: string;
  resultId: string;
  ownerUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.ownerUserId } },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may approve results");
    }

    const result = await tx.competitionResult.findUnique({
      where: { id: params.resultId },
      include: { competition: true },
    });
    if (!result || result.competition.companyId !== params.companyId) {
      throw new AppError(404, "RESULT_NOT_FOUND", "Result not found");
    }
    if (result.status !== "PENDING_APPROVAL") {
      throw new AppError(409, "INVALID_RESULT_STATUS", "Result must be PENDING_APPROVAL");
    }

    const updated = await tx.competitionResult.update({
      where: { id: result.id },
      data: {
        status: "APPROVED",
        approvedById: params.ownerUserId,
        approvedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.ownerUserId,
        action: "RESULT_APPROVED",
        resourceType: "CompetitionResult",
        resourceId: result.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function publishResult(resultId: string, adminUserId: string) {
  return prisma.$transaction(async (tx) => {
    const result = await tx.competitionResult.findUnique({
      where: { id: resultId },
      include: { competition: true },
    });
    if (!result) {
      throw new AppError(404, "RESULT_NOT_FOUND", "Result not found");
    }
    if (result.status === "PUBLISHED") {
      return result; // Idempotent
    }
    if (result.status !== "APPROVED") {
      throw new AppError(409, "INVALID_RESULT_STATUS", "Only APPROVED results can be published");
    }

    const updated = await tx.competitionResult.update({
      where: { id: result.id },
      data: {
        status: "PUBLISHED",
        publishedById: adminUserId,
        publishedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: adminUserId,
        action: "RESULT_PUBLISHED",
        resourceType: "CompetitionResult",
        resourceId: result.id,
        companyId: result.competition.companyId,
      },
      tx
    );

    await createInAppNotification(
      {
        userId: result.createdById,
        type: "RESULTS_PUBLISHED",
        title: "Results published",
        body: `Results for "${result.competition.title}" have been published.`,
        entityType: "CompetitionResult",
        entityId: result.id,
        dedupeKey: `res_pub:${result.id}`,
      },
      tx
    );

    return updated;
  });
}

export async function retractResult(params: {
  resultId: string;
  adminUserId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const result = await tx.competitionResult.findUnique({
      where: { id: params.resultId },
      include: { competition: true },
    });
    if (!result) {
      throw new AppError(404, "RESULT_NOT_FOUND", "Result not found");
    }
    if (result.status !== "PUBLISHED") {
      throw new AppError(409, "INVALID_RESULT_STATUS", "Only PUBLISHED results can be retracted");
    }

    const updated = await tx.competitionResult.update({
      where: { id: result.id },
      data: {
        status: "RETRACTED",
        retractedAt: new Date(),
        retractionReason: params.reason,
      },
    });

    // Flag associated payouts for manual review; never auto-reverse COMPLETED payouts
    const affectedPayouts = await tx.payout.findMany({
      where: { allocation: { resultId: result.id } },
    });
    for (const p of affectedPayouts) {
      await tx.payout.update({
        where: { id: p.id },
        data: {
          manualReviewRequired: true,
          manualReviewReason: `Result retracted: ${params.reason}`,
          status: p.status === "COMPLETED" ? "COMPLETED" : "MANUAL_REVIEW_REQUIRED",
        },
      });
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.adminUserId,
        action: "RESULT_RETRACTED",
        resourceType: "CompetitionResult",
        resourceId: result.id,
        companyId: result.competition.companyId,
      },
      tx
    );

    await createInAppNotification(
      {
        userId: result.createdById,
        type: "RESULTS_RETRACTED",
        title: "Results retracted",
        body: `Results for "${result.competition.title}" were retracted for manual review.`,
        entityType: "CompetitionResult",
        entityId: result.id,
        dedupeKey: `res_ret:${result.id}`,
      },
      tx
    );

    return updated;
  });
}
