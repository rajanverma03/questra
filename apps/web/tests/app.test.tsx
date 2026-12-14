import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { App } from "../src/app/App";

function mockAuthenticatedSession(roles: string[] = ["PARTICIPANT"]) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/auth/get-session")) {
      return new Response(
        JSON.stringify({
          user: { id: "user-1", email: "builder@questra.dev", name: "Builder" },
        }),
        { status: 200 }
      );
    }
    if (url.includes("/api/v1/me")) {
      return new Response(
        JSON.stringify({
          platformRoles: roles,
          companyMemberships: [
            {
              id: "mem-1",
              companyId: "comp-1",
              role: "COMPANY_OWNER",
              status: "ACTIVE",
              company: { id: "comp-1", name: "Acme Labs", slug: "acme-labs" },
            },
          ],
          judgeAssignments: [
            { id: "ja-1", competitionId: "c-1", status: "ACTIVE" },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/api/v1/judge/competitions")) {
      return new Response(
        JSON.stringify({
          assignments: [
            {
              id: "ja-1",
              competitionId: "c-1",
              status: "ACTIVE",
              competition: { title: "AI Systems Challenge", status: "IN_PROGRESS" },
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("/api/v1/competitions")) {
      return new Response(
        JSON.stringify({
          competitions: [
            {
              id: "comp-1",
              title: "AI Systems Challenge",
              slug: "ai-systems-challenge",
              shortSummary: "Build a reliable AI workflow.",
              skillLevel: "INTERMEDIATE",
              format: "SOLO",
              status: "REGISTRATION_OPEN",
            },
          ],
          pagination: { totalPages: 1 },
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

describe("QUESTRA Frontend App", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("renders landing page with QUESTRA branding and free participation message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(null), { status: 200 })
    );

    render(<App />);

    expect(screen.getAllByText(/QUESTRA by Business Labs/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Explore Competitions/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Free Participation/i)).toBeInTheDocument();
  });

  it("redirects unauthenticated users from /dashboard to /sign-in", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(null), { status: 200 })
    );
    window.history.pushState({}, "", "/dashboard");

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to QUESTRA/i)).toBeInTheDocument();
    });
  });

  it("loads and renders public competitions from /api/v1/competitions", async () => {
    mockAuthenticatedSession();
    window.history.pushState({}, "", "/competitions");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("AI Systems Challenge")).toBeInTheDocument();
    });
  });

  it("blocks non-admin users from /admin and redirects to /dashboard", async () => {
    mockAuthenticatedSession(["PARTICIPANT"]);
    window.history.pushState({}, "", "/admin");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Welcome back/i)).toBeInTheDocument();
    });
  });

  it("renders Platform Admin Console for PLATFORM_ADMIN users", async () => {
    mockAuthenticatedSession(["PLATFORM_ADMIN"]);
    window.history.pushState({}, "", "/admin");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Platform Admin Console/i)).toBeInTheDocument();
    });
  });

  it("renders Judge Portal with evaluation form for assigned judges", async () => {
    mockAuthenticatedSession(["PARTICIPANT"]);
    window.history.pushState({}, "", "/judge");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Judge Portal/i })).toBeInTheDocument();
      expect(screen.getByText(/Assigned Submissions/i)).toBeInTheDocument();
    });
  });

  it("renders Company Console for active company members", async () => {
    mockAuthenticatedSession(["PARTICIPANT"]);
    window.history.pushState({}, "", "/company");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Company Console/i })).toBeInTheDocument();
      expect(screen.getByText(/Submit Company Verification/i)).toBeInTheDocument();
    });
  });

  it("renders Participant Submissions and Reports & Support pages", async () => {
    mockAuthenticatedSession(["PARTICIPANT"]);
    window.history.pushState({}, "", "/dashboard/support");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Reports & Support/i })).toBeInTheDocument();
      expect(screen.getByText(/Submit a Report/i)).toBeInTheDocument();
    });
  });

  it("allows switching to Results tab in Company Console and shows prize allocation", async () => {
    mockAuthenticatedSession(["PARTICIPANT"]);
    window.history.pushState({}, "", "/company");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Company Console/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Results" }));

    await waitFor(() => {
      expect(screen.getByText(/Results Preparation & Approval/i)).toBeInTheDocument();
    });
  });

  it("allows switching to Recovery tab in Admin Console", async () => {
    mockAuthenticatedSession(["PLATFORM_ADMIN"]);
    window.history.pushState({}, "", "/admin");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Platform Admin Console/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Recovery" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Ownership Recovery Requests/i })).toBeInTheDocument();
    });
  });
});
