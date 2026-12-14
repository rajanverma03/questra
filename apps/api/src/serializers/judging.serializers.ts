import type {
  CompetitionEvaluation,
  CompetitionEvaluationCriterion,
  CompetitionEvaluationScore,
  CompetitionJudgeAssignment,
} from "@prisma/client";

export function serializeJudgeAssignment(
  a: CompetitionJudgeAssignment & { judge?: { id: string; name: string } }
) {
  return {
    id: a.id,
    competitionId: a.competitionId,
    judgeId: a.judgeId,
    judgeName: a.judge?.name,
    status: a.status,
    assignedAt: a.assignedAt,
    revokedAt: a.revokedAt,
  };
}

export function serializeCriterion(c: CompetitionEvaluationCriterion) {
  return {
    id: c.id,
    competitionId: c.competitionId,
    name: c.name,
    description: c.description,
    maxScore: c.maxScore,
    weight: c.weight,
    displayOrder: c.displayOrder,
  };
}

export function serializeEvaluationForJudge(
  e: CompetitionEvaluation & { scores?: CompetitionEvaluationScore[] }
) {
  return {
    id: e.id,
    competitionId: e.competitionId,
    submissionId: e.submissionId,
    status: e.status,
    weightedTotal: e.weightedTotal,
    feedback: e.feedback,
    privateNotes: e.privateNotes,
    submittedAt: e.submittedAt,
    lockedAt: e.lockedAt,
    scores: e.scores?.map((s) => ({ criterionId: s.criterionId, score: s.score })),
  };
}
