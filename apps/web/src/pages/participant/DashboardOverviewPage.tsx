import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { useAuth } from "../../app/AuthContext";
import { apiFetch } from "../../lib/api-client";

export function DashboardOverviewPage() {
  const { user, me } = useAuth();
  const [regCount, setRegCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    apiFetch<{ registrations?: unknown[] }>("/api/v1/me/registrations")
      .then((res) => setRegCount(res.registrations?.length ?? 0))
      .catch(() => {});

    apiFetch<{ notifications?: Array<{ isRead?: boolean }> }>("/api/v1/me/notifications")
      .then((res) => {
        const unread = (res.notifications ?? []).filter((n) => !n.isRead).length;
        setUnreadCount(unread);
      })
      .catch(() => {});
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">
            Welcome back, {me?.profile?.displayName || user?.name || "Builder"}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage your competitions, teams, submissions, and recognition from one place.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs font-medium text-[var(--text-muted)]">Active Registrations</p>
            <p className="mt-2 font-heading text-3xl font-bold">{regCount}</p>
            <Link to="/dashboard/registrations" className="mt-3 inline-block text-xs font-semibold underline">
              View registrations
            </Link>
          </Card>
          <Card>
            <p className="text-xs font-medium text-[var(--text-muted)]">Unread Notifications</p>
            <p className="mt-2 font-heading text-3xl font-bold">{unreadCount}</p>
            <Link to="/dashboard/notifications" className="mt-3 inline-block text-xs font-semibold underline">
              Open inbox
            </Link>
          </Card>
          <Card>
            <p className="text-xs font-medium text-[var(--text-muted)]">Company Memberships</p>
            <p className="mt-2 font-heading text-3xl font-bold">
              {(me?.companyMemberships ?? []).filter((m) => m.status === "ACTIVE").length}
            </p>
            <Link to="/company" className="mt-3 inline-block text-xs font-semibold underline">
              Company console
            </Link>
          </Card>
        </div>

        <Card className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-heading text-lg font-semibold">Ready for your next challenge?</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Explore open competitions — registration is always free for participants.
            </p>
          </div>
          <Link to="/competitions">
            <Button>Discover Competitions</Button>
          </Link>
        </Card>
      </div>
    </DashboardLayout>
  );
}
