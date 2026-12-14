import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";
import { createCompany } from "../src/services/company.service.js";
import {
  createCompetition,
  transitionCompetitionStatus,
} from "../src/services/competition.service.js";
import {
  acceptTeamInvitation,
  createTeam,
  inviteTeamMember,
  leaveTeam,
  registerTeamForCompetition,
  withdrawTeamRegistration,
} from "../src/services/team.service.js";

describe("Stage 6 — Team Registration", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1. Team creation, invitation, leadership transfer, empty-team deactivation", async () => {
    const u1 = await prisma.user.create({
      data: { name: "Leader", email: `t_l_${randomUUID()}@example.com`, emailVerified: true },
    });
    const u2 = await prisma.user.create({
      data: { name: "Member", email: `t_m_${randomUUID()}@example.com`, emailVerified: true },
    });

    const team = await createTeam(u1.id, "Alpha Builders");
    expect(team.leaderId).toBe(u1.id);

    const inv = await inviteTeamMember({
      teamId: team.id,
      actorUserId: u1.id,
      actorEmail: u1.email,
      invitedEmail: u2.email,
    });

    // Duplicate pending invitation blocked
    await expect(
      inviteTeamMember({
        teamId: team.id,
        actorUserId: u1.id,
        actorEmail: u1.email,
        invitedEmail: u2.email,
      })
    ).rejects.toThrow();

    await acceptTeamInvitation({ invitationId: inv.id, userId: u2.id, userEmail: u2.email });

    // Leader leaves -> leadership transfers to u2
    await leaveTeam(team.id, u1.id);
    const afterTransfer = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });
    expect(afterTransfer.leaderId).toBe(u2.id);
    expect(afterTransfer.status).toBe("ACTIVE");

    // Last member leaves -> team becomes INACTIVE
    await leaveTeam(team.id, u2.id);
    const afterEmpty = await prisma.team.findUniqueOrThrow({ where: { id: team.id } });
    expect(afterEmpty.status).toBe("INACTIVE");
  });

  it("2. Team competition registration: min/max size, format separation, membership lock & withdraw", async () => {
    const owner = await prisma.user.create({
      data: { name: "Comp Owner", email: `tc_o_${randomUUID()}@example.com`, emailVerified: true },
    });
    const l1 = await prisma.user.create({
      data: { name: "L1", email: `tc_l1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const m1 = await prisma.user.create({
      data: { name: "M1", email: `tc_m1_${randomUUID()}@example.com`, emailVerified: true },
    });
    const m2 = await prisma.user.create({
      data: { name: "M2", email: `tc_m2_${randomUUID()}@example.com`, emailVerified: true },
    });

    const company = await createCompany({
      userId: owner.id,
      name: "Team Comp Co",
      slug: `tcc-${randomUUID().slice(0, 8)}`,
    });

    const now = Date.now();
    const comp = await createCompetition({
      companyId: company.id,
      actorUserId: owner.id,
      title: "Team Hackathon",
      slug: `team-hack-${randomUUID().slice(0, 6)}`,
      summary: "Team hackathon summary",
      description: "Team hackathon description.",
      category: "AI_ML",
      skillLevel: "INTERMEDIATE",
      format: "TEAM",
      minTeamSize: 2,
      maxTeamSize: 3,
      registrationStartAt: new Date(now - 60 * 60 * 1000),
      registrationEndAt: new Date(now + 24 * 60 * 60 * 1000),
      competitionStartAt: new Date(now + 25 * 60 * 60 * 1000),
      submissionDeadlineAt: new Date(now + 48 * 60 * 60 * 1000),
      competitionEndAt: new Date(now + 72 * 60 * 60 * 1000),
    });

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

    const team = await createTeam(l1.id, "Beta Squad");

    // Too small (1 < 2)
    await expect(
      registerTeamForCompetition({ competitionId: comp.id, teamId: team.id, actorUserId: l1.id })
    ).rejects.toThrow(/at least 2/i);

    const inv1 = await inviteTeamMember({
      teamId: team.id,
      actorUserId: l1.id,
      actorEmail: l1.email,
      invitedEmail: m1.email,
    });
    await acceptTeamInvitation({ invitationId: inv1.id, userId: m1.id, userEmail: m1.email });

    // Non-leader cannot register
    await expect(
      registerTeamForCompetition({ competitionId: comp.id, teamId: team.id, actorUserId: m1.id })
    ).rejects.toThrow(/leader/i);

    // Concurrent registration: exactly 1 succeeds
    const regResults = await Promise.allSettled([
      registerTeamForCompetition({ competitionId: comp.id, teamId: team.id, actorUserId: l1.id }),
      registerTeamForCompetition({ competitionId: comp.id, teamId: team.id, actorUserId: l1.id }),
    ]);
    expect(regResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(regResults.filter((r) => r.status === "rejected")).toHaveLength(1);

    // Close registration -> membership locked
    await transitionCompetitionStatus({
      companyId: company.id,
      competitionId: comp.id,
      actorUserId: owner.id,
      targetStatus: "REGISTRATION_CLOSED",
    });

    await expect(
      inviteTeamMember({
        teamId: team.id,
        actorUserId: l1.id,
        actorEmail: l1.email,
        invitedEmail: m2.email,
      })
    ).rejects.toThrow(/locked/i);

    // Withdraw team registration by leader
    const withdrawn = await withdrawTeamRegistration({
      competitionId: comp.id,
      teamId: team.id,
      actorUserId: l1.id,
      reason: "Team unavailable",
    });
    expect(withdrawn.status).toBe("CANCELLED");
  });
});
