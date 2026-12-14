import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.header("origin");
  if (!origin || origin !== env.APP_URL) {
    next(new AppError(403, "CSRF_ORIGIN_INVALID", "Invalid or missing Origin header"));
    return;
  }

  const contentType = req.header("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json"));
    return;
  }

  next();
}
