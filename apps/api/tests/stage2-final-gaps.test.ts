import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { logger } from "../src/lib/logger.js";
import { prisma } from "../src/lib/prisma.js";
import { bootstrapSuperAdmin } from "../src/scripts/bootstrap-super-admin.js";
import { changeCompanyMembershipStatus } from "../src/services/company.service.js";

describe("Stage 2 Final Gaps — 5 Targeted Tests", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Better Auth email verification — real HTTP sign-up, verify-email, sign-in, get-session", async () => {
    const app = createApp();
    const email = `verify_http_${randomUUID()}@example.com`;
    const password = "VerifyHttpPassword123!";

    let capturedUrl = "";
    const spy = vi.spyOn(logger, "info").mockImplementation((obj: unknown) => {
      if (obj && typeof obj === "object" && "verificationUrl" in obj) {
        capturedUrl = String((obj as { verificationUrl: string }).verificationUrl);
      }
    });

    const signUpRes = await request(app)
      .post("/api/auth/sign-up/email")
      .send({ email, password, name: "Verify HTTP User" });
    expect(signUpRes.status).toBe(200);
    spy.mockRestore();

    expect(capturedUrl).toContain("token=");
    const token = new URL(capturedUrl).searchParams.get("token");
    expect(token).toBeTruthy();

    const verifyRes = await request(app).get(`/api/auth/verify-email?token=${token}`);
    expect(verifyRes.status).toBe(200);

    const dbUser = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(dbUser.emailVerified).toBe(true);

    const signInRes = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email, password });
    expect(signInRes.status).toBe(200);
    const cookies = signInRes.headers["set-cookie"];
    expect(cookies).toBeDefined();

    const sessionRes = await request(app).get("/api/auth/get-session").set("Cookie", cookies);
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.user.id).toBe(dbUser.id);
  });

  it("2. REVOKED membership reactivation — exercises current service behavior", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `rev_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const mgr = await prisma.user.create({
      data: { name: "Mgr", email: `rev_m_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await prisma.$transaction(async (tx) => {
      const slug = `rev-co-${randomUUID().slice(0, 8)}`;
      const id = `cmp_${randomUUID().slice(0, 16)}`;
      await tx.reservedCompanySlug.create({ data: { slug, companyId: id } });
      const c = await tx.company.create({
        data: { id, name: "Rev Co", slug, createdById: owner.id },
      });
      await tx.companyMembership.createMany({
        data: [
          { companyId: c.id, userId: owner.id, role: "COMPANY_OWNER", status: "ACTIVE" },
          { companyId: c.id, userId: mgr.id, role: "COMPANY_MANAGER", status: "REVOKED" },
        ],
      });
      return c;
    });

    await expect(
      changeCompanyMembershipStatus({
        companyId: company.id,
        targetUserId: mgr.id,
        actorUserId: owner.id,
        newStatus: "ACTIVE",
        reason: "Re-invited by owner",
      })
    ).rejects.toThrow(/invitation acceptance/i);
  });

  it("3. StoredFile COMPANY_LOGO with valid companyId succeeds", async () => {
    const u = await prisma.user.create({
      data: { name: "Logo User", email: `logo_${randomUUID()}@example.com`, emailVerified: true },
    });
    const co = await prisma.$transaction(async (tx) => {
      const slug = `logo-co-${randomUUID().slice(0, 8)}`;
      const id = `cmp_${randomUUID().slice(0, 16)}`;
      await tx.reservedCompanySlug.create({ data: { slug, companyId: id } });
      const c = await tx.company.create({
        data: { id, name: "Logo Co", slug, createdById: u.id },
      });
      await tx.companyMembership.create({
        data: { companyId: c.id, userId: u.id, role: "COMPANY_OWNER", status: "ACTIVE" },
      });
      return c;
    });

    const logo = await prisma.storedFile.create({
      data: {
        objectKey: `logos/${randomUUID()}.png`,
        uploadedById: u.id,
        companyId: co.id,
        purpose: "COMPANY_LOGO",
        status: "READY",
        mimeType: "image/png",
        sizeBytes: 2048,
      },
    });
    expect(logo.purpose).toBe("COMPANY_LOGO");
    expect(logo.companyId).toBe(co.id);
  });

  it("4. Super Admin bootstrap compensation: cleans up newly created unverified user on grant failure", async () => {
    const email = `comp_${randomUUID()}@example.com`;
    const txSpy = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("FORCED_GRANT_FAILURE"));

    await expect(
      bootstrapSuperAdmin({ email, password: "SuperSecurePassword123!" })
    ).rejects.toThrow("FORCED_GRANT_FAILURE");
    txSpy.mockRestore();

    const orphan = await prisma.user.findUnique({ where: { email } });
    expect(orphan).toBeNull();
  });

  it("5. Revoked Super Admin grant: rejected without --promote-existing", async () => {
    const granter = await prisma.user.create({
      data: { name: "Granter", email: `granter_${randomUUID()}@example.com`, emailVerified: true },
    });
    const target = await prisma.user.create({
      data: { name: "Revoked SA", email: `rev_sa_${randomUUID()}@example.com`, emailVerified: true },
    });

    await prisma.userRoleAssignment.create({
      data: {
        userId: target.id,
        role: "SUPER_ADMIN",
        grantSource: "ADMIN",
        grantedById: granter.id,
        revokedAt: new Date(),
        revokedById: granter.id,
        revocationReason: "TEST_REVOKED",
      },
    });

    await expect(
      bootstrapSuperAdmin({ email: target.email, password: "SuperSecurePassword123!" })
    ).rejects.toThrow(/--promote-existing/i);
  });
});
