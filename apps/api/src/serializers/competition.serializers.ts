import type { Competition } from "@prisma/client";

export function serializeCompetitionPublic(c: Competition & { company?: { id: string; name: string; slug: string } }) {
  return {
    id: c.id,
    title: c.title,
    slug: c.slug,
    summary: c.summary,
    description: c.description,
    category: c.category,
    skillLevel: c.skillLevel,
    format: c.format,
    status: c.status,
    minTeamSize: c.minTeamSize,
    maxTeamSize: c.maxTeamSize,
    eligibilityCriteria: c.eligibilityCriteria,
    registrationStartAt: c.registrationStartAt,
    registrationEndAt: c.registrationEndAt,
    competitionStartAt: c.competitionStartAt,
    competitionEndAt: c.competitionEndAt,
    submissionDeadlineAt: c.submissionDeadlineAt,
    publishedAt: c.publishedAt,
    company: c.company ? { id: c.company.id, name: c.company.name, slug: c.company.slug } : undefined,
  };
}

export function serializeCompetitionCompany(c: Competition) {
  return {
    ...serializeCompetitionPublic(c),
    companyId: c.companyId,
    createdById: c.createdById,
    archivedAt: c.archivedAt,
    cancelledAt: c.cancelledAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}
