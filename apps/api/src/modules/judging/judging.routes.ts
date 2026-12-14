import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCriterion,
  serializeEvaluationForJudge,
  serializeJudgeAssignment,
} from "../../serializers/judging.serializers.js";
import { serializeSubmission } from "../../serializers/submission.serializers.js";
import {
  assignJudge,
  configureEvaluationCriteria,
  finalizeEvaluationCriteria,
  revokeJudgeAssignment,
  submitEvaluation,
  upsertEvaluationDraft,
} from "../../services/judging.service.js";

export const companyJudgingRouter = Router({ mergeParams: true });
export const judgeRouter = Router();

companyJudgingRouter.use(requireAuth);
judgeRouter.use(requireAuth);

const assignJudgeSchema = z.object({ judgeId: z.string().min(1) }).strict();
const criteriaSchema = z
  .object({
    criteria: z
      .array(
        z.object({
          name: z.string().trim().min(2).max(100),
          description: z.string().trim().min(2).max(500),
          maxScore: z.number().int().min(1).max(1000),
          weight: z.number().int().min(1).max(100),
          displayOrder: z.number().int().min(0),
        })
      )
      .min(1)
      .max(20),
  })
  .strict();

const draftEvaluationSchema = z
  .object({
    scores: z.array(z.object({ criterionId: z.string().min(1), score: z.number().int().min(0) })),
    feedback: z.string().trim().max(2000).nullable().optional(),
    privateNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict();

// Company Judging Routes
companyJudgingRouter.post(
  "/judges",
  validateBody(assignJudgeSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const assignment = await assignJudge({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      judgeId: req.body.judgeId,
      actorUserId: ctx.userId,
    });
    res.status(201).json({ assignment: serializeJudgeAssignment(assignment) });
  })
);

companyJudgingRouter.post(
  "/judges/:assignmentId/revoke",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await revokeJudgeAssignment({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      assignmentId: String(req.params.assignmentId),
      actorUserId: ctx.userId,
    });
    res.status(200).json({ assignment: serializeJudgeAssignment(updated) });
  })
);

companyJudgingRouter.get(
  "/judges",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const assignments = await prisma.competitionJudgeAssignment.findMany({
      where: { competitionId: String(req.params.competitionId) },
      include: { judge: { select: { id: true, name: true } } },
    });
    res.status(200).json({ assignments: assignments.map(serializeJudgeAssignment) });
  })
);

companyJudgingRouter.put(
  "/criteria",
  validateBody(criteriaSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const criteria = await configureEvaluationCriteria({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      criteria: req.body.criteria,
    });
    res.status(200).json({ criteria: criteria.map(serializeCriterion) });
  })
);

companyJudgingRouter.post(
  "/criteria/finalize",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    await finalizeEvaluationCriteria({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
    });
    res.status(200).json({ finalized: true });
  })
);

companyJudgingRouter.get(
  "/evaluations/progress",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const [draftCount, submittedCount] = await Promise.all([
      prisma.competitionEvaluation.count({ where: { competitionId, status: "DRAFT" } }),
      prisma.competitionEvaluation.count({ where: { competitionId, status: "SUBMITTED" } }),
    ]);
    res.status(200).json({ progress: { draft: draftCount, submitted: submittedCount } });
  })
);

// Judge Routes
judgeRouter.get(
  "/competitions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const assignments = await prisma.competitionJudgeAssignment.findMany({
      where: { judgeId: ctx.userId, status: "ACTIVE" },
      include: { competition: { select: { id: true, title: true, slug: true, status: true } } },
    });
    res.status(200).json({ competitions: assignments.map((a) => a.competition) });
  })
);

judgeRouter.get(
  "/competitions/:competitionId/submissions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const competitionId = String(req.params.competitionId);
    const assignment = await prisma.competitionJudgeAssignment.findFirst({
      where: { competitionId, judgeId: ctx.userId, status: "ACTIVE" },
    });
    if (!assignment) {
      throw new AppError(403, "FORBIDDEN", "Active judge assignment required");
    }
    const submissions = await prisma.competitionSubmission.findMany({
      where: { competitionId, status: "SUBMITTED" },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
    });
    res.status(200).json({ submissions: submissions.map(serializeSubmission) });
  })
);

judgeRouter.put(
  "/submissions/:submissionId/evaluation",
  validateBody(draftEvaluationSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const evaluation = await upsertEvaluationDraft({
      submissionId: String(req.params.submissionId),
      judgeId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ evaluation: serializeEvaluationForJudge(evaluation) });
  })
);

judgeRouter.post(
  "/evaluations/:evaluationId/submit",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const evaluation = await submitEvaluation(String(req.params.evaluationId), ctx.userId);
    res.status(200).json({ evaluation: serializeEvaluationForJudge(evaluation) });
  })
);
