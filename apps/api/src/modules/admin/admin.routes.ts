import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth } from "../../middlewares/auth.js";
import { requirePlatformRole } from "../../middlewares/authorize.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCompanyDetail,
  serializeCompanyMember,
  serializeVerificationForAdmin,
} from "../../serializers/stage3a.serializers.js";
import { grantPlatformRole, revokePlatformRole } from "../../services/admin-role.service.js";
import {
  allowVerificationResubmission,
  changeCompanyStatus,
  reviewCompanyVerification,
  revokeCompanyVerification,
} from "../../services/company.service.js";
import {
  cancelOwnershipRecovery,
  decideOwnershipRecovery,
  initiateOwnershipRecovery,
} from "../../services/ownership-recovery.service.js";
import { assignAppealReviewer } from "../../services/appeals.service.js";
import { publishResult, retractResult } from "../../services/results.service.js";

export const adminRouter = Router();

adminRouter.use(requireAuth);

const reviewSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    decisionReason: z.string().trim().min(3).max(500).optional(),
    internalNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

const reasonSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

const companyStatusSchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED"]),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

const grantRoleSchema = z
  .object({
    userId: z.string().min(1),
    role: z.enum(["SUPER_ADMIN", "PLATFORM_ADMIN"]),
  })
  .strict();

adminRouter.get(
  "/companies/:companyId",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const company = await prisma.company.findUnique({ where: { id: String(req.params.companyId) } });
    if (!company) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
    }
    res.status(200).json({ company: serializeCompanyDetail(company) });
  })
);

adminRouter.get(
  "/companies/:companyId/memberships",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const memberships = await prisma.companyMembership.findMany({
      where: { companyId: String(req.params.companyId) },
      include: { user: { select: { id: true, name: true } } },
    });
    res.status(200).json({ memberships: memberships.map(serializeCompanyMember) });
  })
);

adminRouter.get(
  "/verifications",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const verifications = await prisma.companyVerification.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.status(200).json({ verifications: verifications.map(serializeVerificationForAdmin) });
  })
);

adminRouter.post(
  "/verifications/:verificationId/review",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(reviewSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await reviewCompanyVerification({
      verificationId: String(req.params.verificationId),
      reviewerUserId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ verification: serializeVerificationForAdmin(updated) });
  })
);

adminRouter.post(
  "/companies/:companyId/verifications/revoke",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await revokeCompanyVerification({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ verification: serializeVerificationForAdmin(updated) });
  })
);

adminRouter.post(
  "/companies/:companyId/verifications/allow-resubmit",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const grant = await allowVerificationResubmission({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(201).json({ grant: { id: grant.id, companyId: grant.companyId, createdAt: grant.createdAt } });
  })
);

adminRouter.patch(
  "/companies/:companyId/status",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(companyStatusSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await changeCompanyStatus({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ company: serializeCompanyDetail(updated) });
  })
);

adminRouter.post(
  "/roles",
  requirePlatformRole("SUPER_ADMIN"),
  validateBody(grantRoleSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const assignment = await grantPlatformRole({
      targetUserId: req.body.userId,
      role: req.body.role,
      actorUserId: ctx.userId,
    });
    res.status(201).json({ assignment });
  })
);

adminRouter.post(
  "/roles/:assignmentId/revoke",
  requirePlatformRole("SUPER_ADMIN"),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const assignment = await revokePlatformRole({
      assignmentId: String(req.params.assignmentId),
      actorUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ assignment });
  })
);

const initiateRecoverySchema = z
  .object({
    targetUserId: z.string().min(1),
    reasonCode: z.enum([
      "SOLE_OWNER_UNAVAILABLE",
      "DISPUTE_RESOLUTION",
      "ACCOUNT_COMPROMISE",
      "LEGAL_ORDER",
    ]),
    verificationMethod: z.enum([
      "GOVERNMENT_ID_AND_REGISTRY",
      "NOTARIZED_AFFIDAVIT",
      "COURT_ORDER",
      "DOMAIN_DNS_AND_CORPORATE_EMAIL",
    ]),
    evidenceSummary: z.string().trim().min(10).max(2000),
    externalCaseReference: z.string().trim().min(3).max(120),
  })
  .strict();

adminRouter.post(
  "/companies/:companyId/ownership-recovery",
  requirePlatformRole("PLATFORM_ADMIN"),
  validateBody(initiateRecoverySchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const recovery = await initiateOwnershipRecovery({
      companyId: String(req.params.companyId),
      initiatorUserId: ctx.userId,
      ...req.body,
    });
    res.status(201).json({ recovery });
  })
);

adminRouter.get(
  "/ownership-recoveries",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (_req, res) => {
    const recoveries = await prisma.companyOwnershipRecovery.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.status(200).json({ recoveries });
  })
);

adminRouter.get(
  "/ownership-recoveries/:id",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const recovery = await prisma.companyOwnershipRecovery.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!recovery) {
      throw new AppError(404, "RECOVERY_NOT_FOUND", "Ownership recovery request not found");
    }
    res.status(200).json({ recovery });
  })
);

adminRouter.post(
  "/ownership-recoveries/:id/approve",
  requirePlatformRole("SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await decideOwnershipRecovery({
      recoveryId: String(req.params.id),
      approverUserId: ctx.userId,
      decision: "APPROVED",
    });
    res.status(200).json(result);
  })
);

adminRouter.post(
  "/ownership-recoveries/:id/reject",
  requirePlatformRole("SUPER_ADMIN"),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await decideOwnershipRecovery({
      recoveryId: String(req.params.id),
      approverUserId: ctx.userId,
      decision: "REJECTED",
      decisionReason: req.body.reason,
    });
    res.status(200).json(result);
  })
);

adminRouter.post(
  "/ownership-recoveries/:id/cancel",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const recovery = await cancelOwnershipRecovery(String(req.params.id), ctx.userId);
    res.status(200).json({ recovery });
  })
);

adminRouter.post(
  "/results/:resultId/publish",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await publishResult(String(req.params.resultId), ctx.userId);
    res.status(200).json({ result });
  })
);

adminRouter.post(
  "/results/:resultId/retract",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(reasonSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const result = await retractResult({
      resultId: String(req.params.resultId),
      adminUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ result });
  })
);

adminRouter.post(
  "/appeals/:appealId/assign-reviewer",
  requirePlatformRole("PLATFORM_ADMIN", "SUPER_ADMIN"),
  validateBody(z.object({ reviewerId: z.string().min(1) }).strict()),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const appeal = await assignAppealReviewer({
      appealId: String(req.params.appealId),
      reviewerId: req.body.reviewerId,
      adminUserId: ctx.userId,
    });
    res.status(200).json({ appeal });
  })
);
