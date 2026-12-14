import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth, requireVerifiedEmail } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeTeam,
  serializeTeamInvitation,
  serializeTeamMember,
  serializeTeamRegistration,
} from "../../serializers/team.serializers.js";
import {
  acceptTeamInvitation,
  createTeam,
  inviteTeamMember,
  leaveTeam,
  registerTeamForCompetition,
  withdrawTeamRegistration,
} from "../../services/team.service.js";

export const teamsRouter = Router();
teamsRouter.use(requireAuth);

const createTeamSchema = z.object({ name: z.string().trim().min(2).max(100) }).strict();
const inviteSchema = z.object({ email: z.string().trim().email().max(254) }).strict();
const registerTeamSchema = z.object({ competitionId: z.string().min(1) }).strict();
const withdrawSchema = z.object({ reason: z.string().trim().min(3).max(500).optional() }).strict();

teamsRouter.post(
  "/",
  requireVerifiedEmail,
  validateBody(createTeamSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const team = await createTeam(ctx.userId, req.body.name);
    res.status(201).json({ team: serializeTeam(team) });
  })
);

teamsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const teams = await prisma.team.findMany({
      where: {
        memberships: { some: { userId: ctx.userId, status: "ACTIVE" } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ teams: teams.map(serializeTeam) });
  })
);

teamsRouter.get(
  "/:teamId",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const teamId = String(req.params.teamId);
    const membership = await prisma.teamMembership.findUnique({
      where: { teamId_userId: { teamId, userId: ctx.userId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active team membership required");
    }
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    const members = await prisma.teamMembership.findMany({
      where: { teamId, status: "ACTIVE" },
      include: { user: { select: { id: true, name: true } } },
    });
    res.status(200).json({ team: serializeTeam(team), members: members.map(serializeTeamMember) });
  })
);

teamsRouter.post(
  "/:teamId/invite",
  requireVerifiedEmail,
  validateBody(inviteSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const inv = await inviteTeamMember({
      teamId: String(req.params.teamId),
      actorUserId: ctx.userId,
      actorEmail: ctx.email,
      invitedEmail: req.body.email,
    });
    res.status(201).json({ invitation: serializeTeamInvitation(inv) });
  })
);

teamsRouter.post(
  "/invitations/:invitationId/accept",
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const membership = await acceptTeamInvitation({
      invitationId: String(req.params.invitationId),
      userId: ctx.userId,
      userEmail: ctx.email,
    });
    res.status(200).json({ membership: serializeTeamMember(membership) });
  })
);

teamsRouter.post(
  "/:teamId/leave",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    await leaveTeam(String(req.params.teamId), ctx.userId);
    res.status(200).json({ left: true });
  })
);

teamsRouter.post(
  "/:teamId/registrations",
  requireVerifiedEmail,
  validateBody(registerTeamSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const reg = await registerTeamForCompetition({
      competitionId: req.body.competitionId,
      teamId: String(req.params.teamId),
      actorUserId: ctx.userId,
    });
    res.status(201).json({ registration: serializeTeamRegistration(reg) });
  })
);

teamsRouter.post(
  "/:teamId/registrations/:competitionId/withdraw",
  validateBody(withdrawSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const reg = await withdrawTeamRegistration({
      competitionId: String(req.params.competitionId),
      teamId: String(req.params.teamId),
      actorUserId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ registration: serializeTeamRegistration(reg) });
  })
);
