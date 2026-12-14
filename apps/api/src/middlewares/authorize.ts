import type { PlatformRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";
import type { AuthContext } from "./auth.js";

export function requirePlatformRole(...allowedRoles: PlatformRole[]) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = res.locals.auth as AuthContext | undefined;
      if (!ctx) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
        return;
      }

      const grant = await prisma.userRoleAssignment.findFirst({
        where: {
          userId: ctx.userId,
          role: { in: allowedRoles },
          revokedAt: null,
        },
        select: { id: true, role: true },
      });

      if (!grant) {
        next(new AppError(403, "FORBIDDEN", "Insufficient platform role"));
        return;
      }

      res.locals.platformRole = grant.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
