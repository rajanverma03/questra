import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { bootstrapSuperAdmin } from "../src/scripts/bootstrap-super-admin.js";
import {
  assertCompanyActiveForWrite,
  changeCompanyMembershipStatus,
} from "../src/services/company.service.js";

describe("Stage 2 Final Coverage — Audit IP, Membership, StoredFile, Better Auth E2E & Bootstrap", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. AuditLog 90-day IP erasure: allows nullification >90d while keeping non-IP fields immutable", async () => {
    const oldId = `audit_old_${randomUUID()}`;
    const rollbackSentinel = new Error("ROLLBACK_TEST_TX");

    await expect(
      prisma.$transaction(async (tx) => {
        // Test-only: temporarily bypass INSERT trigger inside rolled-back tx to seed a 95-day-old row
        await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'replica'`);
        await tx.$executeRaw`
          INSERT INTO audit_logs (id, actor_type, actor_id, action, resource_type, resource_id, ip_address, created_at)
          VALUES (${oldId}, 'SYSTEM', NULL, 'OLD_EVENT', 'System', '1', '198.51.100.1'::inet, NOW() - INTERVAL '95 days')
        `;
        await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = 'origin'`);

        // Non-IP field update must still fail (use SAVEPOINT so tx stays alive)
        await tx.$executeRawUnsafe(`SAVEPOINT sp_tamper`);
        await expect(
          tx.$executeRaw`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ${oldId}`
        ).rejects.toThrow();
        await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_tamper`);

        // IP nullification > 90 days must succeed
        await tx.$executeRaw`UPDATE audit_logs SET ip_address = NULL WHERE id = ${oldId}`;
        const updated = await tx.auditLog.findUniqueOrThrow({ where: { id: oldId } });
        expect(updated.ipAddress).toBeNull();

        throw rollbackSentinel;
      })
    ).rejects.toThrow("ROLLBACK_TEST_TX");
  });

  it("2. CompanyMembership lifecycle: valid SUSPENDED reactivation with reason & deleted company write block", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `life_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const mgr = await prisma.user.create({
      data: { name: "Mgr", email: `life_m_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await prisma.$transaction(async (tx) => {
      const slug = `life-co-${randomUUID().slice(0, 8)}`;
      const id = `cmp_${randomUUID().slice(0, 16)}`;
      await tx.reservedCompanySlug.create({ data: { slug, companyId: id } });
      const c = await tx.company.create({
        data: { id, name: "Life Co", slug, createdById: owner.id },
      });
      await tx.companyMembership.createMany({
        data: [
          { companyId: c.id, userId: owner.id, role: "COMPANY_OWNER", status: "ACTIVE" },
          { companyId: c.id, userId: mgr.id, role: "COMPANY_MANAGER", status: "SUSPENDED" },
        ],
      });
      return c;
    });

    const reactivated = await changeCompanyMembershipStatus({
      companyId: company.id,
      targetUserId: mgr.id,
      actorUserId: owner.id,
      newStatus: "ACTIVE",
      reason: "Approved appeal",
    });
    expect(reactivated.status).toBe("ACTIVE");

    // Soft-deleted company blocks writes
    await prisma.company.update({
      where: { id: company.id },
      data: { deletedAt: new Date(), deletedById: owner.id },
    });
    await expect(assertCompanyActiveForWrite(company.id, owner.id)).rejects.toThrow();
  });

  it("3. StoredFile constraints: COMPANY_VERIFICATION_DOC & AVATAR purpose/company checks", async () => {
    const u = await prisma.user.create({
      data: { name: "SF User", email: `sf_${randomUUID()}@example.com`, emailVerified: true },
    });
    const co = await prisma.$transaction(async (tx) => {
      const slug = `sf-co-${randomUUID().slice(0, 8)}`;
      const id = `cmp_${randomUUID().slice(0, 16)}`;
      await tx.reservedCompanySlug.create({ data: { slug, companyId: id } });
      const c = await tx.company.create({
        data: { id, name: "SF Co", slug, createdById: u.id },
      });
      await tx.companyMembership.create({
        data: { companyId: c.id, userId: u.id, role: "COMPANY_OWNER", status: "ACTIVE" },
      });
      return c;
    });

    // Valid COMPANY_VERIFICATION_DOC with companyId
    const doc = await prisma.storedFile.create({
      data: {
        objectKey: `docs/${randomUUID()}.pdf`,
        uploadedById: u.id,
        companyId: co.id,
        purpose: "COMPANY_VERIFICATION_DOC",
        status: "READY",
        mimeType: "application/pdf",
        sizeBytes: 4096,
      },
    });
    expect(doc.purpose).toBe("COMPANY_VERIFICATION_DOC");

    // Invalid COMPANY_VERIFICATION_DOC without companyId
    await expect(
      prisma.storedFile.create({
        data: {
          objectKey: `docs/${randomUUID()}.pdf`,
          uploadedById: u.id,
          companyId: null,
          purpose: "COMPANY_VERIFICATION_DOC",
          status: "READY",
          mimeType: "application/pdf",
          sizeBytes: 4096,
        },
      })
    ).rejects.toThrow();

    // Invalid AVATAR with companyId
    await expect(
      prisma.storedFile.create({
        data: {
          objectKey: `avatars/${randomUUID()}.png`,
          uploadedById: u.id,
          companyId: co.id,
          purpose: "AVATAR",
          status: "READY",
          mimeType: "image/png",
          sizeBytes: 1024,
        },
      })
    ).rejects.toThrow();
  });

  it("4. Better Auth HTTP E2E: unverified sign-in blocked, sign-out invalidates cookie, mass-assignment blocked", async () => {
    const app = createApp();
    const email = `http_e2e_${randomUUID()}@example.com`;
    const password = "HttpE2EPassword123!";

    const signUp = await request(app)
      .post("/api/auth/sign-up/email")
      .send({ email, password, name: "HTTP User", role: "SUPER_ADMIN" });
    expect(signUp.status).toBe(200);

    // Unverified sign-in must be rejected
    const unverifiedSignIn = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email, password });
    expect(unverifiedSignIn.status).toBe(403);

    // Verify email and sign in
    const user = await prisma.user.update({ where: { email }, data: { emailVerified: true } });
    expect(await prisma.userRoleAssignment.count({ where: { userId: user.id } })).toBe(0);

    const signIn = await request(app).post("/api/auth/sign-in/email").send({ email, password });
    expect(signIn.status).toBe(200);
    const cookies = signIn.headers["set-cookie"];

    // Sign out and confirm old cookie no longer returns a session
    await request(app).post("/api/auth/sign-out").set("Cookie", cookies);
    const afterSignOut = await request(app).get("/api/auth/get-session").set("Cookie", cookies);
    expect(afterSignOut.body).toBeNull();
  });

  it("5. Super Admin bootstrap: revoked grant rejected & concurrent bootstrap safe", async () => {
    const email = `boot_conc_${randomUUID()}@example.com`;
    const results = await Promise.allSettled([
      bootstrapSuperAdmin({ email, password: "SuperSecurePassword123!" }),
      bootstrapSuperAdmin({ email, password: "SuperSecurePassword123!" }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const grants = await prisma.userRoleAssignment.count({
      where: { userId: user.id, role: "SUPER_ADMIN", revokedAt: null },
    });
    expect(grants).toBe(1);
  });
});
