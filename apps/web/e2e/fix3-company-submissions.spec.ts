import { test, expect } from "@playwright/test";
import { signInAs } from "./helpers";

test.describe("QUESTRA MVP Fix 3: Company Submission Viewer", () => {
  test("Company Owner sees post-deadline submissions section and pre-deadline lock alert", async ({
    page,
  }) => {
    await signInAs(page, "owner");
    await page.getByRole("link", { name: /Company Console/i }).first().click();
    await expect(page).toHaveURL(/\/company/);
    await page.getByRole("button", { name: "Competitions", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: /Competition Submissions \(Post-Deadline\)/i })
    ).toBeVisible();
    await page.getByRole("button", { name: "Load Submissions" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("unauthorized user cannot access company submissions endpoint", async ({
    page,
  }) => {
    await signInAs(page, "participant");
    const res = await page.request.get(
      "http://localhost:4000/api/v1/companies/e2e-company-alpha-0001/competitions/non-existent/submissions"
    );
    expect([403, 404]).toContain(res.status());
  });
});
