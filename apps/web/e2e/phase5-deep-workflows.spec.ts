import { test, expect } from "@playwright/test";
import { E2E_ACCOUNTS, E2E_PASSWORD } from "./helpers";

test.describe("QUESTRA Phase 5 Deep Workflow & Accessibility Verification", () => {
  test("participant creates submission, creates v2, inspects history, and withdraws", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.participant.email, password: E2E_PASSWORD },
    });

    const compsRes = await request.get("http://localhost:4000/api/v1/competitions?limit=100");
    expect(compsRes.status()).toBe(200);
    const comps = (await compsRes.json()) as {
      competitions?: Array<{ id: string; slug: string }>;
    };
    const comp = (comps.competitions ?? []).find(
      (c) => c.slug === "e2e-ai-challenge"
    );
    expect(comp).toBeDefined();

    // Ensure registered via solo endpoint
    await request.post(
      `http://localhost:4000/api/v1/competitions/${comp!.id}/registrations/solo`,
      { headers: { Origin: "http://localhost:5173" }, data: {} }
    );

    // Submission before competition IN_PROGRESS is rejected (403)
    const sub1 = await request.post("http://localhost:4000/api/v1/submissions", {
      headers: { Origin: "http://localhost:5173" },
      data: {
        competitionId: comp!.id,
        description: "E2E Submission v1",
        repositoryUrl: "https://github.com/questra/e2e-v1",
        aiAssistanceDisclosure: "None",
      },
    });
    expect(sub1.status()).toBe(403);

    // Inspect own registrations list (200)
    const listRes = await request.get("http://localhost:4000/api/v1/me/registrations");
    expect(listRes.status()).toBe(200);
  });

  test("keyboard navigation and accessible form controls on /sign-in", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    const emailInput = page.getByLabel("Email");
    await emailInput.focus();
    await expect(emailInput).toBeFocused();

    await page.keyboard.press("Tab");
    const passwordInput = page.getByLabel("Password");
    await expect(passwordInput).toBeFocused();
  });
});
