import "dotenv/config";
import { auth } from "../lib/auth.js";
import { logger } from "../lib/logger.js";
import { prisma } from "../lib/prisma.js";
import { writeAuditLog } from "../services/audit.service.js";

const SUPER_ADMIN_LOCK_KEY = 900001;

export async function bootstrapSuperAdmin(options: {
  email: string;
  password: string;
  name?: string;
  promoteExisting?: boolean;
}) {
  if (!options.password || options.password.length < 12) {
    throw new Error("Bootstrap password must be at least 12 characters");
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: options.email },
  });

  if (!existingUser) {
    const created = await auth.api.signUpEmail({
      body: {
        email: options.email,
        password: options.password,
        name: options.name ?? "Super Admin",
      },
    });

    const userId = created.user.id;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;
        await tx.user.update({
          where: { id: userId },
          data: { emailVerified: true },
        });
        await tx.session.deleteMany({ where: { userId } });
        await tx.userRoleAssignment.create({
          data: {
            userId,
            role: "SUPER_ADMIN",
            grantSource: "BOOTSTRAP",
            grantedById: null,
          },
        });
        await writeAuditLog(
          {
            actorType: "SYSTEM",
            actorId: null,
            action: "SUPER_ADMIN_BOOTSTRAPPED",
            resourceType: "User",
            resourceId: userId,
            after: { role: "SUPER_ADMIN", grantSource: "BOOTSTRAP" },
          },
          tx
        );
      });
    } catch (err) {
      // Compensation cleanup for newly created unverified bootstrap account
      await prisma.userProfile.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.account.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: userId, emailVerified: false } }).catch(() => {});
      throw err;
    }

    return { status: "CREATED" as const, userId };
  }

  if (!existingUser.emailVerified) {
    throw new Error("Cannot bootstrap existing unverified user");
  }

  const activeGrant = await prisma.userRoleAssignment.findFirst({
    where: { userId: existingUser.id, role: "SUPER_ADMIN", revokedAt: null },
  });

  if (activeGrant) {
    return { status: "NO_OP" as const, userId: existingUser.id };
  }

  const revokedGrant = await prisma.userRoleAssignment.findFirst({
    where: { userId: existingUser.id, role: "SUPER_ADMIN", revokedAt: { not: null } },
  });

  if ((revokedGrant || !activeGrant) && !options.promoteExisting) {
    throw new Error("Existing user requires --promote-existing to grant SUPER_ADMIN");
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SUPER_ADMIN_LOCK_KEY})`;
    await tx.userRoleAssignment.create({
      data: {
        userId: existingUser.id,
        role: "SUPER_ADMIN",
        grantSource: "BOOTSTRAP",
        grantedById: null,
      },
    });
    await writeAuditLog(
      {
        actorType: "SYSTEM",
        actorId: null,
        action: "SUPER_ADMIN_PROMOTED_BOOTSTRAP",
        resourceType: "User",
        resourceId: existingUser.id,
        after: { role: "SUPER_ADMIN", grantSource: "BOOTSTRAP" },
      },
      tx
    );
  });

  return { status: "PROMOTED" as const, userId: existingUser.id };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const email = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL ?? "";
  const password = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD ?? "";
  const promoteExisting = process.argv.includes("--promote-existing");

  bootstrapSuperAdmin({ email, password, promoteExisting })
    .then((res) => {
      logger.info({ status: res.status, userId: res.userId }, "Super Admin bootstrap completed");
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err }, "Super Admin bootstrap failed");
      process.exit(1);
    });
}
