import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Calendar, Award, Users } from "lucide-react";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useAuth } from "../../app/AuthContext";
import { useToast } from "../../components/ui/Toast";

interface CompetitionDetail {
  id: string;
  title: string;
  shortSummary?: string | null;
  description?: string | null;
  category?: string | null;
  skillLevel: string;
  format: string;
  status: string;
  registrationStart?: string | null;
  registrationEnd?: string | null;
  competitionStart?: string | null;
  competitionEnd?: string | null;
  submissionDeadline?: string | null;
  minTeamSize?: number | null;
  maxTeamSize?: number | null;
  company?: {
    id: string;
    name: string;
  };
}

export function CompetitionDetailPage() {
  const { competitionId } = useParams<{ competitionId: string }>();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [competition, setCompetition] = useState<CompetitionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    if (!competitionId) return;
    let cancelled = false;
    setLoading(true);
    apiFetch<{ competition?: CompetitionDetail } & CompetitionDetail>(
      `/api/v1/competitions/${competitionId}`
    )
      .then((res) => {
        if (!cancelled) {
          setCompetition(res.competition ?? res);
        }
      })
      .catch(() => {
        if (!cancelled) setCompetition(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [competitionId]);

  const handleSoloRegister = async () => {
    if (!competitionId) return;
    if (!isAuthenticated) {
      navigate("/sign-in", { state: { from: `/competitions/${competitionId}` } });
      return;
    }
    setRegistering(true);
    try {
      await apiFetch(`/api/v1/competitions/${competitionId}/registrations`, {
        method: "POST",
        body: {},
      });
      showToast("Registered successfully!", "success");
      navigate("/dashboard/registrations");
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Could not complete registration.",
        "error"
      );
    } finally {
      setRegistering(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <Link
          to="/competitions"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Competitions
        </Link>

        {loading ? (
          <Card className="space-y-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </Card>
        ) : !competition ? (
          <Card>
            <h1 className="font-heading text-xl font-bold">Competition not found</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              This competition may not exist or is not currently published.
            </p>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Badge variant="primary">{competition.format}</Badge>
                <Badge variant="info">{competition.skillLevel}</Badge>
                <Badge>{competition.status}</Badge>
              </div>
              <h1 className="font-heading text-3xl font-bold">{competition.title}</h1>
              {competition.company?.name && (
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  Hosted by {competition.company.name}
                </p>
              )}
              {competition.shortSummary && (
                <p className="mt-4 text-base text-[var(--text-secondary)]">
                  {competition.shortSummary}
                </p>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                {competition.format === "SOLO" ? (
                  <Button onClick={handleSoloRegister} disabled={registering}>
                    {registering ? "Registering..." : "Register Solo (Free)"}
                  </Button>
                ) : (
                  <Link to="/dashboard/teams">
                    <Button>
                      <Users className="h-4 w-4" /> Register via Team
                    </Button>
                  </Link>
                )}
              </div>
            </Card>

            <div className="grid gap-6 sm:grid-cols-2">
              <Card>
                <h2 className="mb-3 flex items-center gap-2 font-heading text-base font-semibold">
                  <Calendar className="h-4 w-4" /> Key Dates
                </h2>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Registration Closes</dt>
                    <dd>
                      {competition.registrationEnd
                        ? new Date(competition.registrationEnd).toLocaleString()
                        : "TBA"}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Submission Deadline</dt>
                    <dd>
                      {competition.submissionDeadline
                        ? new Date(competition.submissionDeadline).toLocaleString()
                        : "TBA"}
                    </dd>
                  </div>
                </dl>
              </Card>

              <Card>
                <h2 className="mb-3 flex items-center gap-2 font-heading text-base font-semibold">
                  <Award className="h-4 w-4" /> Format & Eligibility
                </h2>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Format</dt>
                    <dd>{competition.format}</dd>
                  </div>
                  {competition.format === "TEAM" && (
                    <div className="flex justify-between">
                      <dt className="text-[var(--text-muted)]">Team Size</dt>
                      <dd>
                        {competition.minTeamSize ?? 1} – {competition.maxTeamSize ?? 5} members
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Entry Fee</dt>
                    <dd className="font-semibold text-emerald-600">Free</dd>
                  </div>
                </dl>
              </Card>
            </div>

            {competition.description && (
              <Card>
                <h2 className="mb-3 font-heading text-lg font-semibold">
                  Competition Overview
                </h2>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">
                  {competition.description}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
