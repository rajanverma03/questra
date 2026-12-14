import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface RegistrationRow {
  id: string;
  competitionId: string;
  status: string;
  registeredAt?: string;
  competition?: {
    id: string;
    title: string;
    format: string;
    status: string;
  };
}

export function MyRegistrationsPage() {
  const [rows, setRows] = useState<RegistrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const load = () => {
    setLoading(true);
    apiFetch<{ registrations?: RegistrationRow[] }>("/api/v1/me/registrations")
      .then((res) => setRows(res.registrations ?? []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCancel = async (competitionId: string, registrationId: string) => {
    try {
      await apiFetch(
        `/api/v1/competitions/${competitionId}/registrations/${registrationId}/cancel`,
        { method: "POST", body: { reason: "Cancelled by participant" } }
      );
      showToast("Registration cancelled", "success");
      load();
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Could not cancel registration",
        "error"
      );
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-heading text-2xl font-bold">My Registrations</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Competitions you have registered for.
            </p>
          </div>
          <Link to="/competitions">
            <Button size="sm">Browse More</Button>
          </Link>
        </div>

        {loading ? (
          <Card>Loading registrations...</Card>
        ) : rows.length === 0 ? (
          <EmptyState
            title="No registrations yet"
            description="Find an open competition and register for free."
            action={
              <Link to="/competitions">
                <Button size="sm">Explore Competitions</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {rows.map((reg) => (
              <Card key={reg.id} className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <Badge variant={reg.status === "ACTIVE" ? "success" : "default"}>
                      {reg.status}
                    </Badge>
                    {reg.competition?.format && <Badge>{reg.competition.format}</Badge>}
                  </div>
                  <h2 className="font-heading text-base font-semibold">
                    {reg.competition?.title || reg.competitionId}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <Link to={`/competitions/${reg.competitionId}`}>
                    <Button size="sm" variant="outline">
                      View Competition
                    </Button>
                  </Link>
                  {reg.status === "ACTIVE" && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => handleCancel(reg.competitionId, reg.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
