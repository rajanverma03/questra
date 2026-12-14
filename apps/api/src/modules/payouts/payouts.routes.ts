import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth } from "../../middlewares/auth.js";
import { requirePlatformRole } from "../../middlewares/authorize.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  allocateWinnerPrize,
  approvePayout,
  createPrize,
  recordManualPayoutExecution,
  recordPayoutFailure,
} from "../../services/payouts.service.js";

export const companyPayoutsRouter = Router({ mergeParams: true });
export const mePayoutsRouter = Router();
export const adminPayoutsRouter = Router();

companyPayoutsRouter.use(requireAuth);
mePayoutsRouter.use(requireAuth);
adminPayoutsRouter.use(requireAuth, requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"));

const createPrizeSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    prizeType: z.enum(["CASH", "NON_CASH"]),
    amountMinor: z.number().int().positive().nullable().optional(),
    currency: z.string().trim().length(3).nullable().optional(),
    eligibleRank: z.number().int().min(1).max(3),
  })
  .strict();

const allocateSchema = z.object({ winnerId: z.string().min(1), prizeId: z.string().min(1) }).strict();
const executeSchema = z.object({ externalReference: z.string().trim().min(3).max(120) }).strict();
const failSchema = z.object({ failureReason: z.string().trim().min(3).max(500) }).strict();

// Company Prize & Payout Routes
companyPayoutsRouter.post(
  "/prizes",
  validateBody(createPrizeSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const prize = await createPrize({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(201).json({ prize });
  })
);

companyPayoutsRouter.get(
  "/prizes",
  asyncHandler(async (req, res) => {
    const prizes = await prisma.competitionPrize.findMany({
      where: { competitionId: String(req.params.competitionId) },
      orderBy: { eligibleRank: "asc" },
    });
    res.status(200).json({ prizes });
  })
);

companyPayoutsRouter.post(
  "/allocations",
  validateBody(allocateSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await allocateWinnerPrize({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(201).json(result);
  })
);

companyPayoutsRouter.post(
  "/payouts/:payoutId/approve",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const payout = await approvePayout({
      companyId: String(req.params.companyId),
      payoutId: String(req.params.payoutId),
      ownerUserId: ctx.userId,
    });
    res.status(200).json({ payout });
  })
);

companyPayoutsRouter.post(
  "/payouts/:payoutId/execute",
  validateBody(executeSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const payout = await recordManualPayoutExecution({
      companyId: String(req.params.companyId),
      payoutId: String(req.params.payoutId),
      ownerUserId: ctx.userId,
      externalReference: req.body.externalReference,
    });
    res.status(200).json({ payout });
  })
);

companyPayoutsRouter.post(
  "/payouts/:payoutId/fail",
  validateBody(failSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const payout = await recordPayoutFailure({
      companyId: String(req.params.companyId),
      payoutId: String(req.params.payoutId),
      ownerUserId: ctx.userId,
      failureReason: req.body.failureReason,
    });
    res.status(200).json({ payout });
  })
);

// Participant Payout Routes
mePayoutsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const payouts = await prisma.payout.findMany({
      where: { recipientUserId: ctx.userId },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ payouts });
  })
);

// Platform Admin Manual-Review Routes
adminPayoutsRouter.get(
  "/manual-review",
  asyncHandler(async (_req, res) => {
    const payouts = await prisma.payout.findMany({
      where: { manualReviewRequired: true },
      orderBy: { updatedAt: "desc" },
    });
    res.status(200).json({ payouts });
  })
);

adminPayoutsRouter.get(
  "/:payoutId",
  asyncHandler(async (req, res) => {
    const payout = await prisma.payout.findUnique({
      where: { id: String(req.params.payoutId) },
    });
    if (!payout) {
      throw new AppError(404, "PAYOUT_NOT_FOUND", "Payout not found");
    }
    res.status(200).json({ payout });
  })
);
