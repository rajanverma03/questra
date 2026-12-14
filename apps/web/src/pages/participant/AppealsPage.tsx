import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Textarea } from "../../components/ui/Textarea";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface AppealItem {
  id: string;
  competitionId: string;
  status: string;
  reason: string;
}

export function AppealsPage() {
  const [appeals, setAppeals] = useState<AppealItem[]>([]);
  const [competitionId, setCompetitionId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { showToast } = useToast();

  const load = () => {
    apiFetch<{ appeals?: AppealItem[] }>("/api/v1/appeals")
      .then((res) => setAppeals(res.appeals ?? []))
      .catch(() => setAppeals([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/appeals", {
        method: "POST",
        body: {
          competitionId: competitionId.trim(),
          submissionId: submissionId.trim(),
          reason: reason.trim(),
        },
      });
      showToast("Appeal submitted", "success");
      setReason("");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not submit appeal", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Appeals</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Submit a formal appeal on published competition results.
          </p>
        </div>

        <Card>
          <h2 className="mb-4 font-heading text-base font-semibold">Submit Appeal</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Competition ID"
                required
                value={competitionId}
                onChange={(e) => setCompetitionId(e.target.value)}
              />
              <Input
                label="Submission ID"
                required
                value={submissionId}
                onChange={(e) => setSubmissionId(e.target.value)}
              />
            </div>
            <Textarea
              label="Appeal Reason"
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the grounds for your appeal..."
            />
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Appeal"}
            </Button>
          </form>
        </Card>

        <Card>
          <h2 className="mb-3 font-heading text-base font-semibold">My Appeals</h2>
          {appeals.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No appeals submitted.</p>
          ) : (
            <div className="space-y-2">
              {appeals.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{a.reason}</p>
                    <p className="text-xs text-[var(--text-muted)]">{a.competitionId}</p>
                  </div>
                  <Badge>{a.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </DashboardLayout>
  );
}
