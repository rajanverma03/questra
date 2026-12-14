import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";

const e2eEnvPath = path.resolve(import.meta.dirname, "../../../../.env.e2e");
if (fs.existsSync(e2eEnvPath)) {
  dotenv.config({ path: e2eEnvPath, override: true });
}

function assertE2EDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  let dbName = "";
  try {
    const parsed = new URL(url);
    dbName = parsed.pathname.replace(/^\//, "");
  } catch {
    throw new Error("Invalid or missing DATABASE_URL for E2E seed.");
  }
  if (dbName !== "questra_e2e") {
    throw new Error(
      `SAFETY ABORT: E2E seed refused to run against "${dbName}". Must be "questra_e2e".`
    );
  }
}

assertE2EDatabase();

const { prisma } = await import("../lib/prisma.js");
const { auth } = await import("../lib/auth.js");

const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "QuestraE2E!2026";

type RoleKey =
  | "participant"
  | "owner"
  | "manager"
  | "judge"
  | "platformAdmin"
  | "superAdmin";

const FIXTURE_USERS: Array<{ key: RoleKey; email: string; name: string }> = [
  { key: "participant", email: "e2e-participant@questra.test", name: "E2E Participant" },
  { key: "owner", email: "e2e-owner@questra.test", name: "E2E Company Owner" },
  { key: "manager", email: "e2e-manager@questra.test", name: "E2E Company Manager" },
  { key: "judge", email: "e2e-judge@questra.test", name: "E2E Judge" },
  { key: "platformAdmin", email: "e2e-admin@questra.test", name: "E2E Platform Admin" },
  { key: "superAdmin", email: "e2e-superadmin@questra.test", name: "E2E Super Admin" },
];

async function ensureUser(email: string, name: string) {
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await auth.api.signUpEmail({
      body: { email, password: E2E_PASSWORD, name },
    });
    user = await prisma.user.findUniqueOrThrow({ where: { email } });
  }
  if (!user.emailVerified) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
    });
  }
  await prisma.userProfile.upsert({
    where: { userId: user.id },
    update: { displayName: name },
    create: { userId: user.id, displayName: name },
  });
  return user;
}

async function main() {
  assertE2EDatabase();

  const users = {} as Record<RoleKey, { id: string; email: string }>;
  for (const u of FIXTURE_USERS) {
    users[u.key] = await ensureUser(u.email, u.name);
  }

  await prisma.userRoleAssignment.upsert({
    where: { id: "e2e-role-super-admin" },
    update: {},
    create: {
      id: "e2e-role-super-admin",
      userId: users.superAdmin.id,
      role: "SUPER_ADMIN",
      grantSource: "BOOTSTRAP",
    },
  });

  await prisma.userRoleAssignment.upsert({
    where: { id: "e2e-role-platform-admin" },
    update: {},
    create: {
      id: "e2e-role-platform-admin",
      userId: users.platformAdmin.id,
      role: "PLATFORM_ADMIN",
      grantSource: "ADMIN",
      grantedById: users.superAdmin.id,
    },
  });

  const company1Slug = "e2e-alpha-labs";
  let company1 = await prisma.company.findFirst({ where: { slug: company1Slug } });
  if (!company1) {
    const company1Id = "e2e-company-alpha-0001";
    await prisma.reservedCompanySlug.upsert({
      where: { slug: company1Slug },
      update: {},
      create: { slug: company1Slug, companyId: company1Id },
    });
    company1 = await prisma.company.create({
      data: {
        id: company1Id,
        name: "E2E Alpha Labs",
        slug: company1Slug,
        verificationStatus: "VERIFIED",
        verifiedAt: new Date(),
        createdById: users.owner.id,
        memberships: {
          create: [
            {
              userId: users.owner.id,
              role: "COMPANY_OWNER",
              status: "ACTIVE",
              invitedById: users.owner.id,
            },
            {
              userId: users.manager.id,
              role: "COMPANY_MANAGER",
              status: "ACTIVE",
              invitedById: users.owner.id,
            },
          ],
        },
      },
    });
  }

  const company2Slug = "e2e-beta-corp";
  let company2 = await prisma.company.findFirst({ where: { slug: company2Slug } });
  if (!company2) {
    const company2Id = "e2e-company-beta-0002";
    await prisma.reservedCompanySlug.upsert({
      where: { slug: company2Slug },
      update: {},
      create: { slug: company2Slug, companyId: company2Id },
    });
    company2 = await prisma.company.create({
      data: {
        id: company2Id,
        name: "E2E Beta Corp",
        slug: company2Slug,
        verificationStatus: "UNVERIFIED",
        createdById: users.superAdmin.id,
        memberships: {
          create: [
            {
              userId: users.superAdmin.id,
              role: "COMPANY_OWNER",
              status: "ACTIVE",
              invitedById: users.superAdmin.id,
            },
          ],
        },
      },
    });
  }

  const compSlug = "e2e-ai-challenge";
  const existingComp = await prisma.competition.findFirst({
    where: { companyId: company1.id, slug: compSlug },
  });
  if (!existingComp) {
    const now = new Date();
    const in10Days = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const in20Days = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000);
    await prisma.competition.create({
      data: {
        companyId: company1.id,
        title: "E2E AI Systems Challenge",
        slug: compSlug,
        summary: "Deterministic E2E competition for automated verification.",
        description: "Build and submit an end-to-end solution.",
        category: "AI_ML",
        skillLevel: "INTERMEDIATE",
        format: "SOLO",
        status: "REGISTRATION_OPEN",
        registrationStartAt: now,
        registrationEndAt: in10Days,
        competitionStartAt: in10Days,
        submissionDeadlineAt: in15Days,
        competitionEndAt: in20Days,
        publishedAt: now,
        createdById: users.owner.id,
      },
    });
  }

  const draftSlug = "e2e-draft-challenge";
  const existingDraft = await prisma.competition.findFirst({
    where: { companyId: company1.id, slug: draftSlug },
  });
  if (!existingDraft) {
    await prisma.competition.create({
      data: {
        companyId: company1.id,
        title: "E2E Draft Challenge",
        slug: draftSlug,
        summary: "Unpublished draft competition.",
        description: "Draft description.",
        category: "AI_ML",
        skillLevel: "BEGINNER",
        format: "SOLO",
        status: "DRAFT",
        createdById: users.owner.id,
      },
    });
  }

  console.log("E2E seed completed successfully for questra_e2e.");
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
