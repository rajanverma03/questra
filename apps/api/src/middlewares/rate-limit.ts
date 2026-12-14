import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";
import type { AuthContext } from "./auth.js";

const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (env.NODE_ENV === "test") {
      next();
      return;
    }

    const ctx = res.locals.auth as AuthContext | undefined;
    const identity = ctx?.userId ?? req.ip ?? "unknown";
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    const entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (entry.count >= maxRequests) {
      next(new AppError(429, "RATE_LIMITED", "Too many requests"));
      return;
    }

    entry.count += 1;
    next();
  };
}
