import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import { decideAppeal, submitAppeal } from "../../services/appeals.service.js";
import {
  approveResult,
  prepareResultDraft,
  submitResultForApproval,
} from "../../services/results.service.js";

export const companyResultsRouter = Router({ mergeParams: true });
export const publicResultsRouter = Router({ mergeParams: true });
export const appealsRouter = Router();

companyResultsRouter.use(requireAuth);
appealsRouter.use(requireAuth);

const submitAppealSchema = z
  .object({
    resultId: z.string().min(1),
    submissionId: z.string().min(1),
    category: z.enum([
      "PROCEDURAL_ERROR",
      "ELIGIBILITY",
      "CONFLICT_OF_INTEREST",
      "SCORE_CALCULATION",
    ]),
    explanation: z.string().trim().min(10).max(2000),
    evidenceMeta: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const decideAppealSchema = z
  .object({
    decision: z.enum(["UPHELD", "REJECTED", "CORRECTION_REQUIRED"]),
    decisionReason: z.string().trim().min(3).max(1000),
  })
  .strict();

// Company Result Routes
companyResultsRouter.post(
  "/results/prepare",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await prepareResultDraft({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
    });
    res.status(201).json({ result });
  })
);

companyResultsRouter.get(
  "/results",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const results = await prisma.competitionResult.findMany({
      where: { competitionId: String(req.params.competitionId) },
      include: { winners: { orderBy: { rank: "asc" } } },
      orderBy: { versionNumber: "desc" },
    });
    res.status(200).json({ results });
  })
);

companyResultsRouter.post(
  "/results/:resultId/submit",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await submitResultForApproval({
      companyId: String(req.params.companyId),
      resultId: String(req.params.resultId),
      actorUserId: ctx.userId,
    });
    res.status(200).json({ result });
  })
);

companyResultsRouter.post(
  "/results/:resultId/approve",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await approveResult({
      companyId: String(req.params.companyId),
      resultId: String(req.params.resultId),
      ownerUserId: ctx.userId,
    });
    res.status(200).json({ result });
  })
);

// Public Published Results & Participant Feedback
publicResultsRouter.get(
  "/:competitionId/results",
  asyncHandler(async (req, res) => {
    const published = await prisma.competitionResult.findFirst({
      where: { competitionId: String(req.params.competitionId), status: "PUBLISHED" },
      include: { winners: { orderBy: { rank: "asc" } } },
    });
    if (!published) {
      throw new AppError(404, "RESULTS_NOT_PUBLISHED", "Published results not found");
    }
    res.status(200).json({ result: published });
  })
);

publicResultsRouter.get(
  "/:competitionId/my-feedback",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const competitionId = String(req.params.competitionId);
    const published = await prisma.competitionResult.findFirst({
      where: { competitionId, status: "PUBLISHED" },
    });
    if (!published) {
      throw new AppError(404, "RESULTS_NOT_PUBLISHED", "Results are not published yet");
    }

    const feedbacks = await prisma.resultFeedback.findMany({
      where: {
        resultId: published.id,
        submission: {
          OR: [
            { ownerType: "SOLO", soloRegistration: { userId: ctx.userId } },
            {
              ownerType: "TEAM",
              teamRegistration: {
                team: { memberships: { some: { userId: ctx.userId, status: "ACTIVE" } } },
              },
            },
          ],
        },
      },
    });
    res.status(200).json({ feedbacks });
  })
);

// Appeals Routes
appealsRouter.post(
  "/",
  validateBody(submitAppealSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const appeal = await submitAppeal({ appellantId: ctx.userId, ...req.body });
    res.status(201).json({ appeal });
  })
);

appealsRouter.get(
  "/mine",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const appeals = await prisma.competitionAppeal.findMany({
      where: { appellantId: ctx.userId },
      orderBy: { submittedAt: "desc" },
    });
    res.status(200).json({ appeals });
  })
);

appealsRouter.get(
  "/assigned",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const appeals = await prisma.competitionAppeal.findMany({
      where: { reviewerId: ctx.userId },
      orderBy: { submittedAt: "asc" },
    });
    res.status(200).json({ appeals });
  })
);

appealsRouter.post(
  "/:appealId/decide",
  validateBody(decideAppealSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await decideAppeal({
      appealId: String(req.params.appealId),
      reviewerId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ appeal: updated });
  })
);
