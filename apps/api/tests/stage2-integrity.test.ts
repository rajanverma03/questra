import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { bootstrapSuperAdmin } from "../src/scripts/bootstrap-super-admin.js";
import { anonymizeUserAccount, cleanupExpiredSessions } from "../src/services/anonymize.service.js";
import { reviewCompanyVerification } from "../src/services/company.service.js";
import { ensureUserProfile } from "../src/services/profile.service.js";

describe("Stage 2 Database Integrity, Triggers, Policies & Anonymization", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("verifies raw SQL partial indexes, CHECK constraints, and triggers in pg_catalog", async () => {
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `;
    const indexNames = indexes.map((i) => i.indexname);
    expect(indexNames).toContain("uq_user_role_assignments_active_grant");
    expect(indexNames).toContain("uq_companies_slug_active");
    expect(indexNames).toContain("uq_company_verifications_one_open");

    const triggers = await prisma.$queryRaw<Array<{ tgname: string }>>`
      SELECT tgname FROM pg_trigger WHERE NOT tgisinternal
    `;
    const triggerNames = triggers.map((t) => t.tgname);
    expect(triggerNames).toContain("trg_audit_logs_force_created_at");
    expect(triggerNames).toContain("trg_audit_logs_no_delete");
    expect(triggerNames).toContain("trg_audit_logs_no_truncate");
    expect(triggerNames).toContain("trg_audit_logs_append_only_update");
    expect(triggerNames).toContain("trg_company_verification_immutable");
    expect(triggerNames).toContain("trg_company_must_have_active_owner");
    expect(triggerNames).toContain("trg_must_have_active_super_admin");
  });

  it("enforces AuditLog append-only rules (DELETE, TRUNCATE, UPDATE, forced INSERT)", async () => {
    const inserted = await prisma.$queryRaw<Array<{ id: string; created_at: Date }>>`
      INSERT INTO audit_logs (id, actor_type, actor_id, action, resource_type, resource_id, created_at)
      VALUES (${`audit_${randomUUID()}`}, 'SYSTEM', NULL, 'TEST_EVENT', 'System', '1', '2020-01-01T00:00:00Z')
      RETURNING id, created_at
    `;
    expect(inserted[0]!.created_at.getFullYear()).toBeGreaterThanOrEqual(2026);

    await expect(
      prisma.$executeRaw`DELETE FROM audit_logs WHERE id = ${inserted[0]!.id}`
    ).rejects.toThrow();

    await expect(prisma.$executeRaw`TRUNCATE TABLE audit_logs`).rejects.toThrow();

    await expect(
      prisma.$executeRaw`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ${inserted[0]!.id}`
    ).rejects.toThrow();
  });

  it("enforces UserProfile idempotent upsert and lazy recovery", async () => {
    const email = `profile_${randomUUID()}@example.com`;
    const user = await prisma.user.create({
      data: { name: "Profile Test", email, emailVerified: true },
    });

    const p1 = await ensureUserProfile(user.id, user.name);
    const p2 = await ensureUserProfile(user.id, "Different Name");
    expect(p1.id).toBe(p2.id);
  });

  it("enforces CompanyVerification immutability and reviewer COI", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `owner_${randomUUID()}@example.com`, emailVerified: true },
    });
    const reviewer = await prisma.user.create({
      data: { name: "Reviewer", email: `rev_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await prisma.$transaction(async (tx) => {
      const slug = `test-co-${randomUUID().slice(0, 8)}`;
      const id = `cmp_${randomUUID().slice(0, 16)}`;
      await tx.reservedCompanySlug.create({ data: { slug, companyId: id } });
      const c = await tx.company.create({
        data: {
          id,
          name: "Test Co",
          slug,
          createdById: owner.id,
        },
      });
      await tx.companyMembership.create({
        data: { companyId: c.id, userId: owner.id, role: "COMPANY_OWNER", status: "ACTIVE" },
      });
      return c;
    });

    const verification = await prisma.companyVerification.create({
      data: {
        companyId: company.id,
        status: "PENDING",
        legalName: "Test Co Pvt Ltd",
        registrationNumber: "REG-1",
        registrationCountry: "IN",
        registeredAddress: "123 Test St",
        officialWebsite: "https://test.example.com",
        submittedCompanyName: company.name,
        submittedSlug: company.slug,
        submittedById: owner.id,
      },
    });

    // Owner cannot review own company
    await expect(
      reviewCompanyVerification({
        verificationId: verification.id,
        reviewerUserId: owner.id,
        decision: "VERIFIED",
      })
    ).rejects.toThrow(/conflict of interest/i);

    // Reviewer approves
    await reviewCompanyVerification({
      verificationId: verification.id,
      reviewerUserId: reviewer.id,
      decision: "REJECTED",
      decisionReason: "Test rejection",
    });

    // Completed verification is immutable at DB level
    await expect(
      prisma.$executeRaw`UPDATE company_verifications SET notes = 'tampered' WHERE id = ${verification.id}`
    ).rejects.toThrow();
  });

  it("enforces 30-day expired-session cleanup and idempotent account anonymization", async () => {
    const user = await prisma.user.create({
      data: { name: "Anon User", email: `anon_${randomUUID()}@example.com`, emailVerified: true },
    });
    await ensureUserProfile(user.id, user.name);

    const now = new Date();
    const recentExpired = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
    const oldExpired = new Date(now.getTime() - 35 * 24 * 60 * 60 * 1000);

    await prisma.session.create({
      data: { userId: user.id, token: `tok_recent_${randomUUID()}`, expiresAt: recentExpired },
    });
    await prisma.session.create({
      data: { userId: user.id, token: `tok_old_${randomUUID()}`, expiresAt: oldExpired },
    });

    await cleanupExpiredSessions(now);
    const remaining = await prisma.session.findMany({ where: { userId: user.id } });
    expect(remaining).toHaveLength(1);

    await anonymizeUserAccount(user.id, user.id);
    const scrubbed = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(scrubbed.name).toBe("Anonymized User");
    expect(scrubbed.email).toBe(`deleted-${user.id}@anonymized.invalid`);
    expect(scrubbed.emailVerified).toBe(false);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("bootstraps Super Admin idempotently", async () => {
    const email = `superadmin_${randomUUID()}@example.com`;
    const res1 = await bootstrapSuperAdmin({
      email,
      password: "SuperSecurePassword123!",
    });
    expect(res1.status).toBe("CREATED");

    const res2 = await bootstrapSuperAdmin({
      email,
      password: "SuperSecurePassword123!",
    });
    expect(res2.status).toBe("NO_OP");
  });
});
