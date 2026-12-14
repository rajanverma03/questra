import { useEffect, useState } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { apiFetch } from "../../lib/api-client";

interface PayoutItem {
  id: string;
  amount: string | number;
  currency: string;
  status: string;
  externalReferenceId?: string | null;
}

export function PayoutsPage() {
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ payouts?: PayoutItem[] }>("/api/v1/me/payouts")
      .then((res) => setPayouts(res.payouts ?? []))
      .catch(() => setPayouts([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Prizes & Payouts</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Track prize allocations and manual payout statuses.
          </p>
        </div>

        <Card>
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading payouts...</p>
          ) : payouts.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No payouts recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {payouts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                >
                  <div>
                    <p className="font-semibold">
                      {p.amount} {p.currency}
                    </p>
                    {p.externalReferenceId && (
                      <p className="text-xs text-[var(--text-muted)]">
                        Ref: {p.externalReferenceId}
                      </p>
                    )}
                  </div>
                  <Badge variant={p.status === "COMPLETED" ? "success" : "warning"}>
                    {p.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
}
