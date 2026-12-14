import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  type AuthContext,
  requireAuth,
  requireFreshSession,
  requireVerifiedEmail,
} from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { rateLimit } from "../../middlewares/rate-limit.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeCompanyMember,
  serializeInvitationForInvitee,
  serializeUser,
} from "../../serializers/stage3a.serializers.js";
import { serializeRegistrationForParticipant } from "../../serializers/registration.serializers.js";
import { anonymizeUserAccount } from "../../services/anonymize.service.js";
import { writeAuditLog } from "../../services/audit.service.js";
import { acceptInvitation, declineInvitation } from "../../services/invitation.service.js";
import {
  getUnreadNotificationCount,
  listUserNotifications,
  markNotificationRead,
} from "../../services/notification.service.js";
import { ensureUserProfile, updateUserProfile } from "../../services/profile.service.js";
import { cancelRegistration } from "../../services/registration.service.js";

export const usersRouter = Router();

const updateProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(100).optional(),
    bio: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

const anonymizeSchema = z
  .object({
    confirmEmail: z.string().email(),
  })
  .strict();

usersRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
    const profile = await ensureUserProfile(ctx.userId, user.name);
    const companyMemberships = await prisma.companyMembership.findMany({
      where: { userId: ctx.userId, status: "ACTIVE" },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            slug: true,
            verificationStatus: true,
            status: true,
          },
        },
      },
    });
    res.status(200).json({ user: serializeUser(user, profile), companyMemberships });
  })
);

usersRouter.patch(
  "/profile",
  requireAuth,
  requireVerifiedEmail,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await updateUserProfile(ctx.userId, req.body, ctx.name);
    await writeAuditLog({
      actorType: "USER",
      actorId: ctx.userId,
      action: "USER_PROFILE_UPDATED",
      resourceType: "UserProfile",
      resourceId: updated.id,
      after: { changedFields: Object.keys(req.body) },
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ctx.userId } });
    res.status(200).json({ user: serializeUser(user, updated) });
  })
);

usersRouter.post(
  "/anonymize",
  requireAuth,
  requireFreshSession(15),
  rateLimit("anonymize", 5, 15 * 60 * 1000),
  validateBody(anonymizeSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    if (req.body.confirmEmail.trim().toLowerCase() !== ctx.email.trim().toLowerCase()) {
      throw new AppError(400, "EMAIL_CONFIRMATION_MISMATCH", "Confirmation email does not match");
    }
    await anonymizeUserAccount(ctx.userId, ctx.userId);
    res.status(204).send();
  })
);

usersRouter.get(
  "/invitations",
  requireAuth,
  requireVerifiedEmail,
  asyncHandler(async (_req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const invitations = await prisma.companyInvitation.findMany({
      where: {
        invitedEmail: ctx.email.trim().toLowerCase(),
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      include: { company: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ invitations: invitations.map(serializeInvitationForInvitee) });
  })
);

usersRouter.post(
  "/invitations/:id/accept",
  requireAuth,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const membership = await acceptInvitation({
      invitationId: String(req.params.id),
      userId: ctx.userId,
      userEmail: ctx.email,
    });
    res.status(200).json({ membership: serializeCompanyMember(membership) });
  })
);

usersRouter.post(
  "/invitations/:id/decline",
  requireAuth,
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    await declineInvitation({
      invitationId: String(req.params.id),
      userId: ctx.userId,
      userEmail: ctx.email,
    });
    res.status(200).json({ status: "DECLINED" });
  })
);

usersRouter.get(
  "/notifications",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const unreadOnly = req.query.unreadOnly === "true";
    const notifications = await listUserNotifications(ctx.userId, unreadOnly);
    res.status(200).json({ notifications });
  })
);

usersRouter.get(
  "/notifications/unread-count",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const unreadCount = await getUnreadNotificationCount(ctx.userId);
    res.status(200).json({ unreadCount });
  })
);

usersRouter.post(
  "/notifications/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const count = await markNotificationRead(String(req.params.id), ctx.userId);
    if (count === 0) {
      throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    res.status(200).json({ read: true });
  })
);

usersRouter.get(
  "/registrations",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const registrations = await prisma.competitionRegistration.findMany({
      where: { userId: ctx.userId },
      include: { competition: { select: { id: true, title: true, slug: true, status: true } } },
      orderBy: { registeredAt: "desc" },
    });
    res.status(200).json({ registrations: registrations.map(serializeRegistrationForParticipant) });
  })
);

usersRouter.get(
  "/registrations/:registrationId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const registration = await prisma.competitionRegistration.findUnique({
      where: { id: String(req.params.registrationId) },
      include: { competition: { select: { id: true, title: true, slug: true, status: true } } },
    });
    if (!registration || registration.userId !== ctx.userId) {
      throw new AppError(404, "REGISTRATION_NOT_FOUND", "Registration not found");
    }
    res.status(200).json({ registration: serializeRegistrationForParticipant(registration) });
  })
);

const cancelRegSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

usersRouter.post(
  "/registrations/:registrationId/cancel",
  requireAuth,
  validateBody(cancelRegSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await cancelRegistration({
      registrationId: String(req.params.registrationId),
      userId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ registration: serializeRegistrationForParticipant(updated) });
  })
);
