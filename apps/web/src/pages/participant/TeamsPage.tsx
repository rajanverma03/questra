import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

interface TeamItem {
  id: string;
  name: string;
  status: string;
}

interface TeamInvite {
  id: string;
  teamId: string;
  status: string;
  team?: { name: string };
}

export function TeamsPage() {
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [teamName, setTeamName] = useState("");
  const [creating, setCreating] = useState(false);
  const { showToast } = useToast();

  const load = () => {
    apiFetch<{ teams?: TeamItem[] }>("/api/v1/teams")
      .then((res) => setTeams(res.teams ?? []))
      .catch(() => setTeams([]));

    apiFetch<{ invitations?: TeamInvite[] }>("/api/v1/teams/invitations")
      .then((res) => setInvites(res.invitations ?? []))
      .catch(() => setInvites([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    setCreating(true);
    try {
      await apiFetch("/api/v1/teams", {
        method: "POST",
        body: { name: teamName.trim() },
      });
      setTeamName("");
      showToast("Team created", "success");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not create team", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleInviteAction = async (inviteId: string, action: "accept" | "decline") => {
    try {
      await apiFetch(`/api/v1/teams/invitations/${inviteId}/${action}`, {
        method: "POST",
        body: {},
      });
      showToast(`Invitation ${action}ed`, "success");
      load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Action failed", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Teams & Invitations</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Create teams for team-format competitions or respond to team invitations.
          </p>
        </div>

        <Card>
          <h2 className="mb-3 font-heading text-base font-semibold">Create a Team</h2>
          <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1">
              <Input
                placeholder="Team name (e.g. Quantum Builders)"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={creating}>
              {creating ? "Creating..." : "Create Team"}
            </Button>
          </form>
        </Card>

        {invites.length > 0 && (
          <Card>
            <h2 className="mb-3 font-heading text-base font-semibold">Pending Invitations</h2>
            <div className="space-y-3">
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                >
                  <div>
                    <p className="text-sm font-semibold">{inv.team?.name || inv.teamId}</p>
                    <Badge>{inv.status}</Badge>
                  </div>
                  {inv.status === "PENDING" && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleInviteAction(inv.id, "accept")}>
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleInviteAction(inv.id, "decline")}
                      >
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card>
          <h2 className="mb-3 font-heading text-base font-semibold">My Teams</h2>
          {teams.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">You are not in any teams yet.</p>
          ) : (
            <div className="space-y-2">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                >
                  <span className="font-medium">{t.name}</span>
                  <Badge variant={t.status === "ACTIVE" ? "success" : "default"}>
                    {t.status}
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
