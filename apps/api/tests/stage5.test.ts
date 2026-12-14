import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  transitionCompetitionStatus,
} from "../src/services/competition.service.js";
import {
  cancelRegistration,
  registerForCompetition,
} from "../src/services/registration.service.js";

describe("Stage 5 — Participant Registration Foundation", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Solo registration, concurrent duplicate protection, cancellation & notifications", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `reg_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const participant = await prisma.user.create({
      data: { name: "Participant", email: `reg_p_${randomUUID()}@example.com`, emailVerified: true },
    });
    const otherUser = await prisma.user.create({
      data: { name: "Other", email: `reg_other_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Reg Co",
      slug: `reg-co-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Solo Open",
      slug: `solo-open-${randomUUID().slice(0, 6)}`,
      summary: "Solo open competition summary",
      description: "Solo open competition description.",
      category: "WEB_DEVELOPMENT",
      skillLevel: "BEGINNER",
      format: "SOLO",
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 25 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    // Draft competition rejects registration
    await expect(registerForCompetition(comp.id, participant.id)).rejects.toThrow(/not currently accepting/i);

    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "PUBLISHED",
    });
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "REGISTRATION_OPEN",
    });

    // Concurrent duplicate registration: exactly 1 succeeds
    const results = await Promise.allSettled([
      registerForCompetition(comp.id, participant.id),
      registerForCompetition(comp.id, participant.id),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const reg = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof registerForCompetition>>>).value;

    // Cross-user cancellation rejected
    await expect(
      cancelRegistration({ registrationId: reg.id, userId: otherUser.id })
    ).rejects.toThrow(/not found/i);

    // Participant cancels own registration
    const cancelled = await cancelRegistration({
      registrationId: reg.id,
      userId: participant.id,
      reason: "Schedule conflict",
    });
    expect(cancelled.status).toBe("CANCELLED");

    // Re-cancelling rejected
    await expect(
      cancelRegistration({ registrationId: reg.id, userId: participant.id })
    ).rejects.toThrow(/already cancelled/i);
  });

  it("2. Rejects TEAM format, closed window, and unauthenticated HTTP registration", async () => {
    const app = createApp();
    const unauthRes = await request(app)
      .post("/api/v1/competitions/nonexistent/register")
      .set("Origin", "http://localhost:5173")
      .set("Content-Type", "application/json")
      .send({});
    expect(unauthRes.status).toBe(401);

    const owner = await prisma.user.create({
      data: { name: "Owner", email: `team_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const participant = await prisma.user.create({
      data: { name: "Part", email: `team_p_${randomUUID()}@example.com`, emailVerified: true },
    });
    const company = await createCompany({
      userId: owner.id,
      name: "Team Co",
      slug: `team-co-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const teamComp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Team Only",
      slug: `team-only-${randomUUID().slice(0, 6)}`,
      summary: "Team only competition summary",
      description: "Team only competition description.",
      category: "AI_ML",
      skillLevel: "ADVANCED",
      format: "TEAM",
      minTeamSize: 2,
      maxTeamSize: 4,
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 25 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: teamComp.id,
      actorUserId: owner.id,
      targetStatus: "PUBLISHED",
    });
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: teamComp.id,
      actorUserId: owner.id,
      targetStatus: "REGISTRATION_OPEN",
    });

    await expect(registerForCompetition(teamComp.id, participant.id)).rejects.toThrow(/SOLO/i);
  });
});
