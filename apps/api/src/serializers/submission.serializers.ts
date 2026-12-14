import type {
  CompetitionSubmission,
  SubmissionAttachment,
  SubmissionVersion,
} from "@prisma/client";

export function serializeSubmissionVersion(v: SubmissionVersion) {
  return {
    id: v.id,
    submissionId: v.submissionId,
    versionNumber: v.versionNumber,
    description: v.description,
    repositoryUrl: v.repositoryUrl,
    demoUrl: v.demoUrl,
    videoUrl: v.videoUrl,
    documentUrl: v.documentUrl,
    aiAssistanceDisclosure: v.aiAssistanceDisclosure,
    createdById: v.createdById,
    submittedAt: v.submittedAt,
  };
}

export function serializeSubmissionAttachment(a: SubmissionAttachment) {
  return {
    id: a.id,
    submissionVersionId: a.submissionVersionId,
    originalFilename: a.originalFilename,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    status: a.status,
    createdAt: a.createdAt,
  };
}

export function serializeSubmission(
  s: CompetitionSubmission & { versions?: SubmissionVersion[] }
) {
  return {
    id: s.id,
    competitionId: s.competitionId,
    ownerType: s.ownerType,
    status: s.status,
    withdrawnAt: s.withdrawnAt,
    withdrawalReason: s.withdrawalReason,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    versions: s.versions ? s.versions.map(serializeSubmissionVersion) : undefined,
  };
}
