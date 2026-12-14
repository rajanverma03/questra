import { fromNodeHeaders } from "better-auth/node";
import { Router } from "express";
import { z } from "zod";
import { auth } from "../../lib/auth.js";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth, requireVerifiedEmail } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { rateLimit } from "../../middlewares/rate-limit.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCompanyDetail,
  serializeCompanyMember,
  serializeCompanyPublic,
  serializeIdentityHistory,
  serializeInvitationForOwner,
  serializeVerificationForCompany,
} from "../../serializers/stage3a.serializers.js";
import {
  changeCompanyMembershipStatus,
  createCompany,
  leaveCompany,
  submitVerification,
  updateCompany,
} from "../../services/company.service.js";
import { createInvitation, revokeInvitation } from "../../services/invitation.service.js";

export const companiesRouter = Router();

const createCompanySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(2)
      .max(64),
    website: z.string().url().nullable().optional(),
  })
  .strict();

const updateCompanySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(2)
      .max(64)
      .optional(),
    website: z.string().url().nullable().optional(),
  })
  .strict();

const inviteSchema = z
  .object({
    email: z.string().trim().email().max(254),
    role: z.enum(["COMPANY_OWNER", "COMPANY_MANAGER"]),
  })
  .strict();

const membershipPatchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("CHANGE_ROLE"), role: z.enum(["COMPANY_OWNER", "COMPANY_MANAGER"]), reason: z.string().trim().min(3).max(500).optional() }).strict(),
  z.object({ action: z.literal("SUSPEND"), reason: z.string().trim().min(3).max(500) }).strict(),
  z.object({ action: z.literal("UNSUSPEND"), reason: z.string().trim().min(3).max(500) }).strict(),
  z.object({ action: z.literal("REVOKE"), reason: z.string().trim().min(3).max(500) }).strict(),
]);

const submitVerificationSchema = z
  .object({
    legalName: z.string().trim().min(2).max(200),
    registrationNumber: z.string().trim().min(2).max(100),
    registrationCountry: z.string().trim().length(2),
    registeredAddress: z.string().trim().min(5).max(500),
    officialWebsite: z.string().url(),
  })
  .strict();

companiesRouter.post(
  "/",
  requireAuth,
  requireVerifiedEmail,
  rateLimit("company-create", 10, 60 * 60 * 1000),
  validateBody(createCompanySchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const company = await createCompany({ userId: ctx.userId, ...req.body });
    res.status(201).json({ company: serializeCompanyDetail(company) });
  })
);

companiesRouter.get(
  "/:companyId",
  asyncHandler(async (req, res) => {
    const companyId = String(req.params.companyId);
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company || company.deletedAt) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
    }

    const sessionData = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (sessionData?.user) {
      const membership = await prisma.companyMembership.findUnique({
        where: { companyId_userId: { companyId, userId: sessionData.user.id } },
      });
      if (membership && membership.status === "ACTIVE") {
        res.status(200).json({ company: serializeCompanyDetail(company) });
        return;
      }
    }

    if (company.verificationStatus === "VERIFIED" && company.status === "ACTIVE") {
      res.status(200).json({ company: serializeCompanyPublic(company) });
      return;
    }

    throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
  })
);

companiesRouter.patch(
  "/:companyId",
  requireAuth,
  validateBody(updateCompanySchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await updateCompany({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(200).json({ company: serializeCompanyDetail(updated) });
  })
);

companiesRouter.get(
  "/:companyId/identity-history",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const history = await prisma.companyIdentityHistory.findMany({
      where: { companyId },
      orderBy: { changedAt: "desc" },
    });
    res.status(200).json({ history: history.map(serializeIdentityHistory) });
  })
);

companiesRouter.get(
  "/:companyId/memberships",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const membership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }
    const memberships = await prisma.companyMembership.findMany({
      where: { companyId },
      include: { user: { select: { id: true, name: true } } },
    });
    res.status(200).json({ memberships: memberships.map(serializeCompanyMember) });
  })
);

companiesRouter.post(
  "/:companyId/memberships/invite",
  requireAuth,
  requireVerifiedEmail,
  rateLimit("invite-create", 20, 60 * 60 * 1000),
  validateBody(inviteSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const invitation = await createInvitation({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      actorEmail: ctx.email,
      invitedEmail: req.body.email,
      role: req.body.role,
    });
    res.status(201).json({ invitation: serializeInvitationForOwner(invitation) });
  })
);

companiesRouter.patch(
  "/:companyId/memberships/:userId",
  requireAuth,
  validateBody(membershipPatchSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const actorMembership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!actorMembership || actorMembership.status !== "ACTIVE" || actorMembership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may manage memberships");
    }

    const body = req.body as z.infer<typeof membershipPatchSchema>;
    const updated = await changeCompanyMembershipStatus({
      companyId,
      targetUserId: String(req.params.userId),
      actorUserId: ctx.userId,
      newRole: body.action === "CHANGE_ROLE" ? body.role : undefined,
      newStatus:
        body.action === "SUSPEND"
          ? "SUSPENDED"
          : body.action === "UNSUSPEND"
            ? "ACTIVE"
            : body.action === "REVOKE"
              ? "REVOKED"
              : undefined,
      reason: body.reason,
    });
    res.status(200).json({ membership: serializeCompanyMember(updated) });
  })
);

companiesRouter.post(
  "/:companyId/memberships/leave",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await leaveCompany(String(req.params.companyId), ctx.userId);
    res.status(200).json({ membership: serializeCompanyMember(updated) });
  })
);

companiesRouter.get(
  "/:companyId/invitations",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const companyId = String(req.params.companyId);
    const actorMembership = await prisma.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId: ctx.userId } },
    });
    if (!actorMembership || actorMembership.status !== "ACTIVE" || actorMembership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may view company invitations");
    }
    const invitations = await prisma.companyInvitation.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ invitations: invitations.map(serializeInvitationForOwner) });
  })
);

companiesRouter.post(
  "/:companyId/invitations/:invitationId/revoke",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await revokeInvitation({
      companyId: String(req.params.companyId),
      invitationId: String(req.params.invitationId),
      actorUserId: ctx.userId,
    });
    res.status(200).json({ invitation: serializeInvitationForOwner(updated) });
  })
);

companiesRouter.post(
  "/:companyId/verifications",
  requireAuth,
  requireVerifiedEmail,
  rateLimit("verification-submit", 5, 60 * 60 * 1000),
  validateBody(submitVerificationSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const verification = await submitVerification({
      companyId: String(req.params.companyId),
      actorUserId: ctx.userId,
      ...req.body,
    });
    res.status(201).json({ verification: serializeVerificationForCompany(verification) });
  })
);
