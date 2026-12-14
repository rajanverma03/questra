import type {
  CompetitionTeamRegistration,
  Team,
  TeamInvitation,
  TeamMembership,
} from "@prisma/client";

export function serializeTeam(t: Team) {
  return {
    id: t.id,
    name: t.name,
    leaderId: t.leaderId,
    status: t.status,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export function serializeTeamMember(m: TeamMembership & { user?: { id: string; name: string } }) {
  return {
    id: m.id,
    teamId: m.teamId,
    userId: m.userId,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt,
    leftAt: m.leftAt,
    user: m.user ? { id: m.user.id, name: m.user.name } : undefined,
  };
}

export function serializeTeamInvitation(inv: TeamInvitation) {
  return {
    id: inv.id,
    teamId: inv.teamId,
    invitedEmail: inv.invitedEmail,
    status: inv.status,
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
  };
}

export function serializeTeamRegistration(
  r: CompetitionTeamRegistration & { team?: { id: string; name: string } }
) {
  return {
    id: r.id,
    competitionId: r.competitionId,
    teamId: r.teamId,
    teamName: r.team?.name,
    status: r.status,
    registeredAt: r.registeredAt,
    cancelledAt: r.cancelledAt,
    cancellationReason: r.cancellationReason,
  };
}
