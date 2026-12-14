import type {
  Company,
  CompanyIdentityHistory,
  CompanyInvitation,
  CompanyMembership,
  CompanyVerification,
  User,
  UserProfile,
} from "@prisma/client";

export function serializeUser(user: User, profile: UserProfile) {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    displayName: profile.displayName,
    bio: profile.bio,
    createdAt: user.createdAt,
  };
}

export function serializeCompanyPublic(company: Company) {
  return {
    id: company.id,
    name: company.name,
    slug: company.slug,
    website: company.website,
    verificationStatus: company.verificationStatus,
    verifiedAt: company.verifiedAt,
  };
}

export function serializeCompanyDetail(company: Company) {
  return {
    ...serializeCompanyPublic(company),
    status: company.status,
    createdAt: company.createdAt,
    updatedAt: company.updatedAt,
  };
}

export function serializeCompanyMember(membership: CompanyMembership & { user?: { id: string; name: string } }) {
  return {
    id: membership.id,
    companyId: membership.companyId,
    userId: membership.userId,
    role: membership.role,
    status: membership.status,
    invitedAt: membership.invitedAt,
    statusChangedAt: membership.statusChangedAt,
    user: membership.user ? { id: membership.user.id, name: membership.user.name } : undefined,
  };
}

export function serializeInvitationForOwner(inv: CompanyInvitation) {
  return {
    id: inv.id,
    companyId: inv.companyId,
    invitedEmail: inv.invitedEmail,
    role: inv.role,
    source: inv.source,
    status: inv.status,
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
  };
}

export function serializeInvitationForInvitee(inv: CompanyInvitation & { company: { id: string; name: string } }) {
  return {
    id: inv.id,
    companyId: inv.company.id,
    companyName: inv.company.name,
    role: inv.role,
    expiresAt: inv.expiresAt,
  };
}

export function serializeVerificationForCompany(v: CompanyVerification) {
  if (v.isLegacyBackfill) {
    return {
      id: v.id,
      companyId: v.companyId,
      status: v.status,
      isLegacyBackfill: true,
      summary: "legacy record, details not captured",
      decisionReason: v.decisionReason,
      revocationReason: v.revocationReason,
      reviewedAt: v.reviewedAt,
      revokedAt: v.revokedAt,
      createdAt: v.createdAt,
    };
  }

  return {
    id: v.id,
    companyId: v.companyId,
    status: v.status,
    isLegacyBackfill: false,
    legalName: v.legalName,
    registrationNumber: v.registrationNumber,
    registrationCountry: v.registrationCountry,
    officialWebsite: v.officialWebsite,
    decisionReason: v.decisionReason,
    revocationReason: v.revocationReason,
    reviewedAt: v.reviewedAt,
    revokedAt: v.revokedAt,
    createdAt: v.createdAt,
  };
}

export function serializeVerificationForAdmin(v: CompanyVerification) {
  return {
    ...serializeVerificationForCompany(v),
    internalNotes: v.internalNotes,
    submittedById: v.submittedById,
    reviewedById: v.reviewedById,
    revokedById: v.revokedById,
  };
}

export function serializeIdentityHistory(h: CompanyIdentityHistory) {
  return {
    id: h.id,
    companyId: h.companyId,
    name: h.name,
    slug: h.slug,
    website: h.website,
    verificationStatusAtChange: h.verificationStatusAtChange,
    approvedVerificationId: h.approvedVerificationId,
    changeKind: h.changeKind,
    changedAt: h.changedAt,
  };
}
