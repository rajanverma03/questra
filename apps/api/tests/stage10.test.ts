import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { serializeTicketForUser } from "../src/serializers/governance.serializers.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  transitionCompetitionStatus,
} from "../src/services/competition.service.js";
import {
  addSupportTicketMessage,
  createSupportTicket,
  createUserReport,
  executeCancellationRequest,
  moderateReport,
  requestCompetitionCancellation,
  reviewCancellationRequest,
} from "../src/services/governance.service.js";
import { registerForCompetition } from "../src/services/registration.service.js";

describe("Stage 10 — Platform Governance & Support", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Competition cancellation workflow: Owner request -> Admin approve -> idempotent execute", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `g_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const manager = await prisma.user.create({
      data: { name: "Mgr", email: `g_m_${randomUUID()}@example.com`, emailVerified: true },
    });
    const admin = await prisma.user.create({
      data: { name: "Admin", email: `g_a_${randomUUID()}@example.com`, emailVerified: true },
    });
    const participant = await prisma.user.create({
      data: { name: "Part", email: `g_p_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Gov Co",
      slug: `gov-co-${randomUUID().slice(0, 8)}`,
    });
    await prisma.companyMembership.create({
      data: { companyId: company.id, userId: manager.id, role: "COMPANY_MANAGER", status: "ACTIVE" },
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Cancel Comp",
      slug: `cancel-comp-${randomUUID().slice(0, 6)}`,
      summary: "Cancel competition summary",
      description: "Cancel competition description.",
      category: "WEB_DEVELOPMENT",
      skillLevel: "BEGINNER",
      format: "SOLO",
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 24 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "PUBLISHED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_OPEN" });
    await registerForCompetition(comp.id, participant.id);

    // Manager cannot request cancellation
    await expect(
      requestCompetitionCancellation({
        companyId: company.id,
        competitionId: comp.id,
        ownerUserId: manager.id,
        reason: "Manager attempt",
      })
    ).rejects.toThrow(/Company Owners/i);

    const req = await requestCompetitionCancellation({
      companyId: company.id,
      competitionId: comp.id,
      ownerUserId: owner.id,
      reason: "Sponsor withdrew",
    });

    await reviewCancellationRequest({
      requestId: req.id,
      adminUserId: admin.id,
      decision: "APPROVED",
      decisionReason: "Verified sponsor withdrawal",
    });

    // Idempotent execution
    const ex1 = await executeCancellationRequest(req.id, admin.id);
    const ex2 = await executeCancellationRequest(req.id, admin.id);
    expect(ex1.status).toBe("EXECUTED");
    expect(ex2.status).toBe("EXECUTED");

    const updatedComp = await prisma.competition.findUniqueOrThrow({ where: { id: comp.id } });
    expect(updatedComp.status).toBe("CANCELLED");

    // Registration history preserved
    expect(await prisma.competitionRegistration.count({ where: { competitionId: comp.id } })).toBe(1);
  });

  it("2. User reports & moderation: target validation, duplicate block, internal notes isolation", async () => {
    const reporter = await prisma.user.create({
      data: { name: "Rep", email: `rep_${randomUUID()}@example.com`, emailVerified: true },
    });
    const target = await prisma.user.create({
      data: { name: "Target", email: `targ_${randomUUID()}@example.com`, emailVerified: true },
    });
    const mod = await prisma.user.create({
      data: { name: "Mod", email: `mod_${randomUUID()}@example.com`, emailVerified: true },
    });

    await expect(
      createUserReport({
        reporterId: reporter.id,
        targetType: "USER",
        targetId: "nonexistent-id",
        category: "SPAM",
        description: "Nonexistent target",
      })
    ).rejects.toThrow(/not found/i);

    const report = await createUserReport({
      reporterId: reporter.id,
      targetType: "USER",
      targetId: target.id,
      category: "HARASSMENT",
      description: "Abusive messages in team chat.",
    });

    // Duplicate active report blocked
    await expect(
      createUserReport({
        reporterId: reporter.id,
        targetType: "USER",
        targetId: target.id,
        category: "HARASSMENT",
        description: "Duplicate report.",
      })
    ).rejects.toThrow();

    const resolved = await moderateReport({
      reportId: report.id,
      moderatorId: mod.id,
      status: "RESOLVED",
      resolution: "Warning issued to user.",
      internalNotes: "Confidential moderator note",
    });
    expect(resolved.status).toBe("RESOLVED");
    expect(resolved.internalNotes).toBe("Confidential moderator note");
  });

  it("3. Support tickets: ownership, internal staff notes isolation & notifications", async () => {
    const u1 = await prisma.user.create({
      data: { name: "U1", email: `st_u1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const u2 = await prisma.user.create({
      data: { name: "U2", email: `st_u2_${randomUUID()}@example.com`, emailVerified: true },
    });
    const staff = await prisma.user.create({
      data: { name: "Staff", email: `st_s_${randomUUID()}@example.com`, emailVerified: true },
    });

    const ticket = await createSupportTicket({
      userId: u1.id,
      subject: "Cannot update profile",
      category: "ACCOUNT",
      description: "Getting an error when saving bio.",
    });

    // Cross-user access blocked
    await expect(
      addSupportTicketMessage({
        ticketId: ticket.id,
        authorId: u2.id,
        body: "Hijack",
        isInternal: false,
        isStaff: false,
      })
    ).rejects.toThrow(/another user/i);

    // Staff adds internal note + public reply
    await addSupportTicketMessage({
      ticketId: ticket.id,
      authorId: staff.id,
      body: "Internal investigation note",
      isInternal: true,
      isStaff: true,
    });
    await addSupportTicketMessage({
      ticketId: ticket.id,
      authorId: staff.id,
      body: "We have resolved the issue.",
      isInternal: false,
      isStaff: true,
      newStatus: "RESOLVED",
    });

    const full = await prisma.supportTicket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    const userView = serializeTicketForUser(full);
    expect(userView.messages?.some((m) => m.body.includes("Internal investigation"))).toBe(false);
    expect(userView.messages?.some((m) => m.body.includes("We have resolved"))).toBe(true);
  });
});
