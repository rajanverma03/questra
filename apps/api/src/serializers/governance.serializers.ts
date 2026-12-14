import type {
  CompetitionCancellationRequest,
  SupportTicket,
  SupportTicketMessage,
  UserReport,
} from "@prisma/client";

export function serializeCancellationRequest(r: CompetitionCancellationRequest) {
  return {
    id: r.id,
    competitionId: r.competitionId,
    requestedById: r.requestedById,
    reason: r.reason,
    status: r.status,
    reviewedById: r.reviewedById,
    decisionReason: r.decisionReason,
    reviewedAt: r.reviewedAt,
    executedById: r.executedById,
    executedAt: r.executedAt,
    createdAt: r.createdAt,
  };
}

export function serializeReportForReporter(r: UserReport) {
  return {
    id: r.id,
    targetType: r.targetType,
    targetId: r.targetId,
    category: r.category,
    description: r.description,
    status: r.status,
    resolution: r.resolution,
    resolvedAt: r.resolvedAt,
    createdAt: r.createdAt,
  };
}

export function serializeReportForAdmin(r: UserReport) {
  return {
    ...serializeReportForReporter(r),
    reporterId: r.reporterId,
    moderatorId: r.moderatorId,
    internalNotes: r.internalNotes,
  };
}

export function serializeTicketMessage(m: SupportTicketMessage) {
  return {
    id: m.id,
    ticketId: m.ticketId,
    authorId: m.authorId,
    body: m.body,
    isInternal: m.isInternal,
    createdAt: m.createdAt,
  };
}

export function serializeTicketForUser(
  t: SupportTicket & { messages?: SupportTicketMessage[] }
) {
  return {
    id: t.id,
    subject: t.subject,
    category: t.category,
    status: t.status,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    messages: t.messages?.filter((m) => !m.isInternal).map(serializeTicketMessage),
  };
}

export function serializeTicketForAdmin(
  t: SupportTicket & { messages?: SupportTicketMessage[] }
) {
  return {
    id: t.id,
    userId: t.userId,
    subject: t.subject,
    category: t.category,
    status: t.status,
    assignedToId: t.assignedToId,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    messages: t.messages?.map(serializeTicketMessage),
  };
}
