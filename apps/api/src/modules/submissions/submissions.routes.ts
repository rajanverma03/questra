import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { type AuthContext, requireAuth, requireVerifiedEmail } from "../../middlewares/auth.js";
import { asyncHandler } from "../../middlewares/async-handler.js";
import { validateBody } from "../../middlewares/validate.js";
import {
  serializeSubmission,
  serializeSubmissionAttachment,
  serializeSubmissionVersion,
} from "../../serializers/submission.serializers.js";
import {
  createSubmission,
  createSubmissionVersion,
  withdrawSubmission,
} from "../../services/submission.service.js";

export const submissionsRouter = Router();
submissionsRouter.use(requireAuth);

const httpUrlSchema = z
  .string()
  .url()
  .refine((u) => u.startsWith("https://") || u.startsWith("http://"), "Must be http(s) URL");

const createSubmissionSchema = z
  .object({
    competitionId: z.string().min(1),
    description: z.string().trim().min(10).max(5000),
    repositoryUrl: httpUrlSchema.nullable().optional(),
    demoUrl: httpUrlSchema.nullable().optional(),
    videoUrl: httpUrlSchema.nullable().optional(),
    documentUrl: httpUrlSchema.nullable().optional(),
    aiAssistanceDisclosure: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

const createVersionSchema = createSubmissionSchema.omit({ competitionId: true });
const withdrawSchema = z.object({ reason: z.string().trim().min(3).max(500).optional() }).strict();

async function assertUserOwnsSubmission(submissionId: string, userId: string) {
  const submission = await prisma.competitionSubmission.findUnique({
    where: { id: submissionId },
    include: {
      soloRegistration: true,
      teamRegistration: {
        include: {
          team: {
            include: { memberships: { where: { userId, status: "ACTIVE" } } },
          },
        },
      },
      versions: { orderBy: { versionNumber: "desc" } },
    },
  });
  if (!submission) {
    throw new AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found");
  }
  const isSoloOwner = submission.ownerType === "SOLO" && submission.soloRegistration?.userId === userId;
  const isTeamMember =
    submission.ownerType === "TEAM" && (submission.teamRegistration?.team.memberships.length ?? 0) > 0;
  if (!isSoloOwner && !isTeamMember) {
    throw new AppError(403, "FORBIDDEN", "Not authorized to access this submission");
  }
  return submission;
}

submissionsRouter.post(
  "/",
  requireVerifiedEmail,
  validateBody(createSubmissionSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const { submission, version } = await createSubmission({ userId: ctx.userId, ...req.body });
    res.status(201).json({
      submission: serializeSubmission(submission),
      version: serializeSubmissionVersion(version),
    });
  })
);

submissionsRouter.get(
  "/:submissionId",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const submission = await assertUserOwnsSubmission(String(req.params.submissionId), ctx.userId);
    res.status(200).json({ submission: serializeSubmission(submission) });
  })
);

submissionsRouter.get(
  "/:submissionId/versions",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const submission = await assertUserOwnsSubmission(String(req.params.submissionId), ctx.userId);
    res.status(200).json({ versions: submission.versions.map(serializeSubmissionVersion) });
  })
);

submissionsRouter.post(
  "/:submissionId/versions",
  requireVerifiedEmail,
  validateBody(createVersionSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const version = await createSubmissionVersion({
      submissionId: String(req.params.submissionId),
      userId: ctx.userId,
      ...req.body,
    });
    res.status(201).json({ version: serializeSubmissionVersion(version) });
  })
);

submissionsRouter.post(
  "/:submissionId/withdraw",
  validateBody(withdrawSchema),
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const updated = await withdrawSubmission({
      submissionId: String(req.params.submissionId),
      userId: ctx.userId,
      reason: req.body.reason,
    });
    res.status(200).json({ submission: serializeSubmission(updated) });
  })
);

submissionsRouter.get(
  "/:submissionId/versions/:versionId/attachments",
  asyncHandler(async (req, res) => {
    const ctx = res.locals.auth as AuthContext;
    const submission = await assertUserOwnsSubmission(String(req.params.submissionId), ctx.userId);
    const attachments = await prisma.submissionAttachment.findMany({
      where: {
        submissionVersionId: String(req.params.versionId),
        submissionVersion: { submissionId: submission.id },
      },
      orderBy: { createdAt: "asc" },
    });
    res.status(200).json({ attachments: attachments.map(serializeSubmissionAttachment) });
  })
);
