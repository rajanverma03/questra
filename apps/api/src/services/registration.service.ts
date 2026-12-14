import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { createInAppNotification } from "./notification.service.js";

export async function registerForCompetition(competitionId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${competitionId} FOR UPDATE`;

    const competition = await tx.competition.findUnique({
      where: { id: competitionId },
      include: { company: { select: { status: true, deletedAt: true } } },
    });
    if (!competition || competition.company.deletedAt || competition.company.status !== "ACTIVE") {
      throw new AppError(404, "COMPETITION_NOT_FOUND", "Competition not found");
    }

    if (competition.status !== "REGISTRATION_OPEN") {
      throw new AppError(409, "REGISTRATION_CLOSED", "Competition is not currently accepting registrations");
    }

    if (competition.format !== "SOLO") {
      throw new AppError(409, "SOLO_ONLY", "Only SOLO competitions are supported in this stage");
    }

    const now = new Date();
    if (
      (competition.registrationStartAt && now < competition.registrationStartAt) ||
      (competition.registrationEndAt && now > competition.registrationEndAt)
    ) {
      throw new AppError(409, "OUTSIDE_REGISTRATION_WINDOW", "Outside competition registration window");
    }

    const existing = await tx.competitionRegistration.findUnique({
      where: { competitionId_userId: { competitionId, userId } },
    });
    if (existing) {
      throw new AppError(409, "ALREADY_REGISTERED", "User is already registered for this competition");
    }

    const registration = await tx.competitionRegistration.create({
      data: {
        competitionId,
        userId,
        status: "REGISTERED",
      },
      include: { competition: { select: { id: true, title: true, slug: true, status: true } } },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: userId,
        action: "COMPETITION_REGISTERED",
        resourceType: "CompetitionRegistration",
        resourceId: registration.id,
        companyId: competition.companyId,
        after: { competitionId, status: "REGISTERED" },
      },
      tx
    );

    await createInAppNotification(
      {
        userId,
        type: "COMPETITION_REGISTERED",
        title: "Registration confirmed",
        body: `You are registered for "${competition.title}".`,
        entityType: "CompetitionRegistration",
        entityId: registration.id,
        dedupeKey: `reg_confirm:${registration.id}`,
      },
      tx
    );

    return registration;
  });
}

export async function cancelRegistration(params: {
  registrationId: string;
  userId: string;
  reason?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.competitionRegistration.findUnique({
      where: { id: params.registrationId },
      include: { competition: true },
    });
    if (!existing || existing.userId !== params.userId) {
      throw new AppError(404, "REGISTRATION_NOT_FOUND", "Registration not found");
    }

    await tx.$queryRaw`SELECT id FROM competitions WHERE id = ${existing.competitionId} FOR UPDATE`;

    if (existing.status !== "REGISTERED") {
      throw new AppError(409, "ALREADY_CANCELLED", "Registration is already cancelled");
    }

    if (
      existing.competition.status === "COMPLETED" ||
      existing.competition.status === "ARCHIVED" ||
      existing.competition.status === "CANCELLED"
    ) {
      throw new AppError(409, "CANCELLATION_NOT_ALLOWED", "Cannot cancel registration in current competition state");
    }

    const updated = await tx.competitionRegistration.update({
      where: { id: existing.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: params.reason ?? null,
      },
      include: { competition: { select: { id: true, title: true, slug: true, status: true } } },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "COMPETITION_REGISTRATION_CANCELLED",
        resourceType: "CompetitionRegistration",
        resourceId: existing.id,
        companyId: existing.competition.companyId,
        before: { status: "REGISTERED" },
        after: { status: "CANCELLED" },
      },
      tx
    );

    await createInAppNotification(
      {
        userId: params.userId,
        type: "COMPETITION_REGISTRATION_CANCELLED",
        title: "Registration cancelled",
        body: `Your registration for "${existing.competition.title}" has been cancelled.`,
        entityType: "CompetitionRegistration",
        entityId: existing.id,
        dedupeKey: `reg_cancel:${existing.id}`,
      },
      tx
    );

    return updated;
  });
}
