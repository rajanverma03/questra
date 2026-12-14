import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { anonymizeUserAccount } from "../src/services/anonymize.service.js";
import { createCompany } from "../src/services/company.service.js";
import { acceptInvitation } from "../src/services/invitation.service.js";
import {
  createInAppNotification,
  getUnreadNotificationCount,
  listUserNotifications,
  markNotificationRead,
} from "../src/services/notification.service.js";
import {
  cancelOwnershipRecovery,
  decideOwnershipRecovery,
  initiateOwnershipRecovery,
} from "../src/services/ownership-recovery.service.js";

describe("Stage 3b — Ownership Recovery & Notifications", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Full ownership recovery lifecycle: initiate -> approve -> accept -> COMPLETED & notifications", async () => {
    const owner = await prisma.user.create({
      data: { name: "Orig Owner", email: `rec_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const target = await prisma.user.create({
      data: { name: "Target User", email: `rec_t_${randomUUID()}@example.com`, emailVerified: true },
    });
    const platformAdmin = await prisma.user.create({
      data: { name: "PAdmin", email: `rec_pa_${randomUUID()}@example.com`, emailVerified: true },
    });
    const superAdmin = await prisma.user.create({
      data: { name: "SAdmin", email: `rec_sa_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Recovery Co",
      slug: `rec-co-${randomUUID().slice(0, 8)}`,
    });

    const recovery = await initiateOwnershipRecovery({
      companyId: company.id,
      targetUserId: target.id,
      initiatorUserId: platformAdmin.id,
      reasonCode: "SOLE_OWNER_UNAVAILABLE",
      verificationMethod: "COURT_ORDER",
      evidenceSummary: "Verified court order #12345 appointing new owner.",
      externalCaseReference: "CASE-2026-001",
    });
    expect(recovery.status).toBe("PENDING_APPROVAL");

    // Duplicate open recovery blocked
    await expect(
      initiateOwnershipRecovery({
        companyId: company.id,
        targetUserId: target.id,
        initiatorUserId: platformAdmin.id,
        reasonCode: "SOLE_OWNER_UNAVAILABLE",
        verificationMethod: "COURT_ORDER",
        evidenceSummary: "Duplicate attempt.",
        externalCaseReference: "CASE-2026-002",
      })
    ).rejects.toThrow(/open ownership recovery/i);

    // Initiator cannot approve own request
    await expect(
      decideOwnershipRecovery({
        recoveryId: recovery.id,
        approverUserId: platformAdmin.id,
        decision: "APPROVED",
      })
    ).rejects.toThrow(/differ from initiator/i);

    // Super Admin approves -> creates 7d OWNER invitation
    const { invitationId } = await decideOwnershipRecovery({
      recoveryId: recovery.id,
      approverUserId: superAdmin.id,
      decision: "APPROVED",
    });
    expect(invitationId).toBeTruthy();

    // Target accepts -> membership created & recovery COMPLETED
    const membership = await acceptInvitation({
      invitationId: invitationId!,
      userId: target.id,
      userEmail: target.email,
    });
    expect(membership.role).toBe("COMPANY_OWNER");
    expect(membership.status).toBe("ACTIVE");

    const completed = await prisma.companyOwnershipRecovery.findUniqueOrThrow({
      where: { id: recovery.id },
    });
    expect(completed.status).toBe("COMPLETED");

    // Owner received 2 in-app notifications (initiated + decided) without evidence
    const ownerNotifs = await listUserNotifications(owner.id);
    expect(ownerNotifs).toHaveLength(2);
    expect(ownerNotifs.every((n) => !n.body.includes("court order #12345"))).toBe(true);
  });

  it("2. Ownership recovery rejection & cancellation", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `rej_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const target = await prisma.user.create({
      data: { name: "Target", email: `rej_t_${randomUUID()}@example.com`, emailVerified: true },
    });
    const pa = await prisma.user.create({
      data: { name: "PA", email: `rej_pa_${randomUUID()}@example.com`, emailVerified: true },
    });
    const sa = await prisma.user.create({
      data: { name: "SA", email: `rej_sa_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Reject Rec Co",
      slug: `rej-rec-${randomUUID().slice(0, 8)}`,
    });

    const r1 = await initiateOwnershipRecovery({
      companyId: company.id,
      targetUserId: target.id,
      initiatorUserId: pa.id,
      reasonCode: "ACCOUNT_COMPROMISE",
      verificationMethod: "NOTARIZED_AFFIDAVIT",
      evidenceSummary: "Affidavit submitted by corporate counsel.",
      externalCaseReference: "CASE-REJ-1",
    });

    await decideOwnershipRecovery({
      recoveryId: r1.id,
      approverUserId: sa.id,
      decision: "REJECTED",
      decisionReason: "Insufficient documentation",
    });

    const r2 = await initiateOwnershipRecovery({
      companyId: company.id,
      targetUserId: target.id,
      initiatorUserId: pa.id,
      reasonCode: "ACCOUNT_COMPROMISE",
      verificationMethod: "NOTARIZED_AFFIDAVIT",
      evidenceSummary: "Updated affidavit submitted by corporate counsel.",
      externalCaseReference: "CASE-CAN-2",
    });

    const cancelled = await cancelOwnershipRecovery(r2.id, pa.id);
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("3. Notifications: recipient isolation, unread count, mark-read, deduplication & anonymization cleanup", async () => {
    const u1 = await prisma.user.create({
      data: { name: "U1", email: `n_u1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const u2 = await prisma.user.create({
      data: { name: "U2", email: `n_u2_${randomUUID()}@example.com`, emailVerified: true },
    });

    const n1 = await createInAppNotification({
      userId: u1.id,
      type: "COMPANY_INVITATION_RECEIVED",
      title: "Invited",
      body: "You were invited.",
      dedupeKey: `dedupe_${randomUUID()}`,
    });
    const n1Dup = await createInAppNotification({
      userId: u1.id,
      type: "COMPANY_INVITATION_RECEIVED",
      title: "Invited",
      body: "You were invited.",
      dedupeKey: n1.dedupeKey!,
    });
    expect(n1Dup.id).toBe(n1.id);

    expect(await getUnreadNotificationCount(u1.id)).toBe(1);
    expect(await markNotificationRead(n1.id, u2.id)).toBe(0); // recipient isolation
    expect(await markNotificationRead(n1.id, u1.id)).toBe(1);
    expect(await getUnreadNotificationCount(u1.id)).toBe(0);

    // Anonymization deletes user's notifications
    await anonymizeUserAccount(u1.id, u1.id);
    expect(await prisma.notification.count({ where: { userId: u1.id } })).toBe(0);
  });
});
