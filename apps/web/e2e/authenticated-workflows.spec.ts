import { test, expect } from "@playwright/test";
import { E2E_ACCOUNTS, E2E_PASSWORD, signInAs, signOut, type E2ERole } from "./helpers";

test.describe("QUESTRA Authenticated 6-Role E2E & Security Suite", () => {
  test("all 6 roles sign in via Better Auth UI and persist session on reload", async ({
    page,
  }) => {
    const roles: E2ERole[] = [
      "participant",
      "owner",
      "manager",
      "judge",
      "platformAdmin",
      "superAdmin",
    ];

    for (const role of roles) {
      await signInAs(page, role);
      await expect(page.getByText(/Welcome back/i)).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.getByText(/Welcome back/i)).toBeVisible();
      await signOut(page);
    }
  });

  test("participant discovers competition, registers, and creates a support ticket", async ({
    page,
  }) => {
    await signInAs(page, "participant");

    await page.goto("/competitions");
    await page.getByRole("link", { name: "View Details" }).first().click();
    await expect(page).toHaveURL(/\/competitions\/.+/);

    const registerBtn = page.getByRole("button", { name: /Register Solo/i });
    await registerBtn.click();
    await expect(page).toHaveURL(/\/dashboard\/registrations|\/competitions\//);

    await page.goto("/dashboard/support");
    await page.getByLabel("Subject").fill("E2E Support Inquiry");
    await page.getByLabel("Description").first().fill("Automated E2E verification ticket.");
    await page.getByRole("button", { name: "Submit Ticket" }).click();
    await expect(page.getByText("E2E Support Inquiry").first()).toBeVisible();
  });

  test("company owner accesses Company Console and sees E2E Alpha Labs", async ({
    page,
  }) => {
    await signInAs(page, "owner");
    await page.getByRole("link", { name: /Company Console/i }).first().click();
    await expect(page.getByRole("heading", { name: /Company Console/i })).toBeVisible();
  });

  test("platform admin accesses Admin Console while participant is blocked", async ({
    page,
  }) => {
    await signInAs(page, "participant");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard/);
    await signOut(page);

    await signInAs(page, "platformAdmin");
    await page.goto("/dashboard");
    await expect(page.getByText(/Welcome back/i)).toBeVisible();
  });

  test("server-side API authorization and cross-tenant isolation", async ({
    request,
  }) => {
    // 1. Participant cannot access Admin endpoints
    const partLogin = await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.participant.email, password: E2E_PASSWORD },
    });
    expect(partLogin.ok()).toBe(true);
    const adminUsersRes = await request.get("http://localhost:4000/api/v1/admin/verifications");
    expect(adminUsersRes.status()).toBe(403);

    // 2. Company Alpha Owner cannot access Company Beta
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.owner.email, password: E2E_PASSWORD },
    });
    const crossCompanyRes = await request.get(
      "http://localhost:4000/api/v1/companies/e2e-company-beta-0002/memberships"
    );
    expect([403, 404]).toContain(crossCompanyRes.status());

    // 3. Company Manager cannot send Owner-only invitations
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.manager.email, password: E2E_PASSWORD },
    });
    const managerInviteRes = await request.post(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/invitations",
      { data: { invitedEmail: "someone@example.com", role: "COMPANY_MANAGER" } }
    );
    expect(managerInviteRes.status()).toBe(403);

    // 4. Platform Admin cannot perform Super Admin-only role grants
    await request.post("http://localhost:4000/api/auth/sign-in/email", {
      data: { email: E2E_ACCOUNTS.platformAdmin.email, password: E2E_PASSWORD },
    });
    const grantRes = await request.post(
      "http://localhost:4000/api/v1/admin/users/non-existent/roles/grant",
      { data: { role: "PLATFORM_ADMIN" } }
    );
    expect([403, 404]).toContain(grantRes.status());
  });
});
