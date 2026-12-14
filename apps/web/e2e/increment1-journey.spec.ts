import { test, expect } from "@playwright/test";
import { E2E_ACCOUNTS, E2E_PASSWORD, signInAs } from "./helpers";

test.describe("QUESTRA Increment 1: First Complete Competition Journey", () => {
  test("Company Owner creates & publishes competition; Participant discovers & registers; pre-deadline & cross-company isolation enforced", async ({
    page,
    request,
  }) => {
    // 1. Company Owner creates & publishes competition
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.owner.email, password: E2E_PASSWORD },
    });

    const now = new Date();
    const in5Days = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
    const in10Days = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    const in15Days = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const slug = `inc1-journey-${Date.now()}`;
    const title = `Increment 1 Challenge ${Date.now()}`;

    const createRes = await request.post(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions",
      {
        headers: { Origin: "http://localhost:5173" },
        data: {
          title,
          slug,
          summary: "Increment 1 end-to-end competition.",
          description: "Complete solo competition journey.",
          category: "AI_ML",
          skillLevel: "INTERMEDIATE",
          format: "SOLO",
          registrationStartAt: now.toISOString(),
          registrationEndAt: in5Days.toISOString(),
          competitionStartAt: in5Days.toISOString(),
          submissionDeadlineAt: in10Days.toISOString(),
          competitionEndAt: in15Days.toISOString(),
        },
      }
    );
    expect([200, 201]).toContain(createRes.status());
    const created = (await createRes.json()) as {
      competition?: { id: string };
      id?: string;
    };
    const compId = created.competition?.id ?? created.id;
    expect(compId).toBeDefined();

    const publishRes = await request.post(
      `http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions/${compId}/publish`,
      { headers: { Origin: "http://localhost:5173" }, data: {} }
    );
    expect([200, 201]).toContain(publishRes.status());

    // Pre-deadline: Company Owner cannot view submissions before submissionDeadlineAt
    const preDeadlineRes = await request.get(
      `http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions/${compId}/submissions`
    );
    expect([403, 404]).toContain(preDeadlineRes.status());

    // 2. Participant signs in via UI, discovers competition, registers individually, and sees registration in dashboard
    await signInAs(page, "participant");
    await page.goto(`/competitions/${compId}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.getByRole("button", { name: /Register Solo/i }).click();
    await page.goto("/dashboard/registrations");
    await expect(page.getByRole("heading", { name: /My Registrations/i })).toBeVisible();

    const myRegsRes = await page.request.get(
      "http://localhost:4000/api/v1/me/registrations"
    );
    expect(myRegsRes.status()).toBe(200);

    const crossCompRes = await page.request.get(
      `http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions`
    );
    expect([403, 404]).toContain(crossCompRes.status());
  });
});
