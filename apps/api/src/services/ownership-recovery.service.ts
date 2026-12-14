import type {
  OwnershipRecoveryReasonCode,
  OwnershipRecoveryVerificationMethod,
} from "@prisma/client";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { checkCompanyCoi } from "./company.service.js";
import { createInAppNotification } from "./notification.service.js";

const SUPER_ADMIN_LOCK_KEY = 900001;

async function assertTargetEligibleForRecovery(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  targetUserId: string
) {
  const target = await tx.user.findUnique({
    where: { id: targetUserId },
    include: { profile: true },
  });
  if (!target || !target.emailVerified || target.profile?.suspendedAt || target.profile?.anonymizedAt) {
    throw new AppError(409, "TARGET_INELIGIBLE", "Target user is not eligible for ownership recovery");
  }
  const activePlatformRole = await tx.userRoleAssignment.findFirst({
    where: { userId: targetUserId, revokedAt: null },
    select: { id: true },
  });
  if (activePlatformRole) {
    throw new AppError(409, "TARGET_HAS_PLATFORM_ROLE", "Target user cannot hold an active platform role");
  }
  return target;
}

export async function initiateOwnershipRecovery(params: {
  companyId: string;
  targetUserId: string;
  initiatorUserId: string;
  reasonCode: OwnershipRecoveryReasonCode;
  verificationMethod: OwnershipRecoveryVerificationMethod;
  evidenceSummary: string;
  externalCaseReference: string;
}) {
  if (params.targetUserId === params.initiatorUserId) {
    throw new AppError(403, "SELF_ASSIGN_FORBIDDEN", "Initiator cannot target themselves");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
    }

    await checkCompanyCoi(tx, params.companyId, params.initiatorUserId);
    await assertTargetEligibleForRecovery(tx, params.targetUserId);

    // Expire stale open requests using DB time
    await tx.$executeRaw`
      UPDATE company_ownership_recoveries
      SET status = 'EXPIRED', updated_at = NOW()
      WHERE company_id = ${params.companyId}
        AND status = 'PENDING_APPROVAL'
        AND expires_at <= NOW()
    `;

    const open = await tx.companyOwnershipRecovery.findFirst({
      where: { companyId: params.companyId, status: { in: ["PENDING_APPROVAL", "APPROVED"] } },
      select: { id: true },
    });
    if (open) {
      throw new AppError(409, "OPEN_RECOVERY_EXISTS", "An open ownership recovery request already exists");
    }

    const recovery = await tx.companyOwnershipRecovery.create({
      data: {
        companyId: params.companyId,
        targetUserId: params.targetUserId,
        initiatedById: params.initiatorUserId,
        reasonCode: params.reasonCode,
        verificationMethod: params.verificationMethod,
        evidenceSummary: params.evidenceSummary,
        externalCaseReference: params.externalCaseReference,
        status: "PENDING_APPROVAL",
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });

    // Notify existing active Owners in-app (no evidence in body)
    const activeOwners = await tx.companyMembership.findMany({
      where: { companyId: params.companyId, role: "COMPANY_OWNER", status: "ACTIVE" },
      select: { userId: true },
    });
    for (const owner of activeOwners) {
      await createInAppNotification(
        {
          userId: owner.userId,
          type: "OWNERSHIP_RECOVERY_INITIATED",
          title: "Ownership recovery initiated",
          body: `An ownership recovery request was initiated for ${company.name}.`,
          entityType: "CompanyOwnershipRecovery",
          entityId: recovery.id,
          dedupeKey: `recovery_init:${recovery.id}:${owner.userId}`,
        },
        tx
      );
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.initiatorUserId,
        action: "OWNERSHIP_RECOVERY_INITIATED",
        resourceType: "CompanyOwnershipRecovery",
        resourceId: recovery.id,
        companyId: params.companyId,
        after: { targetUserId: params.targetUserId, reasonCode: params.reasonCode },
      },
      tx
    );

    return recovery;
  });
}

export async function decideOwnershipRecovery(params: {
  recoveryId: string;
  approverUserId: string;
  decision: "APPROVED" | "REJECTED";
  decisionReason?: string;
}) {
  const initial = await prisma.companyOwnershipRecovery.findUnique({
    where: { id: params.recoveryId },
    select: { companyId: true },
  });
  if (!initial) {
    throw new AppError(404, "RECOVERY_NOT_FOUND", "Ownership recovery request not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${initial.companyId} FOR UPDATE`;

    const recovery = await tx.companyOwnershipRecovery.findUnique({
      where: { id: params.recoveryId },
    });
    if (!recovery || recovery.companyId !== initial.companyId) {
      throw new AppError(404, "RECOVERY_NOT_FOUND", "Ownership recovery request not found");
    }
    if (recovery.status !== "PENDING_APPROVAL" || recovery.expiresAt.getTime() <= Date.now()) {
      throw new AppError(409, "RECOVERY_NOT_PENDING", "Ownership recovery request is not pending approval");
    }
    if (recovery.initiatedById === params.approverUserId || recovery.targetUserId === params.approverUserId) {
      throw new AppError(403, "SEPARATION_OF_DUTIES", "Approver must differ from initiator and target");
    }

    await checkCompanyCoi(tx, recovery.companyId, params.approverUserId);

    if (params.decision === "REJECTED" && !params.decisionReason) {
      throw new AppError(400, "REASON_REQUIRED", "Decision reason is required when rejecting");
    }

    const company = await tx.company.findUniqueOrThrow({ where: { id: recovery.companyId } });
    let invitationId: string | null = null;

    if (params.decision === "APPROVED") {
      const target = await assertTargetEligibleForRecovery(tx, recovery.targetUserId);
      const invitation = await tx.companyInvitation.create({
        data: {
          companyId: recovery.companyId,
          invitedEmail: target.email.trim().toLowerCase(),
          role: "COMPANY_OWNER",
          source: "OWNERSHIP_RECOVERY",
          recoveryRequestId: recovery.id,
          status: "PENDING",
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          invitedById: params.approverUserId,
        },
      });
      invitationId = invitation.id;
    }

    const updated = await tx.companyOwnershipRecovery.update({
      where: { id: recovery.id },
      data: {
        status: params.decision,
        approvedById: params.approverUserId,
        decidedAt: new Date(),
        decisionReason: params.decisionReason ?? null,
      },
    });

    const activeOwners = await tx.companyMembership.findMany({
      where: { companyId: recovery.companyId, role: "COMPANY_OWNER", status: "ACTIVE" },
      select: { userId: true },
    });
    for (const owner of activeOwners) {
      await createInAppNotification(
        {
          userId: owner.userId,
          type: "OWNERSHIP_RECOVERY_DECIDED",
          title: `Ownership recovery ${params.decision.toLowerCase()}`,
          body: `The ownership recovery request for ${company.name} was ${params.decision.toLowerCase()}.`,
          entityType: "CompanyOwnershipRecovery",
          entityId: recovery.id,
          dedupeKey: `recovery_decided:${recovery.id}:${owner.userId}`,
        },
        tx
      );
    }

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.approverUserId,
        action: `OWNERSHIP_RECOVERY_${params.decision}`,
        resourceType: "CompanyOwnershipRecovery",
        resourceId: recovery.id,
        companyId: recovery.companyId,
        after: { status: params.decision, invitationId },
      },
      tx
    );

    return { recovery: updated, invitationId };
  });
}

export async function cancelOwnershipRecovery(recoveryId: string, actorUserId: string) {
  const initial = await prisma.companyOwnershipRecovery.findUnique({
    where: { id: recoveryId },
    select: { companyId: true },
  });
  if (!initial) {
    throw new AppError(404, "RECOVERY_NOT_FOUND", "Ownership recovery request not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${initial.companyId} FOR UPDATE`;

    const recovery = await tx.companyOwnershipRecovery.findUnique({ where: { id: recoveryId } });
    if (!recovery || recovery.status !== "PENDING_APPROVAL") {
      throw new AppError(409, "RECOVERY_NOT_PENDING", "Only pending recovery requests can be cancelled");
    }

    const updated = await tx.companyOwnershipRecovery.update({
      where: { id: recovery.id },
      data: { status: "CANCELLED" },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: actorUserId,
        action: "OWNERSHIP_RECOVERY_CANCELLED",
        resourceType: "CompanyOwnershipRecovery",
        resourceId: recovery.id,
        companyId: recovery.companyId,
      },
      tx
    );

    return updated;
  });
}
