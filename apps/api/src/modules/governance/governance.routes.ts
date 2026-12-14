import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth } from "../../middlewares/auth.js";
import { requirePlatformRole } from "../../middlewares/authorize.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCancellationRequest,
  serializeReportForAdmin,
  serializeReportForReporter,
  serializeTicketForAdmin,
  serializeTicketForUser,
  serializeTicketMessage,
} from "../../serializers/governance.serializers.js";
import {
  addSupportTicketMessage,
  createSupportTicket,
  createUserReport,
  executeCancellationRequest,
  moderateReport,
  requestCompetitionCancellation,
  reviewCancellationRequest,
} from "../../services/governance.service.js";

export const companyCancellationRouter = Router({ mergeParams: true });
export const reportsRouter = Router();
export const supportTicketsRouter = Router();
export const adminGovernanceRouter = Router();

companyCancellationRouter.use(requireAuth);
reportsRouter.use(requireAuth);
supportTicketsRouter.use(requireAuth);
adminGovernanceRouter.use(requireAuth, requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"));

const reasonSchema = z.object({ reason: z.string().trim().min(5).max(1000) }).strict();
const reviewCancellationSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    decisionReason: z.string().trim().min(5).max(1000),
  })
  .strict();

const createReportSchema = z
  .object({
    targetType: z.enum(["USER", "COMPANY", "COMPETITION", "TEAM", "SUBMISSION"]),
    targetId: z.string().min(1),
    category: z.string().trim().min(2).max(100),
    description: z.string().trim().min(10).max(2000),
  })
  .strict();

const moderateReportSchema = z
  .object({
    status: z.enum(["UNDER_REVIEW", "ACTION_REQUIRED", "RESOLVED", "DISMISSED"]),
    resolution: z.string().trim().min(3).max(1000).optional(),
    internalNotes: z.string().trim().max(2000).optional(),
  })
  .strict();

const createTicketSchema = z
  .object({
    subject: z.string().trim().min(3).max(200),
    category: z.string().trim().min(2).max(100),
    description: z.string().trim().min(10).max(4000),
  })
  .strict();

const userMessageSchema = z.object({ body: z.string().trim().min(1).max(4000) }).strict();
const adminMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(4000),
    isInternal: z.boolean().default(false),
    status: z.enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"]).optional(),
  })
  .strict();

// Company Cancellation Routes
companyCancellationRouter.post(
  "/cancellation-requests",
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const request = await requestCompetitionCancellation({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      ownerUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(201).json({ request: serializeCancellationRequest(request) });
  })
);

companyCancellationRouter.get(
  "/cancellation-requests",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const requests = await prisma.competitionCancellationRequest.findMany({
      where: { competitionId: String(req.params.competitionId) },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ requests: requests.map(serializeCancellationRequest) });
  })
);

// User Reports Routes
reportsRouter.post(
  "/",
  validateBody(createReportSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const report = await createUserReport({ reporterId: ctx.userId, ...req.body });
    res.status(201).json({ report: serializeReportForReporter(report) });
  })
);

reportsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const reports = await prisma.userReport.findMany({
      where: { reporterId: ctx.userId },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ reports: reports.map(serializeReportForReporter) });
  })
);

// Support Ticket Routes (User)
supportTicketsRouter.post(
  "/",
  validateBody(createTicketSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const ticket = await createSupportTicket({ userId: ctx.userId, ...req.body });
    res.status(201).json({ ticket: serializeTicketForUser(ticket) });
  })
);

supportTicketsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const tickets = await prisma.supportTicket.findMany({
      where: { userId: ctx.userId },
      orderBy: { updatedAt: "desc" },
    });
    res.status(200).json({ tickets: tickets.map(serializeTicketForUser) });
  })
);

supportTicketsRouter.get(
  "/:ticketId",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: String(req.params.ticketId) },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!ticket || ticket.userId !== ctx.userId) {
      throw new AppError(404, "TICKET_NOT_FOUND", "Support ticket not found");
    }
    res.status(200).json({ ticket: serializeTicketForUser(ticket) });
  })
);

supportTicketsRouter.post(
  "/:ticketId/messages",
  validateBody(userMessageSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const msg = await addSupportTicketMessage({
      ticketId: String(req.params.ticketId),
      authorId: ctx.userId,
      body: req.body.body,
      isInternal: false,
      isStaff: false,
    });
    res.status(201).json({ message: serializeTicketMessage(msg) });
  })
);

// Admin Governance Routes
adminGovernanceRouter.get(
  "/cancellation-requests",
  asyncHandler(async (_req, res) => {
    const requests = await prisma.competitionCancellationRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.status(200).json({ requests: requests.map(serializeCancellationRequest) });
  })
);

adminGovernanceRouter.post(
  "/cancellation-requests/:requestId/review",
  validateBody(reviewCancellationSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await reviewCancellationRequest({
      requestId: String(req.params.requestId),
      adminUserId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ request: serializeCancellationRequest(updated) });
  })
);

adminGovernanceRouter.post(
  "/cancellation-requests/:requestId/execute",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const executed = await executeCancellationRequest(String(req.params.requestId), ctx.userId);
    res.status(200).json({ request: serializeCancellationRequest(executed) });
  })
);

adminGovernanceRouter.get(
  "/reports",
  asyncHandler(async (_req, res) => {
    const reports = await prisma.userReport.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.status(200).json({ reports: reports.map(serializeReportForAdmin) });
  })
);

adminGovernanceRouter.post(
  "/reports/:reportId/moderate",
  validateBody(moderateReportSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await moderateReport({
      reportId: String(req.params.reportId),
      moderatorId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ report: serializeReportForAdmin(updated) });
  })
);

adminGovernanceRouter.get(
  "/support/tickets",
  asyncHandler(async (_req, res) => {
    const tickets = await prisma.supportTicket.findMany({
      orderBy: { updatedAt: "desc" },
      take: 50,
    });
    res.status(200).json({ tickets: tickets.map(serializeTicketForAdmin) });
  })
);

adminGovernanceRouter.post(
  "/support/tickets/:ticketId/messages",
  validateBody(adminMessageSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const msg = await addSupportTicketMessage({
      ticketId: String(req.params.ticketId),
      authorId: ctx.userId,
      body: req.body.body,
      isInternal: req.body.isInternal,
      isStaff: true,
      newStatus: req.body.status,
    });
    res.status(201).json({ message: serializeTicketMessage(msg) });
  })
);
