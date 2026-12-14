import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { checkCompanyCoi } from "./company.service.js";
import { createInAppNotification } from "./notification.service.js";

async function assertJudgeNoSubmissionCoi(
  tx: Prisma.TransactionClient,
  competitionId: string,
  judgeId: string
) {
  const soloSub = await tx.competitionSubmission.findFirst({
    where: {
      competitionId,
      ownerType: "SOLO",
      soloRegistration: { userId: judgeId },
    },
    select: { id: true },
  });
  if (soloSub) {
    throw new AppError(403, "JUDGE_CONFLICT", "Judge cannot be a submitter in this competition");
  }

  const teamSub = await tx.competitionSubmission.findFirst({
    where: {
      competitionId,
      ownerType: "TEAM",
      teamRegistration: {
        team: {
          memberships: { some: { userId: judgeId, status: "ACTIVE" } },
        },
      },
    },
    select: { id: true },
  });
  if (teamSub) {
    throw new AppError(403, "JUDGE_CONFLICT", "Judge cannot be a team member of a submission in this competition");
  }
}

export async function assignJudge(params: {
  companyId: string;
  competitionId: string;
  judgeId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is suspended or deleted");
    }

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

    const judgeUser = await tx.user.findUnique({
      where: { id: params.judgeId },
      include: { profile: true },
    });
    if (!judgeUser || !judgeUser.emailVerified || judgeUser.profile?.suspendedAt || judgeUser.profile?.anonymizedAt) {
      throw new AppError(409, "JUDGE_INELIGIBLE", "Target user is not eligible to be a judge");
    }

    // Company COI + submission COI
    await checkCompanyCoi(tx, params.companyId, params.judgeId);
    await assertJudgeNoSubmissionCoi(tx, params.competitionId, params.judgeId);

    const existing = await tx.competitionJudgeAssignment.findFirst({
      where: { competitionId: params.competitionId, judgeId: params.judgeId, status: "ACTIVE" },
    });
    if (existing) {
      throw new AppError(409, "ALREADY_ASSIGNED", "Judge is already actively assigned to this competition");
    }

    const assignment = await tx.competitionJudgeAssignment.create({
      data: {
        competitionId: params.competitionId,
        judgeId: params.judgeId,
        assignedById: params.actorUserId,
        status: "ACTIVE",
      },
      include: { judge: { select: { id: true, name: true } } },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "JUDGE_ASSIGNED",
        resourceType: "CompetitionJudgeAssignment",
        resourceId: assignment.id,
        companyId: params.companyId,
        after: { competitionId: params.competitionId, judgeId: params.judgeId },
      },
      tx
    );

    await createInAppNotification(
      {
        userId: params.judgeId,
        type: "JUDGE_ASSIGNED",
        title: "Judge assignment",
        body: `You have been assigned as a judge for "${competition.title}".`,
        entityType: "Competition",
        entityId: competition.id,
        dedupeKey: `judge_assigned:${assignment.id}`,
      },
      tx
    );

    return assignment;
  });
}

export async function revokeJudgeAssignment(params: {
  companyId: string;
  competitionId: string;
  assignmentId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const assignment = await tx.competitionJudgeAssignment.findFirst({
      where: { id: params.assignmentId, competitionId: params.competitionId, status: "ACTIVE" },
    });
    if (!assignment) {
      throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "Active judge assignment not found");
    }

    const updated = await tx.competitionJudgeAssignment.update({
      where: { id: assignment.id },
      data: { status: "REVOKED", revokedAt: new Date() },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "JUDGE_REVOKED",
        resourceType: "CompetitionJudgeAssignment",
        resourceId: assignment.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function configureEvaluationCriteria(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
  criteria: Array<{ name: string; description: string; maxScore: number; weight: number; displayOrder: number }>;
}) {
  const totalWeight = params.criteria.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight !== 100) {
    throw new AppError(400, "INVALID_CRITERIA_WEIGHTS", "Total criterion weights must equal 100%");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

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
    if (competition.criteriaFinalizedAt) {
      throw new AppError(409, "CRITERIA_FINALIZED", "Evaluation criteria are finalized and cannot be modified");
    }

    await tx.competitionEvaluationCriterion.deleteMany({
      where: { competitionId: params.competitionId },
    });

    const created = await Promise.all(
      params.criteria.map((c) =>
        tx.competitionEvaluationCriterion.create({
          data: {
            competitionId: params.competitionId,
            name: c.name.trim(),
            description: c.description.trim(),
            maxScore: c.maxScore,
            weight: c.weight,
            displayOrder: c.displayOrder,
          },
        })
      )
    );

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "EVALUATION_CRITERIA_CONFIGURED",
        resourceType: "Competition",
        resourceId: params.competitionId,
        companyId: params.companyId,
        after: { count: created.length },
      },
      tx
    );

    return created;
  });
}

export async function finalizeEvaluationCriteria(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const competition = await tx.competition.findFirst({
      where: { id: params.competitionId, companyId: params.companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    if (competition.criteriaFinalizedAt) {
      throw new AppError(409, "ALREADY_FINALIZED", "Criteria are already finalized");
    }

    const criteria = await tx.competitionEvaluationCriterion.findMany({
      where: { competitionId: params.competitionId },
    });
    const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0);
    if (totalWeight !== 100) {
      throw new AppError(409, "INVALID_CRITERIA_WEIGHTS", "Total criterion weights must equal 100% before finalizing");
    }

    const updated = await tx.competition.update({
      where: { id: competition.id },
      data: { criteriaFinalizedAt: new Date() },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "EVALUATION_CRITERIA_FINALIZED",
        resourceType: "Competition",
        resourceId: competition.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function upsertEvaluationDraft(params: {
  submissionId: string;
  judgeId: string;
  scores: Array<{ criterionId: string; score: number }>;
  feedback?: string | null;
  privateNotes?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const submission = await tx.competitionSubmission.findUnique({
      where: { id: params.submissionId },
      include: { competition: true },
    });
    if (!submission || submission.status !== "SUBMITTED") {
      throw new AppError(404, "SUBMISSION_NOT_FOUND", "Active submission not found");
    }

    if (
      submission.competition.submissionDeadlineAt &&
      Date.now() <= submission.competition.submissionDeadlineAt.getTime()
    ) {
      throw new AppError(409, "BEFORE_SUBMISSION_DEADLINE", "Evaluation cannot begin before submission deadline");
    }
    if (!submission.competition.criteriaFinalizedAt) {
      throw new AppError(409, "CRITERIA_NOT_FINALIZED", "Evaluation criteria must be finalized first");
    }

    const assignment = await tx.competitionJudgeAssignment.findFirst({
      where: { competitionId: submission.competitionId, judgeId: params.judgeId, status: "ACTIVE" },
    });
    if (!assignment) {
      throw new AppError(403, "FORBIDDEN", "Active judge assignment required");
    }

    await checkCompanyCoi(tx, submission.competition.companyId, params.judgeId);
    await assertJudgeNoSubmissionCoi(tx, submission.competitionId, params.judgeId);

    const criteria = await tx.competitionEvaluationCriterion.findMany({
      where: { competitionId: submission.competitionId },
    });
    const criteriaMap = new Map(criteria.map((c) => [c.id, c]));

    for (const s of params.scores) {
      const c = criteriaMap.get(s.criterionId);
      if (!c) {
        throw new AppError(400, "INVALID_CRITERION", "Criterion does not belong to this competition");
      }
      if (s.score < 0 || s.score > c.maxScore) {
        throw new AppError(400, "SCORE_OUT_OF_RANGE", `Score must be between 0 and ${c.maxScore}`);
      }
    }

    const existing = await tx.competitionEvaluation.findUnique({
      where: { submissionId_judgeId: { submissionId: params.submissionId, judgeId: params.judgeId } },
    });
    if (existing && existing.status === "SUBMITTED") {
      throw new AppError(409, "EVALUATION_LOCKED", "Submitted evaluations are immutable");
    }

    const evaluation = existing
      ? await tx.competitionEvaluation.update({
          where: { id: existing.id },
          data: {
            feedback: params.feedback !== undefined ? params.feedback : existing.feedback,
            privateNotes: params.privateNotes !== undefined ? params.privateNotes : existing.privateNotes,
          },
        })
      : await tx.competitionEvaluation.create({
          data: {
            competitionId: submission.competitionId,
            submissionId: submission.id,
            assignmentId: assignment.id,
            judgeId: params.judgeId,
            status: "DRAFT",
            feedback: params.feedback ?? null,
            privateNotes: params.privateNotes ?? null,
          },
        });

    for (const s of params.scores) {
      await tx.competitionEvaluationScore.upsert({
        where: { evaluationId_criterionId: { evaluationId: evaluation.id, criterionId: s.criterionId } },
        create: { evaluationId: evaluation.id, criterionId: s.criterionId, score: s.score },
        update: { score: s.score },
      });
    }

    return tx.competitionEvaluation.findUniqueOrThrow({
      where: { id: evaluation.id },
      include: { scores: true },
    });
  });
}

export async function submitEvaluation(evaluationId: string, judgeId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competition_evaluations WHERE id = ${evaluationId} FOR UPDATE`;

    const evaluation = await tx.competitionEvaluation.findUnique({
      where: { id: evaluationId },
      include: { scores: true, competition: true },
    });
    if (!evaluation || evaluation.judgeId !== judgeId) {
      throw new AppError(404, "EVALUATION_NOT_FOUND", "Evaluation not found");
    }
    if (evaluation.status === "SUBMITTED") {
      throw new AppError(409, "EVALUATION_LOCKED", "Evaluation is already submitted");
    }

    const criteria = await tx.competitionEvaluationCriterion.findMany({
      where: { competitionId: evaluation.competitionId },
    });
    if (evaluation.scores.length !== criteria.length) {
      throw new AppError(400, "INCOMPLETE_SCORES", "All criteria must be scored before submitting");
    }

    const scoreMap = new Map(evaluation.scores.map((s) => [s.criterionId, s.score]));
    let weightedTotal = 0;
    for (const c of criteria) {
      const score = scoreMap.get(c.id) ?? 0;
      weightedTotal += (score / c.maxScore) * c.weight;
    }

    const now = new Date();
    const submitted = await tx.competitionEvaluation.update({
      where: { id: evaluation.id },
      data: {
        status: "SUBMITTED",
        weightedTotal: Math.round(weightedTotal * 100) / 100,
        submittedAt: now,
        lockedAt: now,
      },
      include: { scores: true },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: judgeId,
        action: "EVALUATION_SUBMITTED",
        resourceType: "CompetitionEvaluation",
        resourceId: evaluation.id,
        companyId: evaluation.competition.companyId,
        after: { weightedTotal: submitted.weightedTotal },
      },
      tx
    );

    return submitted;
  });
}
