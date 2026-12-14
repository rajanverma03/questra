import { useEffect, useState } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

type AdminTab =
  | "verifications"
  | "users"
  | "recovery"
  | "results"
  | "governance"
  | "payouts"
  | "cancellations";

interface VerificationItem {
  id: string;
  companyId: string;
  legalName: string;
  status: string;
}

interface ReportItem {
  id: string;
  targetType: string;
  category: string;
  status: string;
}

interface TicketItem {
  id: string;
  subject: string;
  status: string;
}

interface PayoutItem {
  id: string;
  amount: string | number;
  currency: string;
  status: string;
}

interface CancellationItem {
  id: string;
  competitionId: string;
  reason: string;
  status: string;
}

export function AdminConsolePage() {
  const [tab, setTab] = useState<AdminTab>("verifications");
  const [verifications, setVerifications] = useState<VerificationItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [cancellations, setCancellations] = useState<CancellationItem[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; email: string; name: string }>>([]);
  const [recoveryRequests, setRecoveryRequests] = useState<
    Array<{ id: string; companyId: string; targetUserId: string; status: string }>
  >([]);
  const [pubCompId, setPubCompId] = useState("");
  const [pubResultId, setPubResultId] = useState("");
  const { showToast } = useToast();

  const load = () => {
    apiFetch<{ verifications?: VerificationItem[] }>("/api/v1/admin/verifications")
      .then((res) => setVerifications(res.verifications ?? []))
      .catch(() => setVerifications([]));

    apiFetch<{ reports?: ReportItem[] }>("/api/v1/admin/governance/reports")
      .then((res) => setReports(res.reports ?? []))
      .catch(() => setReports([]));

    apiFetch<{ tickets?: TicketItem[] }>("/api/v1/admin/governance/support-tickets")
      .then((res) => setTickets(res.tickets ?? []))
      .catch(() => setTickets([]));

    apiFetch<{ payouts?: PayoutItem[] }>("/api/v1/admin/payouts/manual-review")
      .then((res) => setPayouts(res.payouts ?? []))
      .catch(() => setPayouts([]));

    apiFetch<{ requests?: CancellationItem[] }>(
      "/api/v1/admin/governance/cancellation-requests"
    )
      .then((res) => setCancellations(res.requests ?? []))
      .catch(() => setCancellations([]));

    apiFetch<{ users?: Array<{ id: string; email: string; name: string }> }>(
      "/api/v1/admin/users"
    )
      .then((res) => setUsers(res.users ?? []))
      .catch(() => setUsers([]));

    apiFetch<{
      requests?: Array<{ id: string; companyId: string; targetUserId: string; status: string }>;
    }>("/api/v1/admin/ownership-recovery")
      .then((res) => setRecoveryRequests(res.requests ?? []))
      .catch(() => setRecoveryRequests([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleReview = async (
    companyId: string,
    verificationId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    try {
      await apiFetch(
        `/api/v1/admin/companies/${companyId}/verifications/${verificationId}/review`,
        {
          method: "POST",
          body: { decision, decisionReason: `Reviewed via Admin Console: ${decision}` },
        }
      );
      showToast(`Verification ${decision.toLowerCase()}`, "success");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Review failed", "error");
    }
  };

  const handleCancellationDecision = async (
    requestId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    try {
      await apiFetch(
        `/api/v1/admin/governance/cancellation-requests/${requestId}/review`,
        {
          method: "POST",
          body: { decision, reason: `Admin decision: ${decision}` },
        }
      );
      showToast(`Cancellation ${decision.toLowerCase()}`, "success");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Review failed", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Platform Admin Console</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Review company verifications, governance reports, support tickets, payouts, and
            cancellations.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              "verifications",
              "users",
              "recovery",
              "results",
              "governance",
              "payouts",
              "cancellations",
            ] as AdminTab[]
          ).map((t) => (
              <Button
                key={t}
                size="sm"
                variant={tab === t ? "primary" : "outline"}
                onClick={() => setTab(t)}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Button>
            )
          )}
        </div>

        {tab === "verifications" && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">
              Company Verification Queue
            </h2>
            {verifications.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No pending verifications.
              </p>
            ) : (
              <div className="space-y-3">
                {verifications.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-default)] p-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-medium">{v.legalName}</p>
                      <Badge>{v.status}</Badge>
                    </div>
                    {(v.status === "PENDING" || v.status === "UNDER_REVIEW") && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleReview(v.companyId, v.id, "APPROVED")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleReview(v.companyId, v.id, "REJECTED")}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === "users" && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">Platform Users</h2>
            {users.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No users loaded.</p>
            ) : (
              <div className="space-y-2">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">{u.name}</p>
                      <p className="text-xs text-[var(--text-muted)]">{u.email}</p>
                    </div>
                    <Badge>{u.id}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === "recovery" && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">
              Ownership Recovery Requests
            </h2>
            {recoveryRequests.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No ownership recovery requests.
              </p>
            ) : (
              <div className="space-y-2">
                {recoveryRequests.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">Company: {r.companyId}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Target User: {r.targetUserId}
                      </p>
                      <Badge>{r.status}</Badge>
                    </div>
                    {r.status === "PENDING" && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={async () => {
                            try {
                              await apiFetch(
                                `/api/v1/admin/ownership-recovery/${r.id}/approve`,
                                { method: "POST", body: { reason: "Approved by Super Admin" } }
                              );
                              showToast("Recovery request approved", "success");
                              load();
                            } catch (err) {
                              showToast(
                                err instanceof ApiError ? err.message : "Approval failed",
                                "error"
                              );
                            }
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={async () => {
                            try {
                              await apiFetch(
                                `/api/v1/admin/ownership-recovery/${r.id}/reject`,
                                { method: "POST", body: { reason: "Rejected by Super Admin" } }
                              );
                              showToast("Recovery request rejected", "success");
                              load();
                            } catch (err) {
                              showToast(
                                err instanceof ApiError ? err.message : "Rejection failed",
                                "error"
                              );
                            }
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === "results" && (
          <Card className="space-y-4">
            <h2 className="font-heading text-base font-semibold">
              Result Publication & Retraction
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Competition ID"
                value={pubCompId}
                onChange={(e) => setPubCompId(e.target.value)}
              />
              <Input
                placeholder="Result ID"
                value={pubResultId}
                onChange={(e) => setPubResultId(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    await apiFetch(
                      `/api/v1/admin/competitions/${pubCompId.trim()}/results/${pubResultId.trim()}/publish`,
                      { method: "POST", body: {} }
                    );
                    showToast("Result published", "success");
                  } catch (err) {
                    showToast(err instanceof ApiError ? err.message : "Publish failed", "error");
                  }
                }}
              >
                Publish Result
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  try {
                    await apiFetch(
                      `/api/v1/admin/competitions/${pubCompId.trim()}/results/${pubResultId.trim()}/retract`,
                      { method: "POST", body: { reason: "Retracted by Platform Admin" } }
                    );
                    showToast("Result retracted", "success");
                  } catch (err) {
                    showToast(err instanceof ApiError ? err.message : "Retract failed", "error");
                  }
                }}
              >
                Retract Result
              </Button>
            </div>
          </Card>
        )}

        {tab === "governance" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-heading text-base font-semibold">
                Moderation Reports
              </h2>
              {reports.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">No reports in queue.</p>
              ) : (
                <div className="space-y-2">
                  {reports.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                    >
                      <span className="text-sm font-medium">
                        {r.targetType} — {r.category}
                      </span>
                      <Badge>{r.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-3 font-heading text-base font-semibold">
                Support Tickets
              </h2>
              {tickets.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">No support tickets.</p>
              ) : (
                <div className="space-y-2">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                    >
                      <span className="text-sm font-medium">{t.subject}</span>
                      <Badge>{t.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "payouts" && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">
              Payout Manual-Review Queue
            </h2>
            {payouts.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No payouts requiring manual review.
              </p>
            ) : (
              <div className="space-y-2">
                {payouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                  >
                    <span className="font-medium">
                      {p.amount} {p.currency}
                    </span>
                    <Badge variant="warning">{p.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === "cancellations" && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">
              Competition Cancellation Requests
            </h2>
            {cancellations.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No cancellation requests.
              </p>
            ) : (
              <div className="space-y-3">
                {cancellations.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-default)] p-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-medium">{c.reason}</p>
                      <Badge>{c.status}</Badge>
                    </div>
                    {c.status === "APPROVED" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          try {
                            await apiFetch(
                              `/api/v1/admin/governance/cancellation-requests/${c.id}/execute`,
                              { method: "POST", body: {} }
                            );
                            showToast("Cancellation executed", "success");
                            load();
                          } catch (err) {
                            showToast(
                              err instanceof ApiError ? err.message : "Execution failed",
                              "error"
                            );
                          }
                        }}
                      >
                        Execute Cancellation
                      </Button>
                    )}
                    {c.status === "PENDING" && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleCancellationDecision(c.id, "APPROVED")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleCancellationDecision(c.id, "REJECTED")}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
