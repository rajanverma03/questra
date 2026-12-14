import { AuditActorType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface AuditLogInput {
  actorType: AuditActorType;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  companyId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  requestId?: string | null;
  ipAddress?: string | null;
}

export async function writeAuditLog(
  input: AuditLogInput,
  tx: Prisma.TransactionClient = prisma
) {
  return tx.auditLog.create({
    data: {
      actorType: input.actorType,
      actorId: input.actorId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      companyId: input.companyId ?? null,
      before: input.before,
      after: input.after,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
