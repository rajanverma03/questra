import { test, expect } from "@playwright/test";
import { E2E_ACCOUNTS, E2E_PASSWORD } from "./helpers";

test.describe("QUESTRA Phase 5 Acceptance, Responsive & Security Suite", () => {
  test("responsive layouts have no horizontal overflow on mobile, tablet, and desktop", async ({
    page,
  }) => {
    const viewports = [
      { name: "mobile", width: 375, height: 812 },
      { name: "tablet", width: 768, height: 1024 },
      { name: "desktop", width: 1280, height: 800 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Overflow detected at ${vp.name}`).toBe(false);
    }
  });

  test("draft competitions are excluded from public discovery", async ({
    request,
  }) => {
    const res = await request.get("http://localhost:4000/api/v1/competitions?limit=100");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as {
      competitions?: Array<{ slug: string; status: string }>;
    };
    const slugs = (body.competitions ?? []).map((c) => c.slug);
    expect(slugs).toContain("e2e-ai-challenge");
    expect(slugs).not.toContain("e2e-draft-challenge");
  });

  test("CSRF origin protection rejects untrusted Origin on state-changing requests", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.participant.email, password: E2E_PASSWORD },
    });

    const csrfRes = await request.post(
      "http://localhost:4000/api/v1/support/tickets",
      {
        headers: { Origin: "https://evil.example" },
        data: { subject: "CSRF Test", category: "GENERAL", description: "Blocked" },
      }
    );
    expect(csrfRes.status()).toBe(403);
  });

  test("participant cannot access company-private endpoints", async ({
    request,
  }) => {
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.participant.email, password: E2E_PASSWORD },
    });

    const res = await request.get(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions"
    );
    expect([403, 404]).toContain(res.status());
  });
});
