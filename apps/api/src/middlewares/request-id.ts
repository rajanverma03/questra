import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const existingId = req.header("x-request-id");
  const requestId = existingId && existingId.trim().length > 0 ? existingId : randomUUID();

  res.setHeader("x-request-id", requestId);
  res.locals.requestId = requestId;
  next();
}
