import type { PlatformRole } from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";

const SUPER_ADMIN_LOCK_KEY = 900001;

export async function grantPlatformRole(params: {
  targetUserId: string;
  role: PlatformRole;
  actorUserId: string;
}) {
  if (params.targetUserId === params.actorUserId) {
    throw new AppError(403, "SELF_GRANT_FORBIDDEN", "Cannot grant platform role to yourself");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;

    const target = await tx.user.findUnique({
      where: { id: params.targetUserId },
      include: { profile: true },
    });

    if (!target || !target.emailVerified || target.profile?.suspendedAt || target.profile?.anonymizedAt) {
      throw new AppError(409, "TARGET_INELIGIBLE", "Target user is not eligible for a platform role");
    }

    const existing = await tx.userRoleAssignment.findFirst({
      where: { userId: params.targetUserId, role: params.role, revokedAt: null },
    });
    if (existing) {
      throw new AppError(409, "ROLE_ALREADY_GRANTED", "User already holds this active platform role");
    }

    const assignment = await tx.userRoleAssignment.create({
      data: {
        userId: params.targetUserId,
        role: params.role,
        grantSource: "ADMIN",
        grantedById: params.actorUserId,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "PLATFORM_ROLE_GRANTED",
        resourceType: "UserRoleAssignment",
        resourceId: assignment.id,
        after: { targetUserId: params.targetUserId, role: params.role },
      },
      tx
    );

    return assignment;
  });
}

export async function revokePlatformRole(params: {
  assignmentId: string;
  actorUserId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;

    const assignment = await tx.userRoleAssignment.findUnique({
      where: { id: params.assignmentId },
    });
    if (!assignment || assignment.revokedAt) {
      throw new AppError(404, "ROLE_ASSIGNMENT_NOT_FOUND", "Active role assignment not found");
    }

    if (assignment.role === "SUPER_ADMIN") {
      const activeCount = await tx.userRoleAssignment.count({
        where: { role: "SUPER_ADMIN", revokedAt: null },
      });
      if (activeCount <= 1) {
        throw new AppError(409, "LAST_SUPER_ADMIN", "Cannot revoke the last active Super Admin");
      }
    }

    const updated = await tx.userRoleAssignment.update({
      where: { id: assignment.id },
      data: {
        revokedAt: new Date(),
        revokedById: params.actorUserId,
        revocationReason: params.reason,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "PLATFORM_ROLE_REVOKED",
        resourceType: "UserRoleAssignment",
        resourceId: assignment.id,
        before: { role: assignment.role },
        after: { revoked: true },
      },
      tx
    );

    return updated;
  });
}
