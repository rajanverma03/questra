import { useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface PublishedResult {
  id: string;
  status: string;
  versionNumber: number;
  winners?: Array<{
    id: string;
    rank: number;
    awardTitle?: string | null;
    submissionId: string;
  }>;
}

export function ResultsFeedbackPage() {
  const [competitionId, setCompetitionId] = useState("");
  const [result, setResult] = useState<PublishedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!competitionId.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ result?: PublishedResult } & PublishedResult>(
        `/api/v1/competitions/${competitionId.trim()}/results/published`
      );
      setResult(res.result ?? res);
    } catch (err) {
      setResult(null);
      showToast(
        err instanceof ApiError ? err.message : "No published results found",
        "info"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Results & Feedback</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            View officially published competition results and your submission feedback.
          </p>
        </div>

        <Card>
          <form onSubmit={handleLookup} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1">
              <Input
                placeholder="Enter Competition ID to view published results"
                value={competitionId}
                onChange={(e) => setCompetitionId(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={loading}>
              {loading ? "Loading..." : "View Results"}
            </Button>
          </form>
        </Card>

        {result && (
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-semibold">
                Published Result (v{result.versionNumber})
              </h2>
              <Badge variant="success">{result.status}</Badge>
            </div>
            {(result.winners ?? []).length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No winners listed.</p>
            ) : (
              <div className="space-y-2">
                {result.winners!.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                  >
                    <div>
                      <p className="font-semibold">
                        Rank #{w.rank} {w.awardTitle ? `— ${w.awardTitle}` : ""}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Submission: {w.submissionId}
                      </p>
                    </div>
                    <Badge variant="primary">Winner</Badge>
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
