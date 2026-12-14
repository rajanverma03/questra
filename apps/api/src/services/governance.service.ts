import type {
  ReportStatus,
  ReportTargetType,
  SupportTicketStatus,
} from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

// ============================================================================
// Competition Cancellation Workflow
// ============================================================================

export async function requestCompetitionCancellation(params: {
  companyId: string;
  competitionId: string;
  ownerUserId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.ownerUserId } },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may request competition cancellation");
    }

    const competition = await tx.competition.findFirst({
      where: { id: params.competitionId, companyId: params.companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    if (competition.status === "CANCELLED" || competition.status === "ARCHIVED") {
      throw new AppError(409, "INVALID_COMPETITION_STATE", "Competition is already cancelled or archived");
    }

    const req = await tx.competitionCancellationRequest.create({
      data: {
        competitionId: params.competitionId,
        requestedById: params.ownerUserId,
        reason: params.reason.trim(),
        status: "PENDING_APPROVAL",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.ownerUserId,
        action: "COMPETITION_CANCELLATION_REQUESTED",
        resourceType: "CompetitionCancellationRequest",
        resourceId: req.id,
        companyId: params.companyId,
      },
      tx
    );

    return req;
  });
}

export async function reviewCancellationRequest(params: {
  requestId: string;
  adminUserId: string;
  decision: "APPROVED" | "REJECTED";
  decisionReason: string;
}) {
  return prisma.$transaction(async (tx) => {
    const req = await tx.competitionCancellationRequest.findUnique({
      where: { id: params.requestId },
      include: { competition: true },
    });
    if (!req) {
      throw new AppError(404, "CANCELLATION_REQUEST_NOT_FOUND", "Cancellation request not found");
    }
    if (req.status !== "PENDING_APPROVAL") {
      throw new AppError(409, "INVALID_REQUEST_STATUS", "Cancellation request is not pending approval");
    }

    const updated = await tx.competitionCancellationRequest.update({
      where: { id: req.id },
      data: {
        status: params.decision,
        reviewedById: params.adminUserId,
        decisionReason: params.decisionReason.trim(),
        reviewedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.adminUserId,
        action: `COMPETITION_CANCELLATION_${params.decision}`,
        resourceType: "CompetitionCancellationRequest",
        resourceId: req.id,
        companyId: req.competition.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function executeCancellationRequest(requestId: string, adminUserId: string) {
  return prisma.$transaction(async (tx) => {
    const req = await tx.competitionCancellationRequest.findUnique({
      where: { id: requestId },
      include: { competition: true },
    });
    if (!req) {
      throw new AppError(404, "CANCELLATION_REQUEST_NOT_FOUND", "Cancellation request not found");
    }
    if (req.status === "EXECUTED") {
      return req; // Idempotent
    }
    if (req.status !== "APPROVED") {
      throw new AppError(409, "NOT_APPROVED", "Cancellation request must be APPROVED before execution");
    }

    const now = new Date();
    await tx.competition.update({
      where: { id: req.competitionId },
      data: { status: "CANCELLED", cancelledAt: now },
    });

    const executed = await tx.competitionCancellationRequest.update({
      where: { id: req.id },
      data: {
        status: "EXECUTED",
        executedById: adminUserId,
        executedAt: now,
      },
    });

    // Notify registered solo participants (idempotent)
    const regs = await tx.competitionRegistration.findMany({
      where: { competitionId: req.competitionId, status: "REGISTERED" },
      select: { userId: true },
    });
    for (const r of regs) {
      await createInAppNotification(
        {
          userId: r.userId,
          type: "COMPETITION_CANCELLED",
          title: "Competition cancelled",
          body: `Competition "${req.competition.title}" has been cancelled.`,
          entityType: "Competition",
          entityId: req.competitionId,
          dedupeKey: `comp_cancel:${req.id}:${r.userId}`,
        },
        tx
      );
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: adminUserId,
        action: "COMPETITION_CANCELLATION_EXECUTED",
        resourceType: "CompetitionCancellationRequest",
        resourceId: req.id,
        companyId: req.competition.companyId,
      },
      tx
    );

    return executed;
  });
}

// ============================================================================
// User Reports & Moderation
// ============================================================================

async function assertReportTargetExists(targetType: ReportTargetType, targetId: string) {
  let exists = false;
  if (targetType === "USER") {
    exists = Boolean(await prisma.user.findUnique({ where: { id: targetId }, select: { id: true } }));
  } else if (targetType === "COMPANY") {
    exists = Boolean(await prisma.company.findUnique({ where: { id: targetId }, select: { id: true } }));
  } else if (targetType === "COMPETITION") {
    exists = Boolean(await prisma.competition.findUnique({ where: { id: targetId }, select: { id: true } }));
  } else if (targetType === "TEAM") {
    exists = Boolean(await prisma.team.findUnique({ where: { id: targetId }, select: { id: true } }));
  } else if (targetType === "SUBMISSION") {
    exists = Boolean(await prisma.competitionSubmission.findUnique({ where: { id: targetId }, select: { id: true } }));
  }
  if (!exists) {
    throw new AppError(404, "REPORT_TARGET_NOT_FOUND", "Report target not found");
  }
}

export async function createUserReport(params: {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  category: string;
  description: string;
}) {
  await assertReportTargetExists(params.targetType, params.targetId);

  return prisma.$transaction(async (tx) => {
    const report = await tx.userReport.create({
      data: {
        reporterId: params.reporterId,
        targetType: params.targetType,
        targetId: params.targetId,
        category: params.category.trim(),
        description: params.description.trim(),
        status: "OPEN",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.reporterId,
        action: "USER_REPORT_CREATED",
        resourceType: "UserReport",
        resourceId: report.id,
        after: { targetType: params.targetType },
      },
      tx
    );

    return report;
  });
}

export async function moderateReport(params: {
  reportId: string;
  moderatorId: string;
  status: Extract<ReportStatus, "UNDER_REVIEW" | "ACTION_REQUIRED" | "RESOLVED" | "DISMISSED">;
  resolution?: string;
  internalNotes?: string;
}) {
  if ((params.status === "RESOLVED" || params.status === "DISMISSED") && !params.resolution) {
    throw new AppError(400, "RESOLUTION_REQUIRED", "Resolution reason is required when resolving or dismissing");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.userReport.findUnique({ where: { id: params.reportId } });
    if (!existing) {
      throw new AppError(404, "REPORT_NOT_FOUND", "Report not found");
    }

    const isFinal = params.status === "RESOLVED" || params.status === "DISMISSED";
    const updated = await tx.userReport.update({
      where: { id: existing.id },
      data: {
        status: params.status,
        moderatorId: params.moderatorId,
        resolution: params.resolution ?? existing.resolution,
        internalNotes: params.internalNotes ?? existing.internalNotes,
        resolvedAt: isFinal ? new Date() : existing.resolvedAt,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.moderatorId,
        action: `USER_REPORT_${params.status}`,
        resourceType: "UserReport",
        resourceId: existing.id,
      },
      tx
    );

    return updated;
  });
}

// ============================================================================
// Support Tickets
// ============================================================================

export async function createSupportTicket(params: {
  userId: string;
  subject: string;
  category: string;
  description: string;
}) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.create({
      data: {
        userId: params.userId,
        subject: params.subject.trim(),
        category: params.category.trim(),
        status: "OPEN",
      },
    });

    await tx.supportTicketMessage.create({
      data: {
        ticketId: ticket.id,
        authorId: params.userId,
        body: params.description.trim(),
        isInternal: false,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "SUPPORT_TICKET_CREATED",
        resourceType: "SupportTicket",
        resourceId: ticket.id,
      },
      tx
    );

    return tx.supportTicket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
  });
}

export async function addSupportTicketMessage(params: {
  ticketId: string;
  authorId: string;
  body: string;
  isInternal: boolean;
  isStaff: boolean;
  newStatus?: SupportTicketStatus;
}) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.findUnique({ where: { id: params.ticketId } });
    if (!ticket) {
      throw new AppError(404, "TICKET_NOT_FOUND", "Support ticket not found");
    }
    if (!params.isStaff && ticket.userId !== params.authorId) {
      throw new AppError(403, "FORBIDDEN", "Cannot access another user's support ticket");
    }
    if (!params.isStaff && params.isInternal) {
      throw new AppError(403, "FORBIDDEN", "Only staff can add internal notes");
    }
    if (!params.isStaff && (ticket.status === "RESOLVED" || ticket.status === "CLOSED")) {
      throw new AppError(409, "TICKET_CLOSED", "Cannot add messages to a resolved or closed ticket");
    }

    const msg = await tx.supportTicketMessage.create({
      data: {
        ticketId: ticket.id,
        authorId: params.authorId,
        body: params.body.trim(),
        isInternal: params.isInternal,
      },
    });

    if (params.newStatus && params.isStaff) {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: params.newStatus, assignedToId: params.authorId },
      });
    }

    if (params.isStaff && !params.isInternal) {
      await createInAppNotification(
        {
          userId: ticket.userId,
          type: "SUPPORT_TICKET_UPDATED",
          title: "Support ticket updated",
          body: `A staff reply was added to your ticket "${ticket.subject}".`,
          entityType: "SupportTicket",
          entityId: ticket.id,
          dedupeKey: `ticket_msg:${msg.id}`,
        },
        tx
      );
    }

    return msg;
  });
}
