import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { Modal } from "../../components/ui/Modal";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface SubmissionVersion {
  id: string;
  versionNumber: number;
  description: string;
  repositoryUrl?: string | null;
  demoUrl?: string | null;
  videoUrl?: string | null;
  aiAssistanceDisclosure?: string | null;
  submittedAt: string;
}

interface SubmissionItem {
  id: string;
  competitionId: string;
  ownerType: string;
  status: string;
  withdrawnAt?: string | null;
  competition?: {
    title: string;
    submissionDeadline?: string | null;
    status: string;
  };
  versions?: SubmissionVersion[];
}

interface RegistrationOption {
  id: string;
  competitionId: string;
  status: string;
  competition?: {
    id: string;
    title: string;
    status: string;
    submissionDeadlineAt?: string | null;
  };
}

export function SubmissionsPage() {
  const [registrations, setRegistrations] = useState<RegistrationOption[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [competitionId, setCompetitionId] = useState("");
  const [description, setDescription] = useState("");
  const [repositoryUrl, setRepositoryUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [aiDisclosure, setAiDisclosure] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState<SubmissionItem | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");
  const { showToast } = useToast();

  const load = () => {
    setLoading(true);
    apiFetch<{ registrations?: RegistrationOption[]; items?: RegistrationOption[] }>(
      "/api/v1/me/registrations"
    )
      .then((res) => {
        const list = res.registrations ?? res.items ?? [];
        const active = list.filter(
          (r) => r.status !== "CANCELLED" && r.status !== "WITHDRAWN"
        );
        setRegistrations(active);
        if (active[0]?.competitionId && !competitionId) {
          setCompetitionId(active[0].competitionId);
        }
      })
      .catch(() => setRegistrations([]))
      .finally(() => setLoading(false));

    apiFetch<{ submissions?: SubmissionItem[] }>("/api/v1/submissions/me")
      .then((res) => setSubmissions(res.submissions ?? []))
      .catch(() => setSubmissions([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!competitionId.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/submissions", {
        method: "POST",
        body: {
          competitionId: competitionId.trim(),
          description: description.trim(),
          repositoryUrl: repositoryUrl.trim() || undefined,
          demoUrl: demoUrl.trim() || undefined,
          aiAssistanceDisclosure: aiDisclosure.trim() || "None",
        },
      });
      showToast("Submission version created", "success");
      setDescription("");
      setRepositoryUrl("");
      setDemoUrl("");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Submission failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawTarget) return;
    try {
      await apiFetch(`/api/v1/submissions/${withdrawTarget.id}/withdraw`, {
        method: "POST",
        body: { reason: withdrawReason.trim() || "Withdrawn by participant" },
      });
      showToast("Submission withdrawn", "success");
      setWithdrawTarget(null);
      setWithdrawReason("");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not withdraw", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Submissions</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Create or revise immutable submission versions before the competition deadline.
          </p>
        </div>

        <Card>
          <h2 className="mb-4 font-heading text-base font-semibold">
            Submit / Create New Version
          </h2>
          {registrations.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              You have no active competition registrations yet. Register for a
              competition first to submit your work.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Select
                label="Registered Competition"
                required
                value={competitionId}
                onChange={(e) => setCompetitionId(e.target.value)}
              >
                {registrations.map((r) => (
                  <option key={r.id} value={r.competitionId}>
                    {r.competition?.title || r.competitionId} (
                    {r.competition?.status || r.status})
                  </option>
                ))}
              </Select>
            <Textarea
              label="Project Description"
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your solution, architecture, and key results..."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Repository URL"
                type="url"
                value={repositoryUrl}
                onChange={(e) => setRepositoryUrl(e.target.value)}
                placeholder="https://github.com/..."
              />
              <Input
                label="Demo URL"
                type="url"
                value={demoUrl}
                onChange={(e) => setDemoUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <Input
              label="AI Assistance Disclosure"
              value={aiDisclosure}
              onChange={(e) => setAiDisclosure(e.target.value)}
              placeholder="Describe any AI tools used, or 'None'"
            />
            <p className="rounded-lg bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-muted)]">
              File attachments: Direct file upload (Cloudflare R2) is not yet enabled in this
              environment. Use Repository URL and Demo URL for your submission materials.
            </p>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Version"}
            </Button>
          </form>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 font-heading text-base font-semibold">My Submissions</h2>
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading submissions...</p>
          ) : submissions.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">No submissions yet.</p>
          ) : (
            <div className="space-y-4">
              {submissions.map((sub) => {
                const deadline = sub.competition?.submissionDeadline
                  ? new Date(sub.competition.submissionDeadline)
                  : null;
                const isLocked = deadline ? deadline.getTime() < Date.now() : false;
                return (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-[var(--border-default)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          {sub.competition?.title || sub.competitionId}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {sub.ownerType} •{" "}
                          {deadline
                            ? `Deadline: ${deadline.toLocaleString()}${isLocked ? " (Locked)" : ""}`
                            : "No deadline set"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={sub.status === "SUBMITTED" ? "success" : "default"}>
                          {sub.status}
                        </Badge>
                        {sub.status !== "WITHDRAWN" && !isLocked && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setWithdrawTarget(sub)}
                          >
                            Withdraw
                          </Button>
                        )}
                      </div>
                    </div>

                    {(sub.versions ?? []).length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-3">
                        <p className="text-xs font-semibold text-[var(--text-muted)]">
                          Version History
                        </p>
                        {sub.versions!.map((v) => (
                          <div
                            key={v.id}
                            className="rounded bg-[var(--bg-subtle)] p-2.5 text-xs"
                          >
                            <div className="flex justify-between font-medium">
                              <span>Version {v.versionNumber}</span>
                              <span>{new Date(v.submittedAt).toLocaleString()}</span>
                            </div>
                            <p className="mt-1 text-[var(--text-secondary)]">{v.description}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Modal
          open={Boolean(withdrawTarget)}
          onClose={() => setWithdrawTarget(null)}
          title="Withdraw Submission"
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              Are you sure you want to withdraw this submission?
            </p>
            <Input
              label="Reason"
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              placeholder="Optional withdrawal reason"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setWithdrawTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={handleWithdraw}>
                Confirm Withdrawal
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
