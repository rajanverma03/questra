import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface TicketItem {
  id: string;
  subject: string;
  status: string;
}

interface ReportItem {
  id: string;
  targetType: string;
  targetId: string;
  category: string;
  status: string;
}

export function SupportPage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [description, setDescription] = useState("");

  const [targetType, setTargetType] = useState("COMPETITION");
  const [targetId, setTargetId] = useState("");
  const [reportCategory, setReportCategory] = useState("SPAM");
  const [reportDescription, setReportDescription] = useState("");

  const { showToast } = useToast();

  const load = () => {
    apiFetch<{ tickets?: TicketItem[] }>("/api/v1/support/tickets")
      .then((res) => setTickets(res.tickets ?? []))
      .catch(() => setTickets([]));

    apiFetch<{ reports?: ReportItem[] }>("/api/v1/reports")
      .then((res) => setReports(res.reports ?? []))
      .catch(() => setReports([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/support/tickets", {
        method: "POST",
        body: { subject: subject.trim(), category, description: description.trim() },
      });
      showToast("Support ticket submitted", "success");
      setSubject("");
      setDescription("");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not submit ticket", "error");
    }
  };

  const handleCreateReport = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/reports", {
        method: "POST",
        body: {
          targetType,
          targetId: targetId.trim(),
          category: reportCategory,
          description: reportDescription.trim(),
        },
      });
      showToast("Report submitted", "success");
      setTargetId("");
      setReportDescription("");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not submit report", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Reports & Support</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Submit moderation reports, open support tickets, and track their statuses.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="mb-4 font-heading text-base font-semibold">Open a Support Ticket</h2>
            <form onSubmit={handleCreateTicket} className="space-y-4">
              <Input
                label="Subject"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
              <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="GENERAL">General</option>
                <option value="COMPETITION">Competition</option>
                <option value="PAYOUT">Payout</option>
                <option value="ACCOUNT">Account</option>
              </Select>
              <Textarea
                label="Description"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <Button type="submit">Submit Ticket</Button>
            </form>
          </Card>

          <Card>
            <h2 className="mb-4 font-heading text-base font-semibold">Submit a Report</h2>
            <form onSubmit={handleCreateReport} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Target Type"
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                >
                  <option value="USER">User</option>
                  <option value="COMPANY">Company</option>
                  <option value="COMPETITION">Competition</option>
                  <option value="TEAM">Team</option>
                  <option value="SUBMISSION">Submission</option>
                </Select>
                <Select
                  label="Category"
                  value={reportCategory}
                  onChange={(e) => setReportCategory(e.target.value)}
                >
                  <option value="SPAM">Spam</option>
                  <option value="ABUSE">Abuse</option>
                  <option value="PLAGIARISM">Plagiarism</option>
                  <option value="RULE_VIOLATION">Rule Violation</option>
                  <option value="OTHER">Other</option>
                </Select>
              </div>
              <Input
                label="Target ID"
                required
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="Paste target UUID"
              />
              <Textarea
                label="Details"
                required
                rows={3}
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
              />
              <Button type="submit" variant="secondary">
                Submit Report
              </Button>
            </form>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">My Support Tickets</h2>
            {tickets.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No support tickets yet.</p>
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

          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">My Reports</h2>
            {reports.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">No reports submitted yet.</p>
            ) : (
              <div className="space-y-2">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {r.targetType} — {r.category}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{r.targetId}</p>
                    </div>
                    <Badge>{r.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
