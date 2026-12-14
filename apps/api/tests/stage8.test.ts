import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import {
  assignAppealReviewer,
  decideAppeal,
  submitAppeal,
} from "../src/services/appeals.service.js";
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
import { registerForCompetition } from "../src/services/registration.service.js";
import {
  approveResult,
  prepareResultDraft,
  publishResult,
  retractResult,
  submitResultForApproval,
} from "../src/services/results.service.js";
import { createSubmission } from "../src/services/submission.service.js";

describe("Stage 8 — Results, Winners & Appeals", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Deterministic results, Owner approval, Platform Admin publish/retract & Appeals", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `r_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const admin = await prisma.user.create({
      data: { name: "Admin", email: `r_a_${randomUUID()}@example.com`, emailVerified: true },
    });
    const judge = await prisma.user.create({
      data: { name: "Judge", email: `r_j_${randomUUID()}@example.com`, emailVerified: true },
    });
    const indReviewer = await prisma.user.create({
      data: { name: "IndRev", email: `r_ir_${randomUUID()}@example.com`, emailVerified: true },
    });
    const p1 = await prisma.user.create({
      data: { name: "P1", email: `r_p1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const p2 = await prisma.user.create({
      data: { name: "P2", email: `r_p2_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Results Co",
      slug: `res-co-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Results Comp",
      slug: `res-comp-${randomUUID().slice(0, 6)}`,
      summary: "Results competition summary",
      description: "Results competition description.",
      category: "WEB_DEVELOPMENT",
      skillLevel: "BEGINNER",
      format: "SOLO",
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 24 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "PUBLISHED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_OPEN" });
    await registerForCompetition(comp.id, p1.id);
    await registerForCompetition(comp.id, p2.id);
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_CLOSED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "IN_PROGRESS" });

    const { submission: s1 } = await createSubmission({ competitionId: comp.id, userId: p1.id, description: "P1 submission." });
    const { submission: s2 } = await createSubmission({ competitionId: comp.id, userId: p2.id, description: "P2 submission." });

    await assignJudge({ companyId: company.id, competitionId: comp.id, judgeId: judge.id, actorUserId: owner.id });
    const criteria = await configureEvaluationCriteria({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      criteria: [{ name: "Overall", description: "Overall quality", maxScore: 10, weight: 100, displayOrder: 1 }],
    });
    await finalizeEvaluationCriteria({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id });

    // Move schedule to past for evaluation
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

    // Incomplete evaluations block result preparation
    await expect(
      prepareResultDraft({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id })
    ).rejects.toThrow(/no submitted evaluations/i);

    const d1 = await upsertEvaluationDraft({
      submissionId: s1.id,
      judgeId: judge.id,
      scores: [{ criterionId: criteria[0]!.id, score: 9 }],
      feedback: "Great work P1",
      privateNotes: "Secret note 1",
    });
    await submitEvaluation(d1.id, judge.id);

    const d2 = await upsertEvaluationDraft({
      submissionId: s2.id,
      judgeId: judge.id,
      scores: [{ criterionId: criteria[0]!.id, score: 7 }],
      feedback: "Good work P2",
      privateNotes: "Secret note 2",
    });
    await submitEvaluation(d2.id, judge.id);

    const draft = await prepareResultDraft({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id });
    expect(draft.winners).toHaveLength(2);
    expect(draft.winners[0]!.submissionId).toBe(s1.id);
    expect(draft.winners[0]!.rank).toBe(1);

    await submitResultForApproval({ companyId: company.id, resultId: draft.id, actorUserId: owner.id });
    await approveResult({ companyId: company.id, resultId: draft.id, ownerUserId: owner.id });

    // Idempotent publish
    const pub1 = await publishResult(draft.id, admin.id);
    const pub2 = await publishResult(draft.id, admin.id);
    expect(pub1.status).toBe("PUBLISHED");
    expect(pub2.status).toBe("PUBLISHED");

    // P2 submits appeal within 7-day window
    const appeal = await submitAppeal({
      resultId: draft.id,
      appellantId: p2.id,
      submissionId: s2.id,
      category: "SCORE_CALCULATION",
      explanation: "Requesting score calculation review.",
    });

    // Original judge cannot review appeal of their own evaluation
    await expect(
      assignAppealReviewer({ appealId: appeal.id, reviewerId: judge.id, adminUserId: admin.id })
    ).rejects.toThrow(/original judge/i);

    await assignAppealReviewer({ appealId: appeal.id, reviewerId: indReviewer.id, adminUserId: admin.id });
    const decided = await decideAppeal({
      appealId: appeal.id,
      reviewerId: indReviewer.id,
      decision: "REJECTED",
      decisionReason: "Score calculation verified accurate.",
    });
    expect(decided.status).toBe("REJECTED");

    // Retract published result
    const retracted = await retractResult({ resultId: draft.id, adminUserId: admin.id, reason: "Manual audit" });
    expect(retracted.status).toBe("RETRACTED");
  });
});
