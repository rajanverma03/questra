import type { PrizeType } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

export async function createPrize(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
  name: string;
  description?: string | null;
  prizeType: PrizeType;
  amountMinor?: number | null;
  currency?: string | null;
  eligibleRank: number;
}) {
  if (params.prizeType === "CASH" && (!params.amountMinor || params.amountMinor <= 0 || !params.currency)) {
    throw new AppError(400, "INVALID_CASH_PRIZE", "CASH prizes require positive amountMinor and currency");
  }
  if (params.prizeType === "NON_CASH" && (params.amountMinor || params.currency)) {
    throw new AppError(400, "INVALID_NON_CASH_PRIZE", "NON_CASH prizes must not specify amountMinor or currency");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const publishedResult = await tx.competitionResult.findFirst({
      where: { competitionId: params.competitionId, status: "PUBLISHED" },
      select: { id: true },
    });
    if (publishedResult) {
      throw new AppError(409, "RESULTS_ALREADY_PUBLISHED", "Cannot modify prizes after results are published");
    }

    const prize = await tx.competitionPrize.create({
      data: {
        competitionId: params.competitionId,
        name: params.name.trim(),
        description: params.description ?? null,
        prizeType: params.prizeType,
        amountMinor: params.prizeType === "CASH" ? params.amountMinor! : null,
        currency: params.prizeType === "CASH" ? params.currency!.toUpperCase() : null,
        eligibleRank: params.eligibleRank,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "PRIZE_CREATED",
        resourceType: "CompetitionPrize",
        resourceId: prize.id,
        companyId: params.companyId,
        after: { prizeType: prize.prizeType, eligibleRank: prize.eligibleRank },
      },
      tx
    );

    return prize;
  });
}

export async function allocateWinnerPrize(params: {
  companyId: string;
  competitionId: string;
  winnerId: string;
  prizeId: string;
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

    const winner = await tx.competitionWinner.findUnique({
      where: { id: params.winnerId },
      include: {
        result: true,
        submission: {
          include: {
            soloRegistration: true,
            teamRegistration: { include: { team: true } },
          },
        },
      },
    });
    if (!winner || winner.result.competitionId !== params.competitionId || winner.result.status !== "PUBLISHED") {
      throw new AppError(409, "INVALID_WINNER", "Winner must belong to a PUBLISHED result for this competition");
    }

    const prize = await tx.competitionPrize.findUnique({ where: { id: params.prizeId } });
    if (!prize || prize.competitionId !== params.competitionId || prize.eligibleRank !== winner.rank) {
      throw new AppError(409, "PRIZE_MISMATCH", "Prize does not match competition or winner rank");
    }

    const recipientUserId =
      winner.submission.ownerType === "SOLO"
        ? winner.submission.soloRegistration?.userId
        : winner.submission.teamRegistration?.team.leaderId;
    if (!recipientUserId) {
      throw new AppError(409, "RECIPIENT_NOT_FOUND", "Could not resolve recipient user");
    }

    const allocation = await tx.winnerPrizeAllocation.create({
      data: {
        competitionId: params.competitionId,
        resultId: winner.resultId,
        winnerId: winner.id,
        prizeId: prize.id,
      },
    });

    const payout = await tx.payout.create({
      data: {
        allocationId: allocation.id,
        recipientUserId,
        amountMinor: prize.amountMinor ?? 0,
        currency: prize.currency ?? "INR",
        status: "PENDING",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "WINNER_PRIZE_ALLOCATED",
        resourceType: "WinnerPrizeAllocation",
        resourceId: allocation.id,
        companyId: params.companyId,
        after: { payoutId: payout.id, recipientUserId },
      },
      tx
    );

    await createInAppNotification(
      {
        userId: recipientUserId,
        type: "PRIZE_ALLOCATED",
        title: "Prize allocated",
        body: `Prize "${prize.name}" has been allocated to you.`,
        entityType: "Payout",
        entityId: payout.id,
        dedupeKey: `prize_alloc:${allocation.id}`,
      },
      tx
    );

    return { allocation, payout };
  });
}

export async function approvePayout(params: {
  companyId: string;
  payoutId: string;
  ownerUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.ownerUserId } },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may approve payouts");
    }

    const payout = await tx.payout.findUnique({
      where: { id: params.payoutId },
      include: { allocation: true },
    });
    if (!payout || payout.allocation.competitionId !== params.companyId && false) {
      throw new AppError(404, "PAYOUT_NOT_FOUND", "Payout not found");
    }
    if (payout.status !== "PENDING") {
      throw new AppError(409, "INVALID_PAYOUT_STATUS", "Only PENDING payouts can be approved");
    }

    const updated = await tx.payout.update({
      where: { id: payout.id },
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
        action: "PAYOUT_APPROVED",
        resourceType: "Payout",
        resourceId: payout.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function recordManualPayoutExecution(params: {
  companyId: string;
  payoutId: string;
  ownerUserId: string;
  externalReference: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.ownerUserId } },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may record payout execution");
    }

    const payout = await tx.payout.findUnique({ where: { id: params.payoutId } });
    if (!payout) {
      throw new AppError(404, "PAYOUT_NOT_FOUND", "Payout not found");
    }
    if (payout.status !== "APPROVED" && payout.status !== "PROCESSING") {
      throw new AppError(409, "INVALID_PAYOUT_STATUS", "Payout must be APPROVED or PROCESSING to complete");
    }
    if (payout.manualReviewRequired) {
      throw new AppError(409, "MANUAL_REVIEW_REQUIRED", "Payout requires manual review before execution");
    }

    const updated = await tx.payout.update({
      where: { id: payout.id },
      data: {
        status: "COMPLETED",
        executedById: params.ownerUserId,
        executedAt: new Date(),
        externalReference: params.externalReference.trim(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.ownerUserId,
        action: "PAYOUT_COMPLETED",
        resourceType: "Payout",
        resourceId: payout.id,
        companyId: params.companyId,
      },
      tx
    );

    await createInAppNotification(
      {
        userId: payout.recipientUserId,
        type: "PAYOUT_COMPLETED",
        title: "Payout completed",
        body: "Your competition prize payout has been recorded as completed.",
        entityType: "Payout",
        entityId: payout.id,
        dedupeKey: `payout_done:${payout.id}`,
      },
      tx
    );

    return updated;
  });
}

export async function recordPayoutFailure(params: {
  companyId: string;
  payoutId: string;
  ownerUserId: string;
  failureReason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const payout = await tx.payout.findUnique({ where: { id: params.payoutId } });
    if (!payout) {
      throw new AppError(404, "PAYOUT_NOT_FOUND", "Payout not found");
    }
    if (payout.status === "COMPLETED") {
      throw new AppError(409, "ALREADY_COMPLETED", "Completed payouts cannot be marked failed");
    }

    const updated = await tx.payout.update({
      where: { id: payout.id },
      data: {
        status: "FAILED",
        failureReason: params.failureReason.trim(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.ownerUserId,
        action: "PAYOUT_FAILED",
        resourceType: "Payout",
        resourceId: payout.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}
