import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
  allowVerificationResubmission,
  changeCompanyMembershipStatus,
  createCompany,
  reviewCompanyVerification,
  revokeCompanyVerification,
  submitVerification,
  updateCompany,
} from "../src/services/company.service.js";
import { acceptInvitation, createInvitation } from "../src/services/invitation.service.js";

describe("Stage 3a — Invitations, Verification, Identity History, Slugs, COI & Security", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. pg_catalog verifies all Stage 3a constraints, partial indexes, and triggers", async () => {
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `;
    const idx = indexes.map((i) => i.indexname);
    expect(idx).toContain("uq_cv_one_approved");
    expect(idx).toContain("uq_cm_id_company_user");
    expect(idx).toContain("uq_rcs_slug_company");
    expect(idx).toContain("uq_vrg_one_unconsumed");
    expect(idx).toContain("uq_ci_one_pending");

    const triggers = await prisma.$queryRaw<Array<{ tgname: string }>>`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal
    `;
    const trg = triggers.map((t) => t.tgname);
    expect(trg).toContain("trg_cv_force_non_legacy");
    expect(trg).toContain("trg_company_verification_immutable");
    expect(trg).toContain("trg_company_identity_history_force_changed_at");
    expect(trg).toContain("trg_company_identity_history_no_update_delete");
    expect(trg).toContain("trg_company_identity_history_no_truncate");
    expect(trg).toContain("trg_cm_no_direct_revoked_reactivation");
  });

  it("2. 3-company limit concurrency: exactly one succeeds when 2 already exist", async () => {
    const u = await prisma.user.create({
      data: { name: "Limit User", email: `limit_${randomUUID()}@example.com`, emailVerified: true },
    });

    await createCompany({ userId: u.id, name: "Co 1", slug: `co1-${randomUUID().slice(0, 8)}` });
    await createCompany({ userId: u.id, name: "Co 2", slug: `co2-${randomUUID().slice(0, 8)}` });

    const results = await Promise.allSettled([
      createCompany({ userId: u.id, name: "Co 3", slug: `co3-${randomUUID().slice(0, 8)}` }),
      createCompany({ userId: u.id, name: "Co 4", slug: `co4-${randomUUID().slice(0, 8)}` }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it("3. REVOKED membership: direct exit rejected (service & SQL), invitation acceptance reactivates", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `inv_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const member = await prisma.user.create({
      data: { name: "Member", email: `inv_m_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Invite Co",
      slug: `inv-co-${randomUUID().slice(0, 8)}`,
    });

    const inv1 = await createInvitation({
      companyId: company.id,
      actorUserId: owner.id,
      actorEmail: owner.email,
      invitedEmail: member.email,
      role: "COMPANY_MANAGER",
    });
    const m1 = await acceptInvitation({
      invitationId: inv1.id,
      userId: member.id,
      userEmail: member.email,
    });
    expect(m1.status).toBe("ACTIVE");

    await changeCompanyMembershipStatus({
      companyId: company.id,
      targetUserId: member.id,
      actorUserId: owner.id,
      newStatus: "REVOKED",
      reason: "Left project",
    });

    // Direct REVOKED -> ACTIVE and REVOKED -> SUSPENDED rejected at service level
    await expect(
      changeCompanyMembershipStatus({
        companyId: company.id,
        targetUserId: member.id,
        actorUserId: owner.id,
        newStatus: "ACTIVE",
        reason: "Direct",
      })
    ).rejects.toThrow(/invitation acceptance/i);

    await expect(
      changeCompanyMembershipStatus({
        companyId: company.id,
        targetUserId: member.id,
        actorUserId: owner.id,
        newStatus: "SUSPENDED",
        reason: "Direct",
      })
    ).rejects.toThrow(/invitation acceptance/i);

    // Direct SQL REVOKED -> ACTIVE rejected by deferred trigger
    await expect(
      prisma.$executeRaw`UPDATE company_memberships SET status = 'ACTIVE' WHERE id = ${m1.id}`
    ).rejects.toThrow();

    // Invitation acceptance reactivates REVOKED membership
    const inv2 = await createInvitation({
      companyId: company.id,
      actorUserId: owner.id,
      actorEmail: owner.email,
      invitedEmail: member.email,
      role: "COMPANY_MANAGER",
    });
    const reactivated = await acceptInvitation({
      invitationId: inv2.id,
      userId: member.id,
      userEmail: member.email,
    });
    expect(reactivated.status).toBe("ACTIVE");
  });

  it("4. Verification lifecycle, COI, identity change -> SUPERSEDED & resubmission grant", async () => {
    const owner = await prisma.user.create({
      data: { name: "Ver Owner", email: `vo_${randomUUID()}@example.com`, emailVerified: true },
    });
    const admin = await prisma.user.create({
      data: { name: "Ver Admin", email: `va_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Verify Co",
      slug: `ver-co-${randomUUID().slice(0, 8)}`,
      website: "https://verify.example.com",
    });

    const ver = await submitVerification({
      companyId: company.id,
      actorUserId: owner.id,
      legalName: "Verify Co Pvt Ltd",
      registrationNumber: "REG-12345",
      registrationCountry: "IN",
      registeredAddress: "123 Business Park, Bengaluru",
      officialWebsite: "https://verify.example.com",
    });

    // COI: owner cannot review
    await expect(
      reviewCompanyVerification({
        verificationId: ver.id,
        reviewerUserId: owner.id,
        decision: "APPROVED",
      })
    ).rejects.toThrow(/conflict of interest/i);

    // Admin approves
    await reviewCompanyVerification({
      verificationId: ver.id,
      reviewerUserId: admin.id,
      decision: "APPROVED",
      internalNotes: "All docs valid",
    });

    // Identity change while VERIFIED -> UNVERIFIED + SUPERSEDED + CompanyIdentityHistory
    const updatedCo = await updateCompany({
      companyId: company.id,
      actorUserId: owner.id,
      name: "Verify Co Renamed",
    });
    expect(updatedCo.verificationStatus).toBe("UNVERIFIED");

    const superseded = await prisma.companyVerification.findUniqueOrThrow({ where: { id: ver.id } });
    expect(superseded.status).toBe("SUPERSEDED");

    // Re-submit & approve, then revoke -> requires resubmission grant
    const ver2 = await submitVerification({
      companyId: company.id,
      actorUserId: owner.id,
      legalName: "Verify Co Renamed Pvt Ltd",
      registrationNumber: "REG-12345",
      registrationCountry: "IN",
      registeredAddress: "123 Business Park, Bengaluru",
      officialWebsite: "https://verify.example.com",
    });
    await reviewCompanyVerification({
      verificationId: ver2.id,
      reviewerUserId: admin.id,
      decision: "APPROVED",
    });
    await revokeCompanyVerification({
      companyId: company.id,
      actorUserId: admin.id,
      reason: "Compliance issue",
    });

    await expect(
      submitVerification({
        companyId: company.id,
        actorUserId: owner.id,
        legalName: "Verify Co Renamed Pvt Ltd",
        registrationNumber: "REG-12345",
        registrationCountry: "IN",
        registeredAddress: "123 Business Park, Bengaluru",
        officialWebsite: "https://verify.example.com",
      })
    ).rejects.toThrow(/resubmission grant/i);

    await allowVerificationResubmission({
      companyId: company.id,
      actorUserId: admin.id,
      reason: "Issue resolved",
    });

    const ver3 = await submitVerification({
      companyId: company.id,
      actorUserId: owner.id,
      legalName: "Verify Co Renamed Pvt Ltd",
      registrationNumber: "REG-12345",
      registrationCountry: "IN",
      registeredAddress: "123 Business Park, Bengaluru",
      officialWebsite: "https://verify.example.com",
    });
    expect(ver3.status).toBe("PENDING");
  });

  it("5. CSRF protection: rejects missing Origin, wrong Origin, and non-JSON", async () => {
    const app = createApp();

    const missingOrigin = await request(app)
      .post("/api/v1/companies")
      .set("Content-Type", "application/json")
      .send({ name: "CSRF Co", slug: "csrf-co" });
    expect(missingOrigin.status).toBe(403);

    const wrongOrigin = await request(app)
      .post("/api/v1/companies")
      .set("Origin", "https://evil.example.com")
      .set("Content-Type", "application/json")
      .send({ name: "CSRF Co", slug: "csrf-co" });
    expect(wrongOrigin.status).toBe(403);

    const nonJson = await request(app)
      .post("/api/v1/companies")
      .set("Origin", "http://localhost:5173")
      .set("Content-Type", "text/plain")
      .send("hello");
    expect(nonJson.status).toBe(415);
  });
});
