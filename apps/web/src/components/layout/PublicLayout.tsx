import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Moon, Sun, Menu, X } from "lucide-react";
import { useState } from "react";
import { useTheme } from "../../app/ThemeContext";
import { useAuth } from "../../app/AuthContext";
import { Button } from "../ui/Button";

export function PublicLayout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-40 border-b border-[var(--border-default)] bg-[var(--bg-card)]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/LOGO.png" alt="QUESTRA logo" className="h-8 w-8 rounded-md object-contain" />
            <div className="flex flex-col">
              <span className="font-heading text-base font-bold leading-none tracking-tight">
                QUESTRA
              </span>
              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                by Business Labs
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
            <NavLink
              to="/competitions"
              className={({ isActive }) =>
                `text-sm font-medium transition-colors ${
                  isActive
                    ? "text-[var(--text-primary)] underline decoration-[var(--brand-primary)] decoration-2 underline-offset-4"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`
              }
            >
              Competitions
            </NavLink>
            <NavLink
              to="/how-it-works"
              className={({ isActive }) =>
                `text-sm font-medium transition-colors ${
                  isActive
                    ? "text-[var(--text-primary)] underline decoration-[var(--brand-primary)] decoration-2 underline-offset-4"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`
              }
            >
              How It Works
            </NavLink>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              className="rounded-lg border border-[var(--border-default)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            {isAuthenticated ? (
              <>
                <span className="text-xs text-[var(--text-muted)]">{user?.email}</span>
                <Link to="/dashboard">
                  <Button size="sm">Dashboard</Button>
                </Link>
                <Button size="sm" variant="outline" onClick={handleSignOut}>
                  Sign Out
                </Button>
              </>
            ) : (
              <>
                <Link to="/sign-in">
                  <Button size="sm" variant="ghost">
                    Sign In
                  </Button>
                </Link>
                <Link to="/sign-up">
                  <Button size="sm">Get Started</Button>
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
            className="rounded-lg border border-[var(--border-default)] p-2 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-[var(--border-default)] bg-[var(--bg-card)] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              <Link
                to="/competitions"
                onClick={() => setMobileOpen(false)}
                className="text-sm font-medium"
              >
                Competitions
              </Link>
              <Link
                to="/how-it-works"
                onClick={() => setMobileOpen(false)}
                className="text-sm font-medium"
              >
                How It Works
              </Link>
              <div className="flex items-center gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={toggleTheme}>
                  {theme === "light" ? "Dark Mode" : "Light Mode"}
                </Button>
                {isAuthenticated ? (
                  <Link to="/dashboard" onClick={() => setMobileOpen(false)}>
                    <Button size="sm">Dashboard</Button>
                  </Link>
                ) : (
                  <Link to="/sign-in" onClick={() => setMobileOpen(false)}>
                    <Button size="sm">Sign In</Button>
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-card)] py-10">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <img src="/LOGO.png" alt="QUESTRA" className="h-7 w-7 rounded object-contain" />
            <div>
              <p className="font-heading text-sm font-bold">QUESTRA by Business Labs</p>
              <p className="text-xs text-[var(--text-muted)]">
                Build. Compete. Get Recognized.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-6 text-xs text-[var(--text-secondary)]">
            <Link to="/competitions" className="hover:text-[var(--text-primary)]">
              Explore Competitions
            </Link>
            <Link to="/how-it-works" className="hover:text-[var(--text-primary)]">
              How It Works
            </Link>
            <Link to="/sign-up" className="hover:text-[var(--text-primary)]">
              Join Free
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
