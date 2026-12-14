import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Textarea } from "../../components/ui/Textarea";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface JudgeAssignment {
  id: string;
  competitionId: string;
  status: string;
  competition?: {
    title: string;
    status: string;
  };
}

interface JudgeSubmission {
  id: string;
  ownerType: string;
  status: string;
  versions?: Array<{
    versionNumber: number;
    description: string;
    repositoryUrl?: string | null;
    demoUrl?: string | null;
  }>;
}

export function JudgePortalPage() {
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [selectedCompId, setSelectedCompId] = useState("");
  const [submissions, setSubmissions] = useState<JudgeSubmission[]>([]);
  const [selectedSubId, setSelectedSubId] = useState("");
  const [score, setScore] = useState("85");
  const [feedback, setFeedback] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    apiFetch<{ assignments?: JudgeAssignment[] }>("/api/v1/judge/competitions")
      .then((res) => {
        const list = res.assignments ?? [];
        setAssignments(list);
        if (list[0]?.competitionId) setSelectedCompId(list[0].competitionId);
      })
      .catch(() => setAssignments([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedCompId) return;
    apiFetch<{ submissions?: JudgeSubmission[] }>(
      `/api/v1/judge/competitions/${selectedCompId}/submissions`
    )
      .then((res) => {
        const list = res.submissions ?? [];
        setSubmissions(list);
        if (list[0]?.id) setSelectedSubId(list[0].id);
      })
      .catch(() => setSubmissions([]));
  }, [selectedCompId]);

  const handleSaveDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompId || !selectedSubId) return;
    try {
      await apiFetch(
        `/api/v1/judge/competitions/${selectedCompId}/submissions/${selectedSubId}/evaluation`,
        {
          method: "PUT",
          body: {
            scores: [{ score: Number(score) }],
            feedback: feedback.trim(),
            privateNotes: privateNotes.trim() || undefined,
          },
        }
      );
      showToast("Draft evaluation saved", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not save draft", "error");
    }
  };

  const handleSubmitLock = async () => {
    if (!selectedCompId || !selectedSubId) return;
    try {
      await apiFetch(
        `/api/v1/judge/competitions/${selectedCompId}/submissions/${selectedSubId}/evaluation/submit`,
        { method: "POST", body: {} }
      );
      showToast("Evaluation submitted and locked", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not submit evaluation", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Judge Portal</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Review assigned competitions, score submissions against published rubrics, and
            provide constructive feedback.
          </p>
        </div>

        <Card>
          <h2 className="mb-3 font-heading text-base font-semibold">
            Assigned Competitions
          </h2>
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading assignments...</p>
          ) : assignments.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              You have no active judge assignments.
            </p>
          ) : (
            <div className="space-y-2">
              {assignments.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  onClick={() => setSelectedCompId(a.competitionId)}
                  className={`flex w-full items-center justify-between rounded-lg border p-3 text-left transition-colors ${
                    selectedCompId === a.competitionId
                      ? "border-[var(--brand-primary)] bg-[var(--bg-subtle)]"
                      : "border-[var(--border-default)]"
                  }`}
                >
                  <div>
                    <p className="font-medium">
                      {a.competition?.title || a.competitionId}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Competition ID: {a.competitionId}
                    </p>
                  </div>
                  <Badge variant={a.status === "ACTIVE" ? "success" : "default"}>
                    {a.status}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </Card>

        {selectedCompId && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-heading text-base font-semibold">
                Assigned Submissions
              </h2>
              {submissions.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  No submissions available for evaluation.
                </p>
              ) : (
                <div className="space-y-2">
                  {submissions.map((s) => (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => setSelectedSubId(s.id)}
                      className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${
                        selectedSubId === s.id
                          ? "border-[var(--brand-primary)] bg-[var(--bg-subtle)]"
                          : "border-[var(--border-default)]"
                      }`}
                    >
                      <span className="text-sm font-medium">{s.id}</span>
                      <Badge>{s.status}</Badge>
                    </button>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 font-heading text-base font-semibold">
                Evaluation Form
              </h2>
              <form onSubmit={handleSaveDraft} className="space-y-4">
                <Input
                  label="Score (0–100)"
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={score}
                  onChange={(e) => setScore(e.target.value)}
                />
                <Textarea
                  label="Participant-Visible Feedback"
                  rows={3}
                  required
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Constructive feedback (shared anonymously after results are published)..."
                />
                <Textarea
                  label="Private Judge Notes (Never visible to participants)"
                  rows={2}
                  value={privateNotes}
                  onChange={(e) => setPrivateNotes(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="outline" disabled={!selectedSubId}>
                    Save Draft
                  </Button>
                  <Button
                    type="button"
                    disabled={!selectedSubId}
                    onClick={handleSubmitLock}
                  >
                    Submit & Lock Evaluation
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
