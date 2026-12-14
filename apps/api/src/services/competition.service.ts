import type {
  CompetitionCategory,
  CompetitionFormat,
  CompetitionStatus,
  SkillLevel,
} from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

const ALLOWED_TRANSITIONS: Record<CompetitionStatus, CompetitionStatus[]> = {
  DRAFT: ["PUBLISHED", "CANCELLED", "ARCHIVED"],
  PUBLISHED: ["REGISTRATION_OPEN", "CANCELLED", "ARCHIVED"],
  REGISTRATION_OPEN: ["REGISTRATION_CLOSED", "CANCELLED"],
  REGISTRATION_CLOSED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: ["ARCHIVED"],
  CANCELLED: ["ARCHIVED"],
  ARCHIVED: [],
};

const PUBLIC_DISCOVERY_STATUSES: CompetitionStatus[] = [
  "PUBLISHED",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "IN_PROGRESS",
  "COMPLETED",
];

function validateDates(dates: {
  registrationStartAt?: Date | null;
  registrationEndAt?: Date | null;
  competitionStartAt?: Date | null;
  submissionDeadlineAt?: Date | null;
  competitionEndAt?: Date | null;
}) {
  const { registrationStartAt, registrationEndAt, competitionStartAt, submissionDeadlineAt, competitionEndAt } = dates;
  if (registrationStartAt && registrationEndAt && registrationStartAt >= registrationEndAt) {
    throw new AppError(400, "INVALID_DATES", "registrationStartAt must be before registrationEndAt");
  }
  if (registrationEndAt && competitionStartAt && registrationEndAt > competitionStartAt) {
    throw new AppError(400, "INVALID_DATES", "registrationEndAt must be on or before competitionStartAt");
  }
  if (competitionStartAt && submissionDeadlineAt && competitionStartAt >= submissionDeadlineAt) {
    throw new AppError(400, "INVALID_DATES", "competitionStartAt must be before submissionDeadlineAt");
  }
  if (submissionDeadlineAt && competitionEndAt && submissionDeadlineAt > competitionEndAt) {
    throw new AppError(400, "INVALID_DATES", "submissionDeadlineAt must be on or before competitionEndAt");
  }
}

export async function createCompetition(params: {
  companyId: string;
  actorUserId: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  category: CompetitionCategory;
  skillLevel: SkillLevel;
  format: CompetitionFormat;
  minTeamSize?: number | null;
  maxTeamSize?: number | null;
  eligibilityCriteria?: string | null;
  registrationStartAt?: Date | null;
  registrationEndAt?: Date | null;
  competitionStartAt?: Date | null;
  competitionEndAt?: Date | null;
  submissionDeadlineAt?: Date | null;
}) {
  validateDates(params);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is suspended or deleted");
    }

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const competition = await tx.competition.create({
      data: {
        companyId: params.companyId,
        createdById: params.actorUserId,
        title: params.title.trim(),
        slug: params.slug.trim().toLowerCase(),
        summary: params.summary.trim(),
        description: params.description.trim(),
        category: params.category,
        skillLevel: params.skillLevel,
        format: params.format,
        minTeamSize: params.format === "TEAM" ? (params.minTeamSize ?? 1) : null,
        maxTeamSize: params.format === "TEAM" ? (params.maxTeamSize ?? 4) : null,
        eligibilityCriteria: params.eligibilityCriteria ?? null,
        registrationStartAt: params.registrationStartAt ?? null,
        registrationEndAt: params.registrationEndAt ?? null,
        competitionStartAt: params.competitionStartAt ?? null,
        competitionEndAt: params.competitionEndAt ?? null,
        submissionDeadlineAt: params.submissionDeadlineAt ?? null,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPETITION_CREATED",
        resourceType: "Competition",
        resourceId: competition.id,
        companyId: params.companyId,
        after: { status: competition.status, category: competition.category },
      },
      tx
    );

    return competition;
  });
}

export async function updateDraftCompetition(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
  title?: string;
  summary?: string;
  description?: string;
  category?: CompetitionCategory;
  skillLevel?: SkillLevel;
  eligibilityCriteria?: string | null;
  registrationStartAt?: Date | null;
  registrationEndAt?: Date | null;
  competitionStartAt?: Date | null;
  competitionEndAt?: Date | null;
  submissionDeadlineAt?: Date | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is suspended or deleted");
    }

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const existing = await tx.competition.findUnique({ where: { id: params.competitionId } });
    if (!existing || existing.companyId !== params.companyId) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }
    if (existing.status !== "DRAFT") {
      throw new AppError(409, "NOT_DRAFT", "Only DRAFT competitions can be edited");
    }

    const mergedDates = {
      registrationStartAt: params.registrationStartAt !== undefined ? params.registrationStartAt : existing.registrationStartAt,
      registrationEndAt: params.registrationEndAt !== undefined ? params.registrationEndAt : existing.registrationEndAt,
      competitionStartAt: params.competitionStartAt !== undefined ? params.competitionStartAt : existing.competitionStartAt,
      submissionDeadlineAt: params.submissionDeadlineAt !== undefined ? params.submissionDeadlineAt : existing.submissionDeadlineAt,
      competitionEndAt: params.competitionEndAt !== undefined ? params.competitionEndAt : existing.competitionEndAt,
    };
    validateDates(mergedDates);

    const updated = await tx.competition.update({
      where: { id: existing.id },
      data: {
        title: params.title !== undefined ? params.title.trim() : existing.title,
        summary: params.summary !== undefined ? params.summary.trim() : existing.summary,
        description: params.description !== undefined ? params.description.trim() : existing.description,
        category: params.category ?? existing.category,
        skillLevel: params.skillLevel ?? existing.skillLevel,
        eligibilityCriteria: params.eligibilityCriteria !== undefined ? params.eligibilityCriteria : existing.eligibilityCriteria,
        ...mergedDates,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPETITION_UPDATED",
        resourceType: "Competition",
        resourceId: existing.id,
        companyId: params.companyId,
      },
      tx
    );

    return updated;
  });
}

export async function transitionCompetitionStatus(params: {
  companyId: string;
  competitionId: string;
  actorUserId: string;
  targetStatus: CompetitionStatus;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is suspended or deleted");
    }

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const existing = await tx.competition.findUnique({ where: { id: params.competitionId } });
    if (!existing || existing.companyId !== params.companyId) {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status];
    if (!allowed.includes(params.targetStatus)) {
      throw new AppError(
        409,
        "INVALID_LIFECYCLE_TRANSITION",
        `Cannot transition competition from ${existing.status} to ${params.targetStatus}`
      );
    }

    if (params.targetStatus === "PUBLISHED") {
      if (
        !existing.registrationStartAt ||
        !existing.registrationEndAt ||
        !existing.competitionStartAt ||
        !existing.submissionDeadlineAt ||
        !existing.competitionEndAt
      ) {
        throw new AppError(409, "INCOMPLETE_COMPETITION", "All competition schedule dates are required before publishing");
      }
      validateDates(existing);
    }

    const now = new Date();
    const updated = await tx.competition.update({
      where: { id: existing.id },
      data: {
        status: params.targetStatus,
        publishedAt: params.targetStatus === "PUBLISHED" ? now : existing.publishedAt,
        archivedAt: params.targetStatus === "ARCHIVED" ? now : existing.archivedAt,
        cancelledAt: params.targetStatus === "CANCELLED" ? now : existing.cancelledAt,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: `COMPETITION_${params.targetStatus}`,
        resourceType: "Competition",
        resourceId: existing.id,
        companyId: params.companyId,
        before: { status: existing.status },
        after: { status: params.targetStatus },
      },
      tx
    );

    if (params.targetStatus === "PUBLISHED" || params.targetStatus === "CANCELLED") {
      await createInAppNotification(
        {
          userId: params.actorUserId,
          type: "COMPANY_VERIFICATION_DECIDED",
          title: `Competition ${params.targetStatus.toLowerCase()}`,
          body: `Competition "${existing.title}" is now ${params.targetStatus.toLowerCase()}.`,
          entityType: "Competition",
          entityId: existing.id,
          dedupeKey: `comp_${params.targetStatus}:${existing.id}`,
        },
        tx
      );
    }

    return updated;
  });
}

export async function listPublicCompetitions(params: {
  category?: CompetitionCategory;
  skillLevel?: SkillLevel;
  format?: CompetitionFormat;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const skip = (page - 1) * limit;

  const where = {
    status: { in: PUBLIC_DISCOVERY_STATUSES },
    company: { status: "ACTIVE" as const, deletedAt: null },
    ...(params.category ? { category: params.category } : {}),
    ...(params.skillLevel ? { skillLevel: params.skillLevel } : {}),
    ...(params.format ? { format: params.format } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.competition.findMany({
      where,
      include: { company: { select: { id: true, name: true, slug: true } } },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip,
      take: limit,
    }),
    prisma.competition.count({ where }),
  ]);

  return { items, total, page, limit };
}
