import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
      requestId,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      requestId,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({
        error: { code: "CONFLICT", message: "Resource conflict" },
        requestId,
      });
      return;
    }
    if (err.code === "P2003" || err.code === "P2025") {
      res.status(400).json({
        error: { code: "BAD_REQUEST", message: "Invalid or missing resource reference" },
        requestId,
      });
      return;
    }
  }

  logger.error({ err, requestId }, "Unhandled application error");

  res.status(500).json({
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error" },
    requestId,
  });
}
