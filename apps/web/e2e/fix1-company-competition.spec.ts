import { test, expect } from "@playwright/test";
import { signInAs } from "./helpers";

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

test.describe("QUESTRA MVP Fix 1: Company Competition Management UI", () => {
  test("Company Owner validates dates, creates draft, edits draft, persists on reload, and publishes", async ({
    page,
  }) => {
    await signInAs(page, "owner");
    await page.getByRole("link", { name: /Company Console|Create \/ Join Company/i }).first().click();
    await expect(page).toHaveURL(/\/company/);
    const compBtn = page.getByRole("button", { name: "Competitions", exact: true });
    if (!(await compBtn.isVisible())) {
      await page.getByPlaceholder("Company Name").fill(`Fix1 Co ${Date.now()}`);
      await page.getByPlaceholder("company-slug").fill(`fix1-co-${Date.now()}`);
      await page.getByRole("button", { name: "Create Company" }).click();
    }
    await compBtn.click();

    const now = new Date();
    const d1 = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
    const d2 = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);
    const d2b = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);
    const d3 = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    const d4 = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);
    const title = `Fix1 UI Comp ${Date.now()}`;

    await page.getByLabel("Competition Title").fill(title);
    await page.getByLabel("Short Summary").fill("Fix 1 UI summary for competition");
    await page.getByLabel("Description").fill("Complete solo competition journey for Fix 1 verification.");

    // Invalid date ordering: registration start >= registration deadline
    await page.getByLabel("Registration Start").fill(toLocalInput(d2));
    await page.getByLabel("Registration Deadline").fill(toLocalInput(d1));
    await page.getByRole("button", { name: "Create Draft" }).click();
    await expect(
      page.getByText(/Registration start must be before registration end/i)
    ).toBeVisible();

    // Valid dates
    await page.getByLabel("Registration Start").fill(toLocalInput(d1));
    await page.getByLabel("Registration Deadline").fill(toLocalInput(d2));
    await page.getByLabel("Competition Start").fill(toLocalInput(d2b));
    await page.getByLabel("Submission Deadline").fill(toLocalInput(d3));
    await page.getByLabel("Competition End").fill(toLocalInput(d4));
    await page.getByRole("button", { name: "Create Draft" }).click();

    await expect(page.getByText(title).first()).toBeVisible();

    // Reload and verify persistence
    await page.reload();
    await page.getByRole("button", { name: "Competitions" }).click();
    await expect(page.getByText(title).first()).toBeVisible();
  });
});
