import { useState, type ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Compass,
  ClipboardList,
  Users,
  FileCode2,
  Award,
  Scale,
  Wallet,
  Bell,
  UserCircle,
  Flag,
  Building2,
  Gavel,
  ShieldCheck,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "../../app/AuthContext";
import { useTheme } from "../../app/ThemeContext";
import { Badge } from "../ui/Badge";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, isPlatformAdmin, hasCompanyAccess, hasJudgeAccess, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const participantItems: NavItem[] = [
    { to: "/dashboard", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
    { to: "/competitions", label: "Discover", icon: <Compass className="h-4 w-4" /> },
    { to: "/dashboard/registrations", label: "My Registrations", icon: <ClipboardList className="h-4 w-4" /> },
    { to: "/dashboard/teams", label: "Teams & Invites", icon: <Users className="h-4 w-4" /> },
    { to: "/dashboard/submissions", label: "Submissions", icon: <FileCode2 className="h-4 w-4" /> },
    { to: "/dashboard/results", label: "Results & Feedback", icon: <Award className="h-4 w-4" /> },
    { to: "/dashboard/appeals", label: "Appeals", icon: <Scale className="h-4 w-4" /> },
    { to: "/dashboard/payouts", label: "Prizes & Payouts", icon: <Wallet className="h-4 w-4" /> },
    { to: "/dashboard/notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
    { to: "/dashboard/support", label: "Reports & Support", icon: <Flag className="h-4 w-4" /> },
    { to: "/dashboard/profile", label: "Profile & Privacy", icon: <UserCircle className="h-4 w-4" /> },
  ];

  const handleSignOut = async () => {
    await signOut();
    navigate("/sign-in");
  };

  const renderLink = (item: NavItem) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.to === "/dashboard"}
      onClick={() => setSidebarOpen(false)}
      className={({ isActive }) =>
        `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          isActive
            ? "bg-[var(--brand-primary)] text-[var(--brand-primary-foreground)]"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        }`
      }
    >
      {item.icon}
      <span>{item.label}</span>
    </NavLink>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <Link to="/" className="flex items-center gap-2.5 px-2">
          <img src="/LOGO.png" alt="QUESTRA" className="h-7 w-7 rounded object-contain" />
          <span className="font-heading text-base font-bold">QUESTRA</span>
        </Link>

        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Participant
          </p>
          <nav className="space-y-1" aria-label="Participant navigation">
            {participantItems.map(renderLink)}
          </nav>
        </div>

        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Workspaces
          </p>
          <nav className="space-y-1" aria-label="Workspace navigation">
            {renderLink({
              to: "/company",
              label: hasCompanyAccess ? "Company Console" : "Create / Join Company",
              icon: <Building2 className="h-4 w-4" />,
            })}
            {(hasJudgeAccess || isPlatformAdmin) &&
              renderLink({
                to: "/judge",
                label: "Judge Portal",
                icon: <Gavel className="h-4 w-4" />,
              })}
            {isPlatformAdmin &&
              renderLink({
                to: "/admin",
                label: "Platform Admin",
                icon: <ShieldCheck className="h-4 w-4" />,
              })}
          </nav>
        </div>
      </div>

      <div className="border-t border-[var(--border-default)] pt-4">
        <div className="mb-3 px-2">
          <p className="truncate text-xs font-medium text-[var(--text-primary)]">
            {user?.name || "Account"}
          </p>
          <p className="truncate text-[11px] text-[var(--text-muted)]">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-[var(--bg-subtle)]"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <aside className="hidden w-64 shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-card)] lg:block">
        {sidebarContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 bg-[var(--bg-card)] shadow-xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
              className="absolute right-3 top-3 rounded p-1 text-[var(--text-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-card)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-[var(--border-default)] p-1.5 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Badge variant="primary">QUESTRA Workspace</Badge>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            className="rounded-lg border border-[var(--border-default)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
