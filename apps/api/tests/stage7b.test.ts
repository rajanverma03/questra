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
  revokeJudgeAssignment,
  submitEvaluation,
  upsertEvaluationDraft,
} from "../src/services/judging.service.js";
import { registerForCompetition } from "../src/services/registration.service.js";
import { createSubmission } from "../src/services/submission.service.js";

describe("Stage 7b — Judging & Evaluation", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Judge assignment COI, criteria 100% weight & immutability, evaluation scoring & lock", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `j_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const participant = await prisma.user.create({
      data: { name: "Part", email: `j_p_${randomUUID()}@example.com`, emailVerified: true },
    });
    const judge = await prisma.user.create({
      data: { name: "Judge", email: `j_j_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Judge Co",
      slug: `jco-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Judging Comp",
      slug: `jcomp-${randomUUID().slice(0, 6)}`,
      summary: "Judging competition summary",
      description: "Judging competition description.",
      category: "AI_ML",
      skillLevel: "INTERMEDIATE",
      format: "SOLO",
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 24 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "PUBLISHED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_OPEN" });
    await registerForCompetition(comp.id, participant.id);
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_CLOSED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "IN_PROGRESS" });

    const { submission } = await createSubmission({
      competitionId: comp.id,
      userId: participant.id,
      description: "Submission for judging.",
    });

    // COI: company owner cannot be assigned as judge
    await expect(
      assignJudge({ companyId: company.id, competitionId: comp.id, judgeId: owner.id, actorUserId: owner.id })
    ).rejects.toThrow(/conflict of interest/i);

    // COI: submitter cannot be assigned as judge
    await expect(
      assignJudge({ companyId: company.id, competitionId: comp.id, judgeId: participant.id, actorUserId: owner.id })
    ).rejects.toThrow(/submitter/i);

    // Valid judge assignment
    const assignment = await assignJudge({
      companyId: company.id,
      competitionId: comp.id,
      judgeId: judge.id,
      actorUserId: owner.id,
    });

    // Duplicate active assignment blocked
    await expect(
      assignJudge({ companyId: company.id, competitionId: comp.id, judgeId: judge.id, actorUserId: owner.id })
    ).rejects.toThrow(/already actively assigned/i);

    // Criteria weights != 100 rejected
    await expect(
      configureEvaluationCriteria({
        companyId: company.id,
        competitionId: comp.id,
        actorUserId: owner.id,
        criteria: [{ name: "Quality", description: "Code quality", maxScore: 10, weight: 50, displayOrder: 1 }],
      })
    ).rejects.toThrow(/100%/i);

    const criteria = await configureEvaluationCriteria({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      criteria: [
        { name: "Quality", description: "Code quality", maxScore: 10, weight: 60, displayOrder: 1 },
        { name: "Impact", description: "Business impact", maxScore: 10, weight: 40, displayOrder: 2 },
      ],
    });
    await finalizeEvaluationCriteria({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id });

    // Cannot modify finalized criteria
    await expect(
      configureEvaluationCriteria({
        companyId: company.id,
        competitionId: comp.id,
        actorUserId: owner.id,
        criteria: [{ name: "New", description: "New", maxScore: 10, weight: 100, displayOrder: 1 }],
      })
    ).rejects.toThrow(/finalized/i);

    // Cannot evaluate before submission deadline
    await expect(
      upsertEvaluationDraft({
        submissionId: submission.id,
        judgeId: judge.id,
        scores: [{ criterionId: criteria[0]!.id, score: 8 }],
      })
    ).rejects.toThrow(/deadline/i);

    // Move schedule to the past to simulate post-deadline evaluation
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

    // Score out of range rejected
    await expect(
      upsertEvaluationDraft({
        submissionId: submission.id,
        judgeId: judge.id,
        scores: [{ criterionId: criteria[0]!.id, score: 15 }],
      })
    ).rejects.toThrow(/between 0 and 10/i);

    // Valid draft + submit
    const draft = await upsertEvaluationDraft({
      submissionId: submission.id,
      judgeId: judge.id,
      scores: [
        { criterionId: criteria[0]!.id, score: 8 },
        { criterionId: criteria[1]!.id, score: 9 },
      ],
      feedback: "Strong architecture.",
      privateNotes: "Internal judge note.",
    });

    const submitted = await submitEvaluation(draft.id, judge.id);
    expect(submitted.status).toBe("SUBMITTED");
    expect(submitted.weightedTotal).toBe(84); // (8/10)*60 + (9/10)*40 = 48 + 36 = 84

    // Submitted evaluation is immutable at DB level
    await expect(
      prisma.$executeRaw`UPDATE competition_evaluations SET feedback = 'tampered' WHERE id = ${submitted.id}`
    ).rejects.toThrow();

    // Revoking judge assignment
    const revoked = await revokeJudgeAssignment({
      companyId: company.id,
      competitionId: comp.id,
      assignmentId: assignment.id,
      actorUserId: owner.id,
    });
    expect(revoked.status).toBe("REVOKED");
  });
});
