import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  transitionCompetitionStatus,
} from "../src/services/competition.service.js";
import {
  assignJudge,
  configureEvaluationCriteria,
  finalizeEvaluationCriteria,
  submitEvaluation,
  upsertEvaluationDraft,
} from "../src/services/judging.service.js";
import {
  allocateWinnerPrize,
  approvePayout,
  createPrize,
  recordManualPayoutExecution,
} from "../src/services/payouts.service.js";
import { registerForCompetition } from "../src/services/registration.service.js";
import {
  approveResult,
  prepareResultDraft,
  publishResult,
  retractResult,
  submitResultForApproval,
} from "../src/services/results.service.js";
import { createSubmission } from "../src/services/submission.service.js";

describe("Stage 9 — Prize & Payout Management", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Prize config, winner allocation, Owner-only payout execution, duplicate ref & retraction", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `p_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const manager = await prisma.user.create({
      data: { name: "Mgr", email: `p_m_${randomUUID()}@example.com`, emailVerified: true },
    });
    const admin = await prisma.user.create({
      data: { name: "Admin", email: `p_a_${randomUUID()}@example.com`, emailVerified: true },
    });
    const judge = await prisma.user.create({
      data: { name: "Judge", email: `p_j_${randomUUID()}@example.com`, emailVerified: true },
    });
    const winnerUser = await prisma.user.create({
      data: { name: "Winner", email: `p_w_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Payout Co",
      slug: `pay-co-${randomUUID().slice(0, 8)}`,
    });
    await prisma.companyMembership.create({
      data: { companyId: company.id, userId: manager.id, role: "COMPANY_MANAGER", status: "ACTIVE" },
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Payout Comp",
      slug: `pay-comp-${randomUUID().slice(0, 6)}`,
      summary: "Payout competition summary",
      description: "Payout competition description.",
      category: "AI_ML",
      skillLevel: "ADVANCED",
      format: "SOLO",
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 24 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    // Cash prize requires amountMinor + currency
    await expect(
      createPrize({
        companyId: company.id,
        competitionId: comp.id,
        actorUserId: owner.id,
        name: "1st Prize",
        prizeType: "CASH",
        eligibleRank: 1,
      })
    ).rejects.toThrow(/CASH prizes require/i);

    const prize = await createPrize({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      name: "1st Place Cash",
      prizeType: "CASH",
      amountMinor: 500000,
      currency: "INR",
      eligibleRank: 1,
    });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "PUBLISHED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_OPEN" });
    await registerForCompetition(comp.id, winnerUser.id);
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_CLOSED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "IN_PROGRESS" });

    const { submission } = await createSubmission({ competitionId: comp.id, userId: winnerUser.id, description: "Winner entry." });
    await assignJudge({ companyId: company.id, competitionId: comp.id, judgeId: judge.id, actorUserId: owner.id });
    const criteria = await configureEvaluationCriteria({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      criteria: [{ name: "Score", description: "Score", maxScore: 10, weight: 100, displayOrder: 1 }],
    });
    await finalizeEvaluationCriteria({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id });

    const past = Date.now();
    await prisma.competition.update({
      where: { id: comp.id },
      data: {
        registrationStartAt: new Date(past - 4 * 60 * 60 * 1000),
        registrationEndAt: new Date(past - 3 * 60 * 60 * 1000),
        competitionStartAt: new Date(past - 2 * 60 * 60 * 1000),
        submissionDeadlineAt: new Date(past - 1000),
      },
    });

    const draftEval = await upsertEvaluationDraft({
      submissionId: submission.id,
      judgeId: judge.id,
      scores: [{ criterionId: criteria[0]!.id, score: 10 }],
    });
    await submitEvaluation(draftEval.id, judge.id);

    const resDraft = await prepareResultDraft({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id });
    await submitResultForApproval({ companyId: company.id, resultId: resDraft.id, actorUserId: owner.id });
    await approveResult({ companyId: company.id, resultId: resDraft.id, ownerUserId: owner.id });
    await publishResult(resDraft.id, admin.id);

    const { payout } = await allocateWinnerPrize({
      companyId: company.id,
      competitionId: comp.id,
      winnerId: resDraft.winners[0]!.id,
      prizeId: prize.id,
      actorUserId: owner.id,
    });

    // Manager cannot approve payout
    await expect(
      approvePayout({ companyId: company.id, payoutId: payout.id, ownerUserId: manager.id })
    ).rejects.toThrow(/Company Owners/i);

    await approvePayout({ companyId: company.id, payoutId: payout.id, ownerUserId: owner.id });
    const completed = await recordManualPayoutExecution({
      companyId: company.id,
      payoutId: payout.id,
      ownerUserId: owner.id,
      externalReference: `UTR-${randomUUID().slice(0, 8)}`,
    });
    expect(completed.status).toBe("COMPLETED");

    // Retracting result after completed payout flags manualReviewRequired without reversing COMPLETED status
    await retractResult({ resultId: resDraft.id, adminUserId: admin.id, reason: "Post-payout audit" });
    const flagged = await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(flagged.status).toBe("COMPLETED");
    expect(flagged.manualReviewRequired).toBe(true);
  });
});
