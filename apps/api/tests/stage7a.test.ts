import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  transitionCompetitionStatus,
} from "../src/services/competition.service.js";
import { registerForCompetition } from "../src/services/registration.service.js";
import {
  createSubmission,
  createSubmissionVersion,
  withdrawSubmission,
} from "../src/services/submission.service.js";
import {
  acceptTeamInvitation,
  createTeam,
  inviteTeamMember,
  registerTeamForCompetition,
} from "../src/services/team.service.js";

describe("Stage 7a — Submission System", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Solo submission, version immutability, concurrent versions & withdrawal", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `sub_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const participant = await prisma.user.create({
      data: { name: "Part", email: `sub_p_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Sub Co",
      slug: `sub-co-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Solo Sub Comp",
      slug: `solo-sub-${randomUUID().slice(0, 6)}`,
      summary: "Solo submission competition summary",
      description: "Solo submission competition description.",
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
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_CLOSED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "IN_PROGRESS" });

    const { submission, version: v1 } = await createSubmission({
      competitionId: comp.id,
      userId: participant.id,
      description: "Initial v1 submission description.",
      repositoryUrl: "https://github.com/example/repo",
    });
    expect(v1.versionNumber).toBe(1);

    // Version is immutable at DB level
    await expect(
      prisma.$executeRaw`UPDATE submission_versions SET description = 'tampered' WHERE id = ${v1.id}`
    ).rejects.toThrow();

    // Concurrent version creation produces v2 and v3 cleanly
    const [v2Res, v3Res] = await Promise.all([
      createSubmissionVersion({ submissionId: submission.id, userId: participant.id, description: "Concurrent v2 description." }),
      createSubmissionVersion({ submissionId: submission.id, userId: participant.id, description: "Concurrent v3 description." }),
    ]);
    expect([v2Res.versionNumber, v3Res.versionNumber].sort()).toEqual([2, 3]);

    const withdrawn = await withdrawSubmission({
      submissionId: submission.id,
      userId: participant.id,
      reason: "Withdrawing entry",
    });
    expect(withdrawn.status).toBe("WITHDRAWN");
  });

  it("2. Team submission: member can add version, only leader can withdraw", async () => {
    const owner = await prisma.user.create({
      data: { name: "Owner", email: `tsub_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const leader = await prisma.user.create({
      data: { name: "Leader", email: `tsub_l_${randomUUID()}@example.com`, emailVerified: true },
    });
    const member = await prisma.user.create({
      data: { name: "Member", email: `tsub_m_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Team Sub Co",
      slug: `tsub-co-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Team Sub Comp",
      slug: `team-sub-${randomUUID().slice(0, 6)}`,
      summary: "Team submission competition summary",
      description: "Team submission competition description.",
      category: "AI_ML",
      skillLevel: "INTERMEDIATE",
      format: "TEAM",
      minTeamSize: 2,
      maxTeamSize: 4,
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 24 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "PUBLISHED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_OPEN" });

    const team = await createTeam(leader.id, "Sub Squad");
    const inv = await inviteTeamMember({ teamId: team.id, actorUserId: leader.id, actorEmail: leader.email, invitedEmail: member.email });
    await acceptTeamInvitation({ invitationId: inv.id, userId: member.id, userEmail: member.email });
    await registerTeamForCompetition({ competitionId: comp.id, teamId: team.id, actorUserId: leader.id });

    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "REGISTRATION_CLOSED" });
    await transitionCompetitionStatus({ companyId: company.id, competitionId: comp.id, actorUserId: owner.id, targetStatus: "IN_PROGRESS" });

    const { submission } = await createSubmission({
      competitionId: comp.id,
      userId: member.id,
      description: "Team v1 by member.",
    });

    // Non-leader member cannot withdraw
    await expect(
      withdrawSubmission({ submissionId: submission.id, userId: member.id })
    ).rejects.toThrow(/leader/i);

    // Leader withdraws
    const withdrawn = await withdrawSubmission({ submissionId: submission.id, userId: leader.id });
    expect(withdrawn.status).toBe("WITHDRAWN");
  });
});
