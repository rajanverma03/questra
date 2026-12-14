import { useEffect, useState } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { apiFetch } from "../../lib/api-client";

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);

  const load = () => {
    apiFetch<{ notifications?: NotificationItem[] }>("/api/v1/me/notifications")
      .then((res) => setItems(res.notifications ?? []))
      .catch(() => setItems([]));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    await apiFetch(`/api/v1/me/notifications/${id}/read`, { method: "PATCH", body: {} });
    load();
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Updates on registrations, team invitations, results, and payouts.
          </p>
        </div>

        <Card>
          {items.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No notifications yet.</p>
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <div
                  key={n.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-default)] p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{n.title}</p>
                      {!n.isRead && <Badge variant="primary">New</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{n.body}</p>
                  </div>
                  {!n.isRead && (
                    <Button size="sm" variant="outline" onClick={() => markRead(n.id)}>
                      Mark Read
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
}
