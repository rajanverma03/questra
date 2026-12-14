import { expect, type Page } from "@playwright/test";

export type E2ERole =
  | "participant"
  | "owner"
  | "manager"
  | "judge"
  | "platformAdmin"
  | "superAdmin";

export const E2E_ACCOUNTS: Record<E2ERole, { email: string }> = {
  participant: { email: "e2e-participant@questra.test" },
  owner: { email: "e2e-owner@questra.test" },
  manager: { email: "e2e-manager@questra.test" },
  judge: { email: "e2e-judge@questra.test" },
  platformAdmin: { email: "e2e-admin@questra.test" },
  superAdmin: { email: "e2e-superadmin@questra.test" },
};

export const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "QuestraE2E!2026";

export async function signInAs(page: Page, role: E2ERole): Promise<void> {
  const { email } = E2E_ACCOUNTS[role];
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(E2E_PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function signOut(page: Page): Promise<void> {
  const signOutBtn = page.getByRole("button", { name: /Sign Out/i });
  await signOutBtn.click();
  await expect(page).toHaveURL(/\/sign-in|\//);
}
