import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import { auth } from "../lib/auth.js";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export interface AuthContext {
  userId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  sessionId: string;
  sessionCreatedAt: Date;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const sessionData = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!sessionData?.user || !sessionData?.session) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }

    const profile = await prisma.userProfile.findUnique({
      where: { userId: sessionData.user.id },
      select: { suspendedAt: true, anonymizedAt: true },
    });

    if (profile?.anonymizedAt) {
      next(new AppError(403, "ACCOUNT_ANONYMIZED", "Account has been anonymized"));
      return;
    }

    if (profile?.suspendedAt) {
      next(new AppError(403, "ACCOUNT_SUSPENDED", "Account is suspended"));
      return;
    }

    res.locals.auth = {
      userId: sessionData.user.id,
      email: sessionData.user.email,
      emailVerified: sessionData.user.emailVerified,
      name: sessionData.user.name,
      sessionId: sessionData.session.id,
      sessionCreatedAt: new Date(sessionData.session.createdAt),
    } satisfies AuthContext;

    next();
  } catch (err) {
    next(err);
  }
}

export function requireVerifiedEmail(_req: Request, res: Response, next: NextFunction) {
  const ctx = res.locals.auth as AuthContext | undefined;
  if (!ctx?.emailVerified) {
    next(new AppError(403, "EMAIL_NOT_VERIFIED", "Verified email is required"));
    return;
  }
  next();
}

export function requireFreshSession(maxAgeMinutes = 15) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const ctx = res.locals.auth as AuthContext | undefined;
    if (!ctx) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }
    const ageMs = Date.now() - ctx.sessionCreatedAt.getTime();
    if (ageMs > maxAgeMinutes * 60 * 1000) {
      next(new AppError(403, "RECENT_AUTH_REQUIRED", "Recent authentication is required"));
      return;
    }
    next();
  };
}
