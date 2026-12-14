import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { env } from "../config/env.js";
import { ensureUserProfile } from "../services/profile.service.js";
import { logger } from "./logger.js";
import { prisma } from "./prisma.js";

const isProd = env.NODE_ENV === "production";

if (isProd && !env.RESEND_API_KEY) {
  throw new Error("RESEND_API_KEY is required in production for email verification delivery.");
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  secret: env.BETTER_AUTH_SECRET ?? "dev-only-secret-replace-in-production-32chars",
  baseURL: env.BETTER_AUTH_URL ?? env.API_URL,
  trustedOrigins: [env.APP_URL],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      if (isProd) {
        throw new Error("Production email verification sender is not yet wired (deferred to Resend stage).");
      }
      logger.info({ userId: user.id, verificationUrl: url }, "Development email verification link");
    },
  },
  session: {
    cookieCache: {
      enabled: false,
    },
  },
  user: {
    deleteUser: {
      enabled: false,
    },
  },
  advanced: {
    useSecureCookies: isProd,
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            await ensureUserProfile(user.id, user.name);
          } catch (err) {
            logger.error({ err, userId: user.id }, "Failed to create UserProfile in Better Auth hook; lazy recovery will handle it");
          }
        },
      },
    },
  },
});
