import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { ensureUserProfile } from "./profile.service.js";

const SUPER_ADMIN_LOCK_KEY = 900001;

/**
 * Repeatable, idempotent account anonymization transaction.
 * Lock order: 900001 -> user_profiles -> companies (asc).
 */
export async function anonymizeUserAccount(targetUserId: string, actorUserId: string) {
  await ensureUserProfile(targetUserId, "QUESTRA User");

  return prisma.$transaction(async (tx) => {
    // 1. Platform-role advisory lock unconditionally
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;

    // 2. Lock user_profiles row
    await tx.$queryRaw`SELECT id FROM user_profiles WHERE user_id = ${targetUserId} FOR UPDATE`;

    const user = await tx.user.findUnique({ where: { id: targetUserId } });
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    // Check last active Super Admin before revoking
    const activeSuperAdmins = await tx.userRoleAssignment.findMany({
      where: { role: "SUPER_ADMIN", revokedAt: null },
      select: { userId: true },
    });
    const isTargetSuperAdmin = activeSuperAdmins.some((r) => r.userId === targetUserId);
    if (isTargetSuperAdmin && activeSuperAdmins.length <= 1) {
      throw new AppError(409, "LAST_SUPER_ADMIN", "Cannot anonymize the last active Super Admin");
    }

    await tx.userRoleAssignment.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokedById: actorUserId,
        revocationReason: "ACCOUNT_ANONYMIZED",
      },
    });

    // 3. Lock affected companies in ascending companyId order
    const memberships = await tx.companyMembership.findMany({
      where: { userId: targetUserId, status: { not: "REVOKED" } },
      orderBy: { companyId: "asc" },
    });

    for (const m of memberships) {
      await tx.$queryRaw`SELECT id FROM companies WHERE id = ${m.companyId} FOR UPDATE`;

      if (m.role === "COMPANY_OWNER" && m.status === "ACTIVE") {
        const otherOwners = await tx.companyMembership.count({
          where: {
            companyId: m.companyId,
            role: "COMPANY_OWNER",
            status: "ACTIVE",
            userId: { not: targetUserId },
          },
        });
        if (otherOwners === 0) {
          throw new AppError(409, "SOLE_COMPANY_OWNER", "Cannot anonymize sole active Company Owner");
        }
      }

      await tx.companyMembership.update({
        where: { id: m.id },
        data: {
          status: "REVOKED",
          statusChangedById: actorUserId,
          statusChangedAt: new Date(),
          statusReason: "ACCOUNT_ANONYMIZED",
        },
      });
    }

    // Revoke pending invitations addressed to user's email & tombstone retained copies
    const normalizedEmail = user.email.trim().toLowerCase();
    const tombstoneEmail = `deleted-${targetUserId}@anonymized.invalid`;

    await tx.companyInvitation.updateMany({
      where: { invitedEmail: normalizedEmail, status: "PENDING" },
      data: {
        status: "REVOKED",
        revokedById: actorUserId,
        revokedAt: new Date(),
        invitedEmail: tombstoneEmail,
      },
    });

    await tx.companyInvitation.updateMany({
      where: {
        OR: [{ invitedEmail: normalizedEmail }, { acceptedByUserId: targetUserId }],
      },
      data: {
        invitedEmail: tombstoneEmail,
      },
    });

    // Cancel any open ownership recovery requests targeting this user
    await tx.companyOwnershipRecovery.updateMany({
      where: {
        targetUserId,
        status: { in: ["PENDING_APPROVAL", "APPROVED"] },
      },
      data: {
        status: "CANCELLED",
        approvedById: null,
        decidedAt: null,
      },
    });

    // Delete user's notifications
    await tx.notification.deleteMany({ where: { userId: targetUserId } });

    // Delete sessions, accounts, and verification records immediately
    await tx.session.deleteMany({ where: { userId: targetUserId } });
    await tx.account.deleteMany({ where: { userId: targetUserId } });
    await tx.verification.deleteMany({ where: { identifier: user.email } });

    await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: "Anonymized User",
        email: tombstoneEmail,
        image: null,
        emailVerified: false,
      },
    });

    const profile = await tx.userProfile.findUnique({ where: { userId: targetUserId } });
    if (profile) {
      if (profile.avatarFileId) {
        await tx.storedFile.update({
          where: { id: profile.avatarFileId },
          data: { status: "PENDING_DELETION" },
        });
      }

      await tx.userProfile.update({
        where: { userId: targetUserId },
        data: {
          displayName: "Anonymized User",
          bio: null,
          avatarFileId: null,
          anonymizedAt: profile.anonymizedAt ?? new Date(),
        },
      });
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: actorUserId,
        action: "USER_ACCOUNT_ANONYMIZED",
        resourceType: "User",
        resourceId: targetUserId,
        after: { anonymized: true },
      },
      tx
    );
  });
}

export async function cleanupExpiredSessions(now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  return prisma.session.deleteMany({
    where: {
      expiresAt: {
        lt: cutoff,
      },
    },
  });
}
