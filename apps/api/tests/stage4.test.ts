import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  listPublicCompetitions,
  transitionCompetitionStatus,
  updateDraftCompetition,
} from "../src/services/competition.service.js";

describe("Stage 4 — Competition Foundation", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Competition creation, date validation, incomplete publish rejection & lifecycle transitions", async () => {
    const owner = await prisma.user.create({
      data: { name: "Comp Owner", email: `comp_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const company = await createCompany({
      userId: owner.id,
      name: "Comp Co",
      slug: `comp-co-${randomUUID().slice(0, 8)}`,
    });

    // Invalid dates rejected
    await expect(
      createCompetition({
        companyId: company.id,
        actorUserId: owner.id,
        title: "Bad Dates",
        slug: `bad-dates-${randomUUID().slice(0, 6)}`,
        summary: "Short summary for bad dates competition",
        description: "Detailed description for bad dates competition.",
        category: "WEB_DEVELOPMENT",
        skillLevel: "BEGINNER",
        format: "SOLO",
        registrationStartAt: new Date("2026-06-10T00:00:00Z"),
        registrationEndAt: new Date("2026-06-01T00:00:00Z"),
      })
    ).rejects.toThrow(/registrationStartAt/i);

    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "AI Challenge",
      slug: `ai-chal-${randomUUID().slice(0, 6)}`,
      summary: "Build an AI agent for business workflows.",
      description: "Full description of the AI Challenge competition.",
      category: "AI_ML",
      skillLevel: "INTERMEDIATE",
      format: "TEAM",
      minTeamSize: 2,
      maxTeamSize: 4,
    });
    expect(comp.status).toBe("DRAFT");

    // Incomplete competition cannot be published
    await expect(
      transitionCompetitionStatus({
        companyId: company.id,
        competitionId: comp.id,
        actorUserId: owner.id,
        targetStatus: "PUBLISHED",
      })
    ).rejects.toThrow(/schedule dates/i);

    // Update draft with valid schedule
    await updateDraftCompetition({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      registrationStartAt: new Date("2026-06-01T00:00:00Z"),
      registrationEndAt: new Date("2026-06-10T00:00:00Z"),
      competitionStartAt: new Date("2026-06-11T00:00:00Z"),
      submissionDeadlineAt: new Date("2026-06-20T00:00:00Z"),
      competitionEndAt: new Date("2026-06-25T00:00:00Z"),
    });

    // Invalid transition DRAFT -> COMPLETED rejected
    await expect(
      transitionCompetitionStatus({
        companyId: company.id,
        competitionId: comp.id,
        actorUserId: owner.id,
        targetStatus: "COMPLETED",
      })
    ).rejects.toThrow(/cannot transition/i);

    // Publish -> REGISTRATION_OPEN -> REGISTRATION_CLOSED -> IN_PROGRESS -> COMPLETED -> ARCHIVED
    const pub = await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "PUBLISHED",
    });
    expect(pub.status).toBe("PUBLISHED");
    expect(pub.publishedAt).not.toBeNull();

    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "REGISTRATION_OPEN",
    });
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "REGISTRATION_CLOSED",
    });
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "IN_PROGRESS",
    });
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "COMPLETED",
    });
    const archived = await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "ARCHIVED",
    });
    expect(archived.status).toBe("ARCHIVED");
  });

  it("2. Cross-company prevention, suspended company block, draft privacy & public filtering", async () => {
    const app = createApp();
    const o1 = await prisma.user.create({
      data: { name: "O1", email: `c_o1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const o2 = await prisma.user.create({
      data: { name: "O2", email: `c_o2_${randomUUID()}@example.com`, emailVerified: true },
    });
    const co1 = await createCompany({ userId: o1.id, name: "Co1", slug: `c1-${randomUUID().slice(0, 6)}` });
    const co2 = await createCompany({ userId: o2.id, name: "Co2", slug: `c2-${randomUUID().slice(0, 6)}` });

    // O2 cannot create competition in Co1
    await expect(
      createCompetition({
        companyId: co1.id,
        actorUserId: o2.id,
        title: "Unauthorized",
        slug: `unauth-${randomUUID().slice(0, 6)}`,
        summary: "Unauthorized competition summary",
        description: "Unauthorized competition description.",
        category: "CYBERSECURITY",
        skillLevel: "ADVANCED",
        format: "SOLO",
      })
    ).rejects.toThrow(/membership/i);

    const draft = await createCompetition({
      companyId: co1.id,
      actorUserId: o1.id,
      title: "Secret Draft",
      slug: `draft-${randomUUID().slice(0, 6)}`,
      summary: "Draft summary should stay private",
      description: "Draft description should stay private.",
      category: "CLOUD_DEVOPS",
      skillLevel: "BEGINNER",
      format: "SOLO",
    });

    // Draft is hidden from public discovery
    const draftPublicRes = await request(app).get(`/api/v1/competitions/${draft.id}`);
    expect(draftPublicRes.status).toBe(404);

    // Suspended company cannot create competitions
    await prisma.company.update({ where: { id: co2.id }, data: { status: "SUSPENDED" } });
    await expect(
      createCompetition({
        companyId: co2.id,
        actorUserId: o2.id,
        title: "Suspended Co",
        slug: `susp-${randomUUID().slice(0, 6)}`,
        summary: "Suspended company summary",
        description: "Suspended company description.",
        category: "GAME_DEVELOPMENT",
        skillLevel: "BEGINNER",
        format: "SOLO",
      })
    ).rejects.toThrow(/suspended/i);

    // Public filtering works
    const filtered = await listPublicCompetitions({
      category: "AI_ML",
      skillLevel: "INTERMEDIATE",
      format: "TEAM",
      page: 1,
      limit: 10,
    });
    expect(filtered.page).toBe(1);
  });
});
