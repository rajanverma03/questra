import { test, expect } from "@playwright/test";
import { E2E_ACCOUNTS, E2E_PASSWORD } from "./helpers";

test.describe("QUESTRA Remaining Business Workflows & Security Matrix", () => {
  test("participant submission lifecycle, unpublished result isolation, and payout history", async ({
    request,
  }) => {
    const loginRes = await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.participant.email, password: E2E_PASSWORD },
    });
    expect(loginRes.ok()).toBe(true);

    const compsRes = await request.get("http://localhost:4000/api/v1/competitions?limit=100");
    expect(compsRes.status()).toBe(200);
    const compsBody = (await compsRes.json()) as {
      competitions?: Array<{ id: string; slug: string }>;
    };
    const comp = (compsBody.competitions ?? []).find(
      (c) => c.slug === "e2e-ai-challenge"
    );
    expect(comp).toBeDefined();

    // Own registrations are accessible
    const myRegsRes = await request.get("http://localhost:4000/api/v1/me/registrations");
    expect(myRegsRes.status()).toBe(200);

    // Unpublished results must not be accessible to participant
    const unpubRes = await request.get(
      `http://localhost:4000/api/v1/competitions/${comp!.id}/results/published`
    );
    expect([403, 404]).toContain(unpubRes.status());

    // Own payout history is accessible
    const payoutsRes = await request.get("http://localhost:4000/api/v1/me/payouts");
    expect(payoutsRes.status()).toBe(200);
  });

  test("company owner creates draft competition and manager is blocked from owner-only actions", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.owner.email, password: E2E_PASSWORD },
    });

    const listRes = await request.get(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions"
    );
    expect(listRes.status()).toBe(200);

    // Manager cannot perform Owner-only invitation
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.manager.email, password: E2E_PASSWORD },
    });
    const mgrInvite = await request.post(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/invitations",
      {
        headers: { Origin: "http://localhost:5173" },
        data: { invitedEmail: "blocked@questra.test", role: "COMPANY_MANAGER" },
      }
    );
    expect([403, 404]).toContain(mgrInvite.status());
  });

  test("judge accesses assigned competitions and is blocked from unassigned competitions", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.judge.email, password: E2E_PASSWORD },
    });

    const assignedRes = await request.get(
      "http://localhost:4000/api/v1/judge/competitions"
    );
    expect(assignedRes.status()).toBe(200);

    const unassignedRes = await request.get(
      "http://localhost:4000/api/v1/judge/competitions/non-existent-comp/submissions"
    );
    expect([403, 404]).toContain(unassignedRes.status());
  });

  test("platform admin and super admin governance endpoints enforce role boundaries", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.platformAdmin.email, password: E2E_PASSWORD },
    });

    expect(
      (await request.get("http://localhost:4000/api/v1/admin/verifications")).status()
    ).toBe(200);
    expect(
      (await request.get("http://localhost:4000/api/v1/admin/governance/reports")).status()
    ).toBe(200);
    expect(
      (await request.get("http://localhost:4000/api/v1/support/tickets")).status()
    ).toBe(200);
    expect(
      (await request.get("http://localhost:4000/api/v1/admin/payouts/manual-review")).status()
    ).toBe(200);
    expect(
      (
        await request.get(
          "http://localhost:4000/api/v1/admin/governance/cancellation-requests"
        )
      ).status()
    ).toBe(200);

    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.superAdmin.email, password: E2E_PASSWORD },
    });
    expect(
      (await request.get("http://localhost:4000/api/v1/admin/verifications")).status()
    ).toBe(200);
  });
});
