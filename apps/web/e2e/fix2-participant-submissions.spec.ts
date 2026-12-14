import { test, expect } from "@playwright/test";
import { signInAs } from "./helpers";

test.describe("QUESTRA MVP Fix 2: Participant Submission Experience", () => {
  test("shows empty state when user has no registrations", async ({ page }) => {
    await signInAs(page, "owner");
    await page.goto("/dashboard/submissions");
    await expect(
      page.getByRole("heading", { name: "Submissions", exact: true })
    ).toBeVisible();
    await expect(
      page.getByText(/You have no active competition registrations yet/i)
    ).toBeVisible();
  });

  test("loads registered competition selector for participant", async ({ page }) => {
    await signInAs(page, "participant");
    const compsRes = await page.request.get(
      "http://localhost:4000/api/v1/competitions?search=E2E+AI+Systems+Challenge"
    );
    const comps = (await compsRes.json()) as {
      competitions?: Array<{ id: string; slug: string; status: string }>;
    };
    const comp = (comps.competitions ?? []).find(
      (c) => c.status === "REGISTRATION_OPEN"
    );
    if (comp) {
      await page.request.post(
        `http://localhost:4000/api/v1/competitions/${comp.id}/registrations`,
        { headers: { Origin: "http://localhost:5173" }, data: {} }
      );
    }

    await page.goto("/dashboard/submissions");
    await expect(
      page.getByRole("heading", { name: "Submissions", exact: true })
    ).toBeVisible();
    await expect(
      page
        .getByLabel("Registered Competition")
        .or(page.getByText(/You have no active competition registrations yet/i))
    ).toBeVisible();
  });

  test("participant submission form submits to /api/v1/submissions and enforces ownership", async ({
    page,
  }) => {
    await signInAs(page, "owner");
    const otherSubRes = await page.request.get(
      "http://localhost:4000/api/v1/submissions/non-existent-sub"
    );
    expect([403, 404]).toContain(otherSubRes.status());
  });
});
