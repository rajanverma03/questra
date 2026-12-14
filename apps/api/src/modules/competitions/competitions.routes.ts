import type {
  CompetitionCategory,
  CompetitionFormat,
  SkillLevel,
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth, requireVerifiedEmail } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCompetitionCompany,
  serializeCompetitionPublic,
} from "../../serializers/competition.serializers.js";
import {
  serializeRegistrationForCompany,
  serializeRegistrationForParticipant,
} from "../../serializers/registration.serializers.js";
import { serializeTeamRegistration } from "../../serializers/team.serializers.js";
import { serializeSubmission } from "../../serializers/submission.serializers.js";
import {
  createCompetition,
  listPublicCompetitions,
  transitionCompetitionStatus,
  updateDraftCompetition,
} from "../../services/competition.service.js";
import { registerForCompetition } from "../../services/registration.service.js";

export const publicCompetitionsRouter = Router();
export const companyCompetitionsRouter = Router({ mergeParams: true });

const categoryEnum = z.enum([
  "WEB_DEVELOPMENT",
  "APP_DEVELOPMENT",
  "UI_UX_PRODUCT_DESIGN",
  "AI_ML",
  "DATA_ANALYTICS",
  "GAME_DEVELOPMENT",
  "CYBERSECURITY",
  "CLOUD_DEVOPS",
  "SOFTWARE_SYSTEMS_ENGINEERING",
]);

const skillEnum = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
const formatEnum = z.enum(["SOLO", "TEAM"]);
const statusEnum = z.enum([
  "DRAFT",
  "PUBLISHED",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "ARCHIVED",
]);

const createCompetitionSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(2).max(64),
    summary: z.string().trim().min(10).max(300),
    description: z.string().trim().min(20).max(10000),
    category: categoryEnum,
    skillLevel: skillEnum,
    format: formatEnum,
    minTeamSize: z.number().int().min(1).max(20).nullable().optional(),
    maxTeamSize: z.number().int().min(1).max(20).nullable().optional(),
    eligibilityCriteria: z.string().trim().max(2000).nullable().optional(),
    registrationStartAt: z.coerce.date().nullable().optional(),
    registrationEndAt: z.coerce.date().nullable().optional(),
    competitionStartAt: z.coerce.date().nullable().optional(),
    competitionEndAt: z.coerce.date().nullable().optional(),
    submissionDeadlineAt: z.coerce.date().nullable().optional(),
  })
  .strict();

const updateDraftSchema = createCompetitionSchema.partial().omit({ slug: true, format: true });

const transitionSchema = z.object({ status: statusEnum }).strict();

// Public Discovery Routes
publicCompetitionsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const result = await listPublicCompetitions({
      category: req.query.category as CompetitionCategory | undefined,
      skillLevel: req.query.skillLevel as SkillLevel | undefined,
      format: req.query.format as CompetitionFormat | undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
    });
    res.status(200).json({
      competitions: result.items.map(serializeCompetitionPublic),
      pagination: {
        total: result.total,
        page: result.page,
        limit: result.limit,
      },
    });
  })
);

publicCompetitionsRouter.get(
  "/:competitionId",
  asyncHandler(async (req, res) => {
    const competition = await prisma.competition.findFirst({
      where: {
        id: String(req.params.competitionId),
        status: { in: ["PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "IN_PROGRESS", "COMPLETED"] },
        company: { status: "ACTIVE", deletedAt: null },
      },
      include: { company: { select: { id: true, name: true, slug: true } } },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    res.status(200).json({ competition: serializeCompetitionPublic(competition) });
  })
);

publicCompetitionsRouter.post(
  "/:competitionId/register",
  requireAuth,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const registration = await registerForCompetition(String(req.params.competitionId), ctx.userId);
    res.status(201).json({ registration: serializeRegistrationForParticipant(registration) });
  })
);

// Company Management Routes
companyCompetitionsRouter.use(requireAuth);

companyCompetitionsRouter.post(
  "/",
  validateBody(createCompetitionSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const competition = await createCompetition({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(201).json({ competition: serializeCompetitionCompany(competition) });
  })
);

companyCompetitionsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const competitions = await prisma.competition.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ competitions: competitions.map(serializeCompetitionCompany) });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const competition = await prisma.competition.findFirst({
      where: { id: String(req.params.competitionId), companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    res.status(200).json({ competition: serializeCompetitionCompany(competition) });
  })
);

companyCompetitionsRouter.patch(
  "/:competitionId",
  validateBody(updateDraftSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await updateDraftCompetition({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ competition: serializeCompetitionCompany(updated) });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionRegistration.findMany({
        where: { competitionId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeRegistrationForCompany),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/team-registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionTeamRegistration.findMany({
        where: { competitionId },
        include: { team: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeTeamRegistration),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/submissions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    if (!competition.submissionDeadlineAt || Date.now() <= competition.submissionDeadlineAt.getTime()) {
      throw new AppError(403, "BEFORE_SUBMISSION_DEADLINE", "Company staff cannot view submissions before the submission deadline");
    }

    const submissions = await prisma.competitionSubmission.findMany({
      where: { competitionId },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({ submissions: submissions.map(serializeSubmission) });
  })
);

companyCompetitionsRouter.post(
  "/:competitionId/publish",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await transitionCompetitionStatus({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      targetStatus: "PUBLISHED",
    });
    res.status(200).json({ competition: serializeCompetitionCompany(updated) });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionRegistration.findMany({
        where: { competitionId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeRegistrationForCompany),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/team-registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionTeamRegistration.findMany({
        where: { competitionId },
        include: { team: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeTeamRegistration),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/submissions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    if (!competition.submissionDeadlineAt || Date.now() <= competition.submissionDeadlineAt.getTime()) {
      throw new AppError(403, "BEFORE_SUBMISSION_DEADLINE", "Company staff cannot view submissions before the submission deadline");
    }

    const submissions = await prisma.competitionSubmission.findMany({
      where: { competitionId },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({ submissions: submissions.map(serializeSubmission) });
  })
);

companyCompetitionsRouter.post(
  "/:competitionId/status",
  validateBody(transitionSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await transitionCompetitionStatus({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      targetStatus: req.body.status,
    });
    res.status(200).json({ competition: serializeCompetitionCompany(updated) });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionRegistration.findMany({
        where: { competitionId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeRegistrationForCompany),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/team-registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionTeamRegistration.findMany({
        where: { competitionId },
        include: { team: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeTeamRegistration),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/submissions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    if (!competition.submissionDeadlineAt || Date.now() <= competition.submissionDeadlineAt.getTime()) {
      throw new AppError(403, "BEFORE_SUBMISSION_DEADLINE", "Company staff cannot view submissions before the submission deadline");
    }

    const submissions = await prisma.competitionSubmission.findMany({
      where: { competitionId },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({ submissions: submissions.map(serializeSubmission) });
  })
);

companyCompetitionsRouter.post(
  "/:competitionId/archive",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await transitionCompetitionStatus({
      companyId: String(req.params.companyId),
      competitionId: String(req.params.competitionId),
      actorUserId: ctx.userId,
      targetStatus: "ARCHIVED",
    });
    res.status(200).json({ competition: serializeCompetitionCompany(updated) });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionRegistration.findMany({
        where: { competitionId },
        include: { user: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeRegistrationForCompany),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/team-registrations",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
      select: { id: true },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const [registrations, registeredCount, cancelledCount] = await Promise.all([
      prisma.competitionTeamRegistration.findMany({
        where: { competitionId },
        include: { team: { select: { id: true, name: true } } },
        orderBy: { registeredAt: "desc" },
      }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "REGISTERED" } }),
      prisma.competitionTeamRegistration.count({ where: { competitionId, status: "CANCELLED" } }),
    ]);

    res.status(200).json({
      registrations: registrations.map(serializeTeamRegistration),
      counts: {
        registered: registeredCount,
        cancelled: cancelledCount,
        total: registeredCount + cancelledCount,
      },
    });
  })
);

companyCompetitionsRouter.get(
  "/:competitionId/submissions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const competitionId = String(req.params.competitionId);

    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await prisma.competition.findFirst({
      where: { id: competitionId, companyId },
    });
    if (!competition) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    if (!competition.submissionDeadlineAt || Date.now() <= competition.submissionDeadlineAt.getTime()) {
      throw new AppError(403, "BEFORE_SUBMISSION_DEADLINE", "Company staff cannot view submissions before the submission deadline");
    }

    const submissions = await prisma.competitionSubmission.findMany({
      where: { competitionId },
      include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({ submissions: submissions.map(serializeSubmission) });
  })
);
