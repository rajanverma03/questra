import type { CompetitionRegistration } from "@prisma/client";

export function serializeRegistrationForParticipant(
  r: CompetitionRegistration & { competition?: { id: string; title: string; slug: string; status: string } }
) {
  return {
    id: r.id,
    competitionId: r.competitionId,
    status: r.status,
    registeredAt: r.registeredAt,
    cancelledAt: r.cancelledAt,
    cancellationReason: r.cancellationReason,
    competition: r.competition
      ? {
          id: r.competition.id,
          title: r.competition.title,
          slug: r.competition.slug,
          status: r.competition.status,
        }
      : undefined,
  };
}

export function serializeRegistrationForCompany(
  r: CompetitionRegistration & { user?: { id: string; name: string } }
) {
  return {
    id: r.id,
    competitionId: r.competitionId,
    userId: r.userId,
    participantName: r.user?.name,
    status: r.status,
    registeredAt: r.registeredAt,
    cancelledAt: r.cancelledAt,
  };
}
