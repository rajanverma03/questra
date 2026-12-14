import { test, expect } from "@playwright/test";

test.describe("QUESTRA Critical E2E & Security Flows", () => {
  test("public landing page, navigation, theme toggle, and competitions discovery with live API", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Build\. Compete\./i })
    ).toBeVisible();

    const themeBtn = page.getByRole("button", { name: /Switch to dark mode/i });
    await themeBtn.click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByRole("link", { name: "Competitions" }).first().click();
    await expect(page).toHaveURL(/\/competitions/);
    await expect(
      page.getByRole("heading", { name: /Discover Competitions/i })
    ).toBeVisible();

    await page.getByRole("link", { name: "How It Works" }).first().click();
    await expect(page).toHaveURL(/\/how-it-works/);
    await expect(
      page.getByRole("heading", { name: /How QUESTRA Works/i })
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("unauthenticated access to protected routes redirects to /sign-in", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(
      page.getByRole("heading", { name: /Sign in to QUESTRA/i })
    ).toBeVisible();

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("sign-up form validates password length client-side", async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full Name").fill("Test Builder");
    await page.getByLabel("Email").fill("test-builder@example.com");
    await page.getByLabel("Password").fill("short");
    const isTooShort = await page
      .locator('input[name="password"]')
      .evaluate((el: HTMLInputElement) => el.validity.tooShort);
    expect(isTooShort).toBe(true);
  });

  test("server-side authorization rejects unauthenticated API requests", async ({
    request,
  }) => {
    const protectedEndpoints = [
      "/api/v1/me",
      "/api/v1/admin/users",
      "/api/v1/judge/competitions",
      "/api/v1/me/registrations",
      "/api/v1/me/payouts",
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await request.get(`http://localhost:4000${endpoint}`);
      expect(res.status()).toBe(401);
    }

    const healthRes = await request.get("http://localhost:4000/api/v1/health");
    expect(healthRes.status()).toBe(200);

    const publicCompsRes = await request.get(
      "http://localhost:4000/api/v1/competitions"
    );
    expect(publicCompsRes.status()).toBe(200);
  });
});
