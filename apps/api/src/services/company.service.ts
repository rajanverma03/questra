import { randomUUID } from "node:crypto";
import {
  CompanyRole,
  CompanyStatus,
  MembershipStatus,
  Prisma,
} from "@prisma/client";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "./audit.service.js";
import { ensureUserProfile } from "./profile.service.js";

export async function assertCompanyActiveForWrite(companyId: string, userId: string) {
  const company = await prisma.company.findFirst({
    where: {
      id: companyId,
      status: "ACTIVE",
      deletedAt: null,
      memberships: { some: { userId, status: "ACTIVE" } },
    },
  });
  if (!company) {
    throw new AppError(403, "COMPANY_INACTIVE_OR_FORBIDDEN", "Company is suspended, deleted, or user lacks active membership");
  }
  return company;
}

export async function checkCompanyCoi(
  tx: Prisma.TransactionClient,
  companyId: string,
  actorUserId: string,
  submittedById?: string | null
) {
  const company = await tx.company.findUnique({
    where: { id: companyId },
    select: { createdById: true },
  });
  if (!company) {
    throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
  }
  if (company.createdById === actorUserId || (submittedById && submittedById === actorUserId)) {
    throw new AppError(403, "REVIEWER_CONFLICT", "Reviewer has a conflict of interest with this company");
  }

  const anyMembership = await tx.companyMembership.findFirst({
    where: { companyId, userId: actorUserId },
    select: { id: true },
  });
  if (anyMembership) {
    throw new AppError(403, "REVIEWER_CONFLICT", "Reviewer has a membership history with this company");
  }

  const actor = await tx.user.findUnique({
    where: { id: actorUserId },
    select: { email: true, emailVerified: true },
  });
  if (actor?.emailVerified) {
    const inv = await tx.companyInvitation.findFirst({
      where: {
        companyId,
        invitedEmail: actor.email.trim().toLowerCase(),
        status: { in: ["PENDING", "ACCEPTED"] },
      },
      select: { id: true },
    });
    if (inv) {
      throw new AppError(403, "REVIEWER_CONFLICT", "Reviewer has an invitation conflict with this company");
    }
  }
}

export async function createCompany(params: {
  userId: string;
  name: string;
  slug: string;
  website?: string | null;
}) {
  await ensureUserProfile(params.userId, "QUESTRA User");
  const normalizedSlug = params.slug.trim().toLowerCase();

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM user_profiles WHERE user_id = ${params.userId} FOR UPDATE`;

    const existingCount = await tx.company.count({
      where: { createdById: params.userId, deletedAt: null },
    });
    if (existingCount >= env.MAX_COMPANIES_PER_USER) {
      throw new AppError(409, "COMPANY_LIMIT_REACHED", `Maximum of ${env.MAX_COMPANIES_PER_USER} companies per user reached`);
    }

    const companyId = `cmp_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

    await tx.reservedCompanySlug.create({
      data: { slug: normalizedSlug, companyId },
    });

    const company = await tx.company.create({
      data: {
        id: companyId,
        name: params.name.trim(),
        slug: normalizedSlug,
        website: params.website ?? null,
        createdById: params.userId,
      },
    });

    await tx.companyMembership.create({
      data: {
        companyId: company.id,
        userId: params.userId,
        role: "COMPANY_OWNER",
        status: "ACTIVE",
      },
    });

    await tx.companyIdentityHistory.create({
      data: {
        companyId: company.id,
        name: company.name,
        slug: company.slug,
        website: company.website,
        verificationStatusAtChange: company.verificationStatus,
        changedById: params.userId,
        changeKind: "CREATED",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.userId,
        action: "COMPANY_CREATED",
        resourceType: "Company",
        resourceId: company.id,
        companyId: company.id,
        after: { name: company.name, slug: company.slug },
      },
      tx
    );

    return company;
  });
}

export async function updateCompany(params: {
  companyId: string;
  actorUserId: string;
  name?: string;
  slug?: string;
  website?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE_OR_NOT_FOUND", "Company is not active");
    }

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE") {
      throw new AppError(403, "FORBIDDEN", "Active company membership required");
    }

    const isIdentityChange =
      (params.name !== undefined && params.name.trim() !== company.name) ||
      (params.slug !== undefined && params.slug.trim().toLowerCase() !== company.slug) ||
      (params.website !== undefined && params.website !== company.website);

    if (isIdentityChange && membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only Company Owners may change company identity fields");
    }

    if (isIdentityChange && (company.verificationStatus === "PENDING" || company.verificationStatus === "UNDER_REVIEW")) {
      throw new AppError(409, "IDENTITY_LOCKED_DURING_REVIEW", "Cannot change company identity while verification is under review");
    }

    const newSlug = params.slug ? params.slug.trim().toLowerCase() : company.slug;
    if (newSlug !== company.slug) {
      await tx.reservedCompanySlug.create({
        data: { slug: newSlug, companyId: company.id },
      });
    }

    let approvedVerificationId: string | null = null;
    let nextVerificationStatus = company.verificationStatus;
    let nextVerifiedAt = company.verifiedAt;

    if (isIdentityChange && company.verificationStatus === "VERIFIED") {
      const approved = await tx.companyVerification.findFirst({
        where: { companyId: company.id, status: "APPROVED" },
        select: { id: true },
      });
      if (approved) {
        approvedVerificationId = approved.id;
        await tx.companyVerification.update({
          where: { id: approved.id },
          data: { status: "SUPERSEDED" },
        });
      }
      nextVerificationStatus = "UNVERIFIED";
      nextVerifiedAt = null;
    }

    const updated = await tx.company.update({
      where: { id: company.id },
      data: {
        name: params.name !== undefined ? params.name.trim() : company.name,
        slug: newSlug,
        website: params.website !== undefined ? params.website : company.website,
        verificationStatus: nextVerificationStatus,
        verifiedAt: nextVerifiedAt,
      },
    });

    if (isIdentityChange) {
      const history = await tx.companyIdentityHistory.create({
        data: {
          companyId: company.id,
          name: company.name,
          slug: company.slug,
          website: company.website,
          verificationStatusAtChange: company.verificationStatus,
          approvedVerificationId,
          changedById: params.actorUserId,
          changeKind: "IDENTITY_CHANGED",
        },
      });

      await writeAuditLog(
        {
          actorType: "USER",
          actorId: params.actorUserId,
          action: "COMPANY_IDENTITY_CHANGED",
          resourceType: "CompanyIdentityHistory",
          resourceId: history.id,
          companyId: company.id,
          before: { verificationStatus: company.verificationStatus },
          after: { verificationStatus: nextVerificationStatus },
        },
        tx
      );
    }

    return updated;
  });
}

export async function changeCompanyMembershipStatus(params: {
  companyId: string;
  targetUserId: string;
  actorUserId: string;
  newRole?: CompanyRole;
  newStatus?: MembershipStatus;
  reason?: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is suspended or deleted");
    }

    const existing = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.targetUserId } },
    });
    if (!existing) {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "Membership not found");
    }

    if (existing.status === "REVOKED" && params.newStatus && params.newStatus !== "REVOKED") {
      throw new AppError(409, "INVALID_MEMBERSHIP_TRANSITION", "REVOKED memberships can only be reactivated via invitation acceptance");
    }

    if (existing.status === "SUSPENDED" && params.newStatus === "ACTIVE" && !params.reason) {
      throw new AppError(400, "REASON_REQUIRED", "Reactivating a suspended member requires an explicit reason");
    }

    const updated = await tx.companyMembership.update({
      where: { id: existing.id },
      data: {
        role: params.newRole ?? existing.role,
        status: params.newStatus ?? existing.status,
        statusChangedById: params.actorUserId,
        statusChangedAt: new Date(),
        statusReason: params.reason ?? existing.statusReason,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_MEMBERSHIP_UPDATED",
        resourceType: "CompanyMembership",
        resourceId: existing.id,
        companyId: params.companyId,
        before: { role: existing.role, status: existing.status },
        after: { role: updated.role, status: updated.status },
      },
      tx
    );

    return updated;
  });
}

export async function leaveCompany(companyId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId} FOR UPDATE`;

    const existing = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId, userId } },
    });
    if (!existing || existing.status === "REVOKED") {
      throw new AppError(404, "MEMBERSHIP_NOT_FOUND", "Active membership not found");
    }

    const updated = await tx.companyMembership.update({
      where: { id: existing.id },
      data: {
        status: "REVOKED",
        statusChangedById: userId,
        statusChangedAt: new Date(),
        statusReason: "MEMBER_LEFT",
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: userId,
        action: "COMPANY_MEMBERSHIP_LEFT",
        resourceType: "CompanyMembership",
        resourceId: existing.id,
        companyId,
        before: { status: existing.status },
        after: { status: "REVOKED" },
      },
      tx
    );

    return updated;
  });
}

export async function submitVerification(params: {
  companyId: string;
  actorUserId: string;
  legalName: string;
  registrationNumber: string;
  registrationCountry: string;
  registeredAddress: string;
  officialWebsite: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt || company.status !== "ACTIVE") {
      throw new AppError(403, "COMPANY_INACTIVE", "Company is not active");
    }

    const membership = await tx.companyMembership.findUnique({
      where: { companyId_userId: { companyId: params.companyId, userId: params.actorUserId } },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.role !== "COMPANY_OWNER") {
      throw new AppError(403, "OWNER_REQUIRED", "Only active Company Owners may submit verification");
    }

    if (company.verificationStatus !== "UNVERIFIED" && company.verificationStatus !== "REJECTED" && company.verificationStatus !== "REVOKED") {
      throw new AppError(409, "INVALID_VERIFICATION_STATE", `Cannot submit verification from status ${company.verificationStatus}`);
    }

    let grantId: string | null = null;
    if (company.verificationStatus === "REVOKED") {
      const grant = await tx.verificationResubmissionGrant.findFirst({
        where: { companyId: company.id, consumedAt: null },
      });
      if (!grant) {
        throw new AppError(403, "RESUBMISSION_GRANT_REQUIRED", "Revoked company requires an unused resubmission grant");
      }
      grantId = grant.id;
    }

    const verification = await tx.companyVerification.create({
      data: {
        companyId: company.id,
        status: "PENDING",
        legalName: params.legalName,
        registrationNumber: params.registrationNumber,
        registrationCountry: params.registrationCountry.toUpperCase(),
        registeredAddress: params.registeredAddress,
        officialWebsite: params.officialWebsite,
        submittedCompanyName: company.name,
        submittedSlug: company.slug,
        submittedWebsite: company.website,
        submittedById: params.actorUserId,
      },
    });

    if (grantId) {
      await tx.verificationResubmissionGrant.updateMany({
        where: { id: grantId, consumedAt: null },
        data: {
          consumedAt: new Date(),
          consumedByVerificationId: verification.id,
          consumedCompanyId: company.id,
        },
      });
      await writeAuditLog(
        {
          actorType: "USER",
          actorId: params.actorUserId,
          action: "VERIFICATION_RESUBMIT_GRANT_CONSUMED",
          resourceType: "VerificationResubmissionGrant",
          resourceId: grantId,
          companyId: company.id,
          after: { verificationId: verification.id },
        },
        tx
      );
    }

    await tx.company.update({
      where: { id: company.id },
      data: { verificationStatus: "PENDING" },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_VERIFICATION_SUBMITTED",
        resourceType: "CompanyVerification",
        resourceId: verification.id,
        companyId: company.id,
        after: { status: "PENDING" },
      },
      tx
    );

    return verification;
  });
}

export async function reviewCompanyVerification(params: {
  verificationId: string;
  reviewerUserId: string;
  decision: "APPROVED" | "REJECTED";
  decisionReason?: string;
  internalNotes?: string;
}) {
  const initial = await prisma.companyVerification.findUnique({
    where: { id: params.verificationId },
    select: { companyId: true },
  });
  if (!initial) {
    throw new AppError(404, "VERIFICATION_NOT_FOUND", "CompanyVerification not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${initial.companyId} FOR UPDATE`;

    const verification = await tx.companyVerification.findUnique({
      where: { id: params.verificationId },
    });
    if (!verification || verification.companyId !== initial.companyId) {
      throw new AppError(404, "VERIFICATION_NOT_FOUND", "CompanyVerification not found");
    }
    if (verification.status !== "PENDING" && verification.status !== "UNDER_REVIEW") {
      throw new AppError(409, "INVALID_VERIFICATION_STATE", `Verification is not reviewable (${verification.status})`);
    }

    await checkCompanyCoi(tx, verification.companyId, params.reviewerUserId, verification.submittedById);

    if (params.decision === "APPROVED" && verification.isLegacyBackfill) {
      throw new AppError(409, "LEGACY_RECORD_REQUIRES_RESUBMISSION", "Legacy verification records cannot be approved");
    }
    if (params.decision === "REJECTED" && !params.decisionReason) {
      throw new AppError(400, "REASON_REQUIRED", "Decision reason is required when rejecting");
    }

    const company = await tx.company.findUniqueOrThrow({ where: { id: verification.companyId } });
    if (
      params.decision === "APPROVED" &&
      (verification.submittedCompanyName !== company.name ||
        verification.submittedSlug !== company.slug ||
        verification.submittedWebsite !== company.website)
    ) {
      throw new AppError(409, "IDENTITY_SNAPSHOT_MISMATCH", "Company identity changed since submission");
    }

    const now = new Date();
    const updated = await tx.companyVerification.update({
      where: { id: verification.id },
      data: {
        status: params.decision,
        reviewedById: params.reviewerUserId,
        reviewedAt: now,
        decisionReason: params.decisionReason ?? null,
        internalNotes: params.internalNotes ?? verification.internalNotes,
      },
    });

    await tx.company.update({
      where: { id: company.id },
      data: {
        verificationStatus: params.decision === "APPROVED" ? "VERIFIED" : "REJECTED",
        verifiedAt: params.decision === "APPROVED" ? now : null,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.reviewerUserId,
        action: `COMPANY_VERIFICATION_${params.decision}`,
        resourceType: "CompanyVerification",
        resourceId: verification.id,
        companyId: company.id,
        before: { status: verification.status },
        after: { status: params.decision },
      },
      tx
    );

    return updated;
  });
}

export async function revokeCompanyVerification(params: {
  companyId: string;
  actorUserId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;
    await checkCompanyCoi(tx, params.companyId, params.actorUserId);

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.verificationStatus !== "VERIFIED") {
      throw new AppError(409, "NOT_VERIFIED", "Only VERIFIED companies can have verification revoked");
    }

    const approved = await tx.companyVerification.findFirst({
      where: { companyId: company.id, status: "APPROVED" },
    });
    if (!approved) {
      throw new AppError(409, "APPROVED_RECORD_NOT_FOUND", "Approved verification record not found");
    }

    const now = new Date();
    const updated = await tx.companyVerification.update({
      where: { id: approved.id },
      data: {
        status: "REVOKED",
        revokedById: params.actorUserId,
        revokedAt: now,
        revocationReason: params.reason,
      },
    });

    await tx.company.update({
      where: { id: company.id },
      data: { verificationStatus: "REVOKED", verifiedAt: null },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_VERIFICATION_REVOKED",
        resourceType: "CompanyVerification",
        resourceId: approved.id,
        companyId: company.id,
        before: { status: "APPROVED" },
        after: { status: "REVOKED" },
      },
      tx
    );

    return updated;
  });
}

export async function allowVerificationResubmission(params: {
  companyId: string;
  actorUserId: string;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;
    await checkCompanyCoi(tx, params.companyId, params.actorUserId);

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.verificationStatus !== "REVOKED") {
      throw new AppError(409, "NOT_REVOKED", "Resubmission grants are only issued for REVOKED companies");
    }

    const grant = await tx.verificationResubmissionGrant.create({
      data: {
        companyId: company.id,
        grantedById: params.actorUserId,
        reason: params.reason,
      },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "VERIFICATION_RESUBMIT_GRANTED",
        resourceType: "VerificationResubmissionGrant",
        resourceId: grant.id,
        companyId: company.id,
        after: { granted: true },
      },
      tx
    );

    return grant;
  });
}

export async function changeCompanyStatus(params: {
  companyId: string;
  actorUserId: string;
  status: CompanyStatus;
  reason: string;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${params.companyId} FOR UPDATE`;
    await checkCompanyCoi(tx, params.companyId, params.actorUserId);

    const company = await tx.company.findUnique({ where: { id: params.companyId } });
    if (!company || company.deletedAt) {
      throw new AppError(404, "COMPANY_NOT_FOUND", "Company not found");
    }

    const updated = await tx.company.update({
      where: { id: company.id },
      data: { status: params.status },
    });

    await writeAuditLog(
      {
        actorType: "USER",
        actorId: params.actorUserId,
        action: "COMPANY_STATUS_UPDATED",
        resourceType: "Company",
        resourceId: company.id,
        companyId: company.id,
        before: { status: company.status },
        after: { status: params.status },
      },
      tx
    );

    return updated;
  });
}
