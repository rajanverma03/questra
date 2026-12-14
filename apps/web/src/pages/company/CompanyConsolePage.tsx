import { useEffect, useState, type FormEvent } from "react";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Textarea } from "../../components/ui/Textarea";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { useAuth } from "../../app/AuthContext";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

type TabKey = "overview" | "members" | "competitions" | "results" | "governance";

interface CompetitionRow {
  id: string;
  title: string;
  slug?: string;
  summary?: string;
  description?: string;
  category?: string;
  status: string;
  format: string;
  skillLevel?: string;
  registrationStartAt?: string | null;
  registrationEndAt?: string | null;
  competitionStartAt?: string | null;
  submissionDeadlineAt?: string | null;
  competitionEndAt?: string | null;
}

interface MemberRow {
  id: string;
  userId: string;
  role: string;
  status: string;
  user?: { name?: string; email?: string };
}

interface CancellationRow {
  id: string;
  reason: string;
  status: string;
}

export function CompanyConsolePage() {
  const { me, refreshSession } = useAuth();
  const { showToast } = useToast();
  const [fetchedMemberships, setFetchedMemberships] = useState<
    Array<{
      id: string;
      companyId: string;
      role: string;
      status: string;
      company?: { id: string; name: string; slug: string };
    }>
  >([]);
  const contextMemberships = (me?.companyMemberships ?? []).filter(
    (m) => m.status === "ACTIVE"
  );
  const memberships =
    contextMemberships.length > 0 ? contextMemberships : fetchedMemberships;

  useEffect(() => {
    if (contextMemberships.length > 0) return;
    apiFetch<{
      companies?: Array<{
        id: string;
        name: string;
        slug: string;
        membership?: { id: string; role: string; status: string };
      }>;
      items?: Array<{
        id: string;
        name: string;
        slug: string;
        membership?: { id: string; role: string; status: string };
      }>;
    }>("/api/v1/companies")
      .then((res) => {
        const list = res.companies ?? res.items ?? [];
        const mapped = list.map((c) => ({
          id: c.membership?.id ?? c.id,
          companyId: c.id,
          role: c.membership?.role ?? "COMPANY_OWNER",
          status: c.membership?.status ?? "ACTIVE",
          company: { id: c.id, name: c.name, slug: c.slug },
        }));
        setFetchedMemberships(mapped);
      })
      .catch(() => {});
  }, [contextMemberships.length]);
  const [selectedCompanyId, setSelectedCompanyId] = useState(
    memberships[0]?.companyId ?? ""
  );
  const activeMembership = memberships.find((m) => m.companyId === selectedCompanyId);
  const isOwner = activeMembership?.role === "COMPANY_OWNER";

  const [tab, setTab] = useState<TabKey>("overview");
  const [competitions, setCompetitions] = useState<CompetitionRow[]>([]);
  const [selectedCompId, setSelectedCompId] = useState("");
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [cancellations, setCancellations] = useState<CancellationRow[]>([]);

  // Create company
  const [companyName, setCompanyName] = useState("");
  const [companySlug, setCompanySlug] = useState("");

  // Verification submission
  const [legalName, setLegalName] = useState("");
  const [regNumber, setRegNumber] = useState("");
  const [regCountry, setRegCountry] = useState("US");
  const [regAddress, setRegAddress] = useState("");
  const [website, setWebsite] = useState("");

  // Invite member
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("COMPANY_MANAGER");

  // Create / Edit competition
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [compTitle, setCompTitle] = useState("");
  const [compSlug, setCompSlug] = useState("");
  const [compSummary, setCompSummary] = useState("");
  const [compDescription, setCompDescription] = useState("");
  const [compCategory, setCompCategory] = useState("AI_ML");
  const [compFormat, setCompFormat] = useState("SOLO");
  const [compLevel, setCompLevel] = useState("INTERMEDIATE");
  const [regStartAt, setRegStartAt] = useState("");
  const [regEndAt, setRegEndAt] = useState("");
  const [compStartAt, setCompStartAt] = useState("");
  const [subDeadlineAt, setSubDeadlineAt] = useState("");
  const [compEndAt, setCompEndAt] = useState("");
  const [compFormError, setCompFormError] = useState("");

  // Judge assignment & criteria
  const [judgeUserId, setJudgeUserId] = useState("");
  const [criterionName, setCriterionName] = useState("");
  const [criterionWeight, setCriterionWeight] = useState("100");

  // Cancellation
  const [cancelReason, setCancelReason] = useState("");

  // Results, Prizes & Payouts
  const [resultIdInput, setResultIdInput] = useState("");
  const [prizeName, setPrizeName] = useState("");
  const [prizeType, setPrizeType] = useState("CASH");
  const [prizeValue, setPrizeValue] = useState("1000");
  const [prizeCurrency, setPrizeCurrency] = useState("USD");
  const [prizeRank, setPrizeRank] = useState("1");
  const [allocPrizeId, setAllocPrizeId] = useState("");
  const [allocWinnerId, setAllocWinnerId] = useState("");
  const [payouts, setPayouts] = useState<Array<{ id: string; amount: string | number; currency: string; status: string }>>([]);
  const [companySubmissions, setCompanySubmissions] = useState<
    Array<{
      id: string;
      ownerType: string;
      status: string;
      versions?: Array<{
        versionNumber: number;
        description: string;
        repositoryUrl?: string | null;
        demoUrl?: string | null;
      }>;
    }>
  >([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsError, setSubmissionsError] = useState("");

  useEffect(() => {
    if (!selectedCompanyId && memberships[0]?.companyId) {
      setSelectedCompanyId(memberships[0].companyId);
    }
  }, [memberships, selectedCompanyId]);

  const loadCompanyData = (companyId: string) => {
    if (!companyId) return;
    apiFetch<{ competitions?: CompetitionRow[] }>(
      `/api/v1/companies/${companyId}/competitions`
    )
      .then((res) => {
        const list = res.competitions ?? [];
        setCompetitions(list);
        if (!selectedCompId && list[0]?.id) setSelectedCompId(list[0].id);
      })
      .catch(() => setCompetitions([]));

    apiFetch<{ memberships?: MemberRow[] }>(`/api/v1/companies/${companyId}/members`)
      .then((res) => setMembers(res.memberships ?? []))
      .catch(() => setMembers([]));
  };

  useEffect(() => {
    if (selectedCompanyId) loadCompanyData(selectedCompanyId);
  }, [selectedCompanyId]);

  useEffect(() => {
    if (!selectedCompanyId || !selectedCompId) return;
    apiFetch<{ requests?: CancellationRow[] }>(
      `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/cancellation-requests`
    )
      .then((res) => setCancellations(res.requests ?? []))
      .catch(() => setCancellations([]));
  }, [selectedCompanyId, selectedCompId]);

  const handleCreateCompany = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ company?: { id: string; name: string; slug: string } }>("/api/v1/companies", {
        method: "POST",
        body: { name: companyName.trim(), slug: companySlug.trim() },
      });
      await refreshSession();
      if (res.company?.id) {
        setFetchedMemberships((prev) => [
          ...prev,
          {
            id: res.company!.id,
            companyId: res.company!.id,
            role: "COMPANY_OWNER",
            status: "ACTIVE",
            company: res.company,
          },
        ]);
        setSelectedCompanyId(res.company.id);
      }
      setCompanyName("");
      setCompanySlug("");
      showToast("Company created", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not create company", "error");
    }
  };

  const handleSubmitVerification = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId) return;
    try {
      await apiFetch(`/api/v1/companies/${selectedCompanyId}/verifications`, {
        method: "POST",
        body: {
          legalName: legalName.trim(),
          registrationNumber: regNumber.trim(),
          registrationCountry: regCountry.trim(),
          registeredAddress: regAddress.trim(),
          officialWebsite: website.trim(),
        },
      });
      showToast("Verification submitted for review", "success");
      await refreshSession();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Verification failed", "error");
    }
  };

  const handleInviteMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId) return;
    try {
      await apiFetch(`/api/v1/companies/${selectedCompanyId}/invitations`, {
        method: "POST",
        body: { invitedEmail: inviteEmail.trim(), role: inviteRole },
      });
      setInviteEmail("");
      showToast("Invitation sent", "success");
      loadCompanyData(selectedCompanyId);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not send invitation", "error");
    }
  };

  const resetCompForm = () => {
    setEditingCompId(null);
    setCompTitle("");
    setCompSlug("");
    setCompSummary("");
    setCompDescription("");
    setRegStartAt("");
    setRegEndAt("");
    setCompStartAt("");
    setSubDeadlineAt("");
    setCompEndAt("");
    setCompFormError("");
  };

  const handleSaveCompetition = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId) return;
    setCompFormError("");

    if (regStartAt && regEndAt && new Date(regStartAt) >= new Date(regEndAt)) {
      setCompFormError("Registration start must be before registration end.");
      return;
    }
    if (regEndAt && compStartAt && new Date(regEndAt) > new Date(compStartAt)) {
      setCompFormError("Registration end must be on or before competition start.");
      return;
    }
    if (compStartAt && subDeadlineAt && new Date(compStartAt) >= new Date(subDeadlineAt)) {
      setCompFormError("Competition start must be before submission deadline.");
      return;
    }
    if (subDeadlineAt && compEndAt && new Date(subDeadlineAt) > new Date(compEndAt)) {
      setCompFormError("Submission deadline must be on or before competition end.");
      return;
    }

    const payload: Record<string, unknown> = {
      title: compTitle.trim(),
      slug:
        compSlug.trim() ||
        compTitle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
      summary: compSummary.trim(),
      description: compDescription.trim() || compSummary.trim(),
      category: compCategory,
      format: compFormat,
      skillLevel: compLevel,
      ...(regStartAt ? { registrationStartAt: new Date(regStartAt).toISOString() } : {}),
      ...(regEndAt ? { registrationEndAt: new Date(regEndAt).toISOString() } : {}),
      ...(compStartAt ? { competitionStartAt: new Date(compStartAt).toISOString() } : {}),
      ...(subDeadlineAt ? { submissionDeadlineAt: new Date(subDeadlineAt).toISOString() } : {}),
      ...(compEndAt ? { competitionEndAt: new Date(compEndAt).toISOString() } : {}),
    };

    try {
      if (editingCompId) {
        await apiFetch(
          `/api/v1/companies/${selectedCompanyId}/competitions/${editingCompId}`,
          { method: "PATCH", body: payload }
        );
        showToast("Competition draft updated", "success");
      } else {
        await apiFetch(`/api/v1/companies/${selectedCompanyId}/competitions`, {
          method: "POST",
          body: payload,
        });
        showToast("Draft competition created", "success");
      }
      resetCompForm();
      loadCompanyData(selectedCompanyId);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "Could not save competition";
      setCompFormError(msg);
      showToast(msg, "error");
    }
  };

  const handlePublishCompetition = async (compId: string) => {
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${compId}/publish`,
        { method: "POST", body: {} }
      );
      showToast("Competition published", "success");
      loadCompanyData(selectedCompanyId);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Publish failed", "error");
    }
  };

  const loadSubmissions = () => {
    if (!selectedCompanyId || !selectedCompId) return;
    setSubmissionsLoading(true);
    setSubmissionsError("");
    apiFetch<{
      submissions?: Array<{
        id: string;
        ownerType: string;
        status: string;
        versions?: Array<{
          versionNumber: number;
          description: string;
          repositoryUrl?: string | null;
          demoUrl?: string | null;
        }>;
      }>;
    }>(`/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/submissions`)
      .then((res) => setCompanySubmissions(res.submissions ?? []))
      .catch((err) => {
        setCompanySubmissions([]);
        setSubmissionsError(
          err instanceof ApiError
            ? err.message
            : "Submissions are locked until after the submission deadline."
        );
      })
      .finally(() => setSubmissionsLoading(false));
  };

  const handleAssignJudge = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !selectedCompId) return;
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/judges`,
        { method: "POST", body: { judgeUserId: judgeUserId.trim() } }
      );
      setJudgeUserId("");
      showToast("Judge assigned", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Judge assignment failed", "error");
    }
  };

  const handleAddCriterion = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !selectedCompId) return;
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/criteria`,
        {
          method: "PUT",
          body: {
            criteria: [
              {
                name: criterionName.trim(),
                maxScore: 100,
                weightPercent: Number(criterionWeight),
              },
            ],
          },
        }
      );
      setCriterionName("");
      showToast("Criteria updated", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not update criteria", "error");
    }
  };

  const handlePrepareResults = async () => {
    if (!selectedCompanyId || !selectedCompId) return;
    try {
      const res = await apiFetch<{ result?: { id: string } }>(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/results/prepare`,
        { method: "POST", body: {} }
      );
      if (res.result?.id) setResultIdInput(res.result.id);
      showToast("Results prepared", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not prepare results", "error");
    }
  };

  const handleApproveResults = async () => {
    if (!selectedCompanyId || !selectedCompId || !resultIdInput.trim()) return;
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/results/${resultIdInput.trim()}/approve`,
        { method: "POST", body: {} }
      );
      showToast("Results approved by Company Owner", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not approve results", "error");
    }
  };

  const handleCreatePrize = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !selectedCompId) return;
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/prizes`,
        {
          method: "POST",
          body: {
            name: prizeName.trim(),
            type: prizeType,
            value: Number(prizeValue),
            currency: prizeCurrency.trim(),
            eligibleRank: Number(prizeRank),
          },
        }
      );
      setPrizeName("");
      showToast("Prize created", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not create prize", "error");
    }
  };

  const loadPayouts = () => {
    if (!selectedCompanyId || !selectedCompId) return;
    apiFetch<{ payouts?: Array<{ id: string; amount: string | number; currency: string; status: string }> }>(
      `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/payouts`
    )
      .then((res) => setPayouts(res.payouts ?? []))
      .catch(() => setPayouts([]));
  };

  const handlePayoutAction = async (
    payoutId: string,
    action: "approve" | "execute" | "fail"
  ) => {
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/payouts/${payoutId}/${action}`,
        {
          method: "POST",
          body:
            action === "execute"
              ? { externalReferenceId: `MANUAL-${Date.now()}` }
              : action === "fail"
                ? { failureReason: "Marked failed by Company Owner" }
                : {},
        }
      );
      showToast(`Payout ${action}d`, "success");
      loadPayouts();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : `Payout ${action} failed`, "error");
    }
  };

  const handleRequestCancellation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || !selectedCompId) return;
    try {
      await apiFetch(
        `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/cancellation-requests`,
        { method: "POST", body: { reason: cancelReason.trim() } }
      );
      setCancelReason("");
      showToast("Cancellation request submitted", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Request failed", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Company Console</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Manage your company, verification, team, competitions, judging, results, and
            payouts.
          </p>
        </div>

        <Card>
          <h2 className="mb-3 font-heading text-base font-semibold">Create a Company</h2>
          <form onSubmit={handleCreateCompany} className="grid gap-3 sm:grid-cols-3">
            <Input
              placeholder="Company Name"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
            <Input
              placeholder="company-slug"
              required
              value={companySlug}
              onChange={(e) => setCompanySlug(e.target.value)}
            />
            <Button type="submit">Create Company</Button>
          </form>
        </Card>

        {memberships.length > 0 && (
          <>
            <Card className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <Select
                  label="Active Company"
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                >
                  {memberships.map((m) => (
                    <option key={m.companyId} value={m.companyId}>
                      {m.company?.name || m.companyId} ({m.role})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["overview", "members", "competitions", "results", "governance"] as TabKey[]).map(
                  (t) => (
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
            </Card>

            {tab === "overview" && (
              <Card>
                <h2 className="mb-4 font-heading text-base font-semibold">
                  Submit Company Verification
                </h2>
                <form onSubmit={handleSubmitVerification} className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Legal Name"
                    required
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                  />
                  <Input
                    label="Registration Number"
                    required
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                  />
                  <Input
                    label="Country"
                    required
                    value={regCountry}
                    onChange={(e) => setRegCountry(e.target.value)}
                  />
                  <Input
                    label="Official Website"
                    type="url"
                    required
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Registered Address"
                      required
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit">Submit Verification</Button>
                  </div>
                </form>
              </Card>
            )}

            {tab === "members" && (
              <div className="space-y-6">
                {isOwner && (
                  <Card>
                    <h2 className="mb-3 font-heading text-base font-semibold">
                      Invite Company Member (Owner Only)
                    </h2>
                    <form onSubmit={handleInviteMember} className="grid gap-3 sm:grid-cols-3">
                      <Input
                        type="email"
                        required
                        placeholder="teammate@company.com"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                      />
                      <Select
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value)}
                      >
                        <option value="COMPANY_MANAGER">Company Manager</option>
                        <option value="COMPANY_OWNER">Company Owner</option>
                      </Select>
                      <Button type="submit">Send Invitation</Button>
                    </form>
                  </Card>
                )}

                <Card>
                  <h2 className="mb-3 font-heading text-base font-semibold">Members</h2>
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-lg border border-[var(--border-default)] p-3"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            {m.user?.name || m.userId}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">{m.user?.email}</p>
                        </div>
                        <div className="flex gap-2">
                          <Badge>{m.role}</Badge>
                          <Badge variant={m.status === "ACTIVE" ? "success" : "default"}>
                            {m.status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}

            {tab === "competitions" && (
              <div className="space-y-6">
                <Card>
                  <h2 className="mb-4 font-heading text-base font-semibold">
                    {editingCompId ? "Edit Competition Draft" : "Create Competition Draft"}
                  </h2>
                  <form onSubmit={handleSaveCompetition} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Competition Title"
                        required
                        value={compTitle}
                        onChange={(e) => setCompTitle(e.target.value)}
                      />
                      <Input
                        label="Slug"
                        placeholder="auto-generated-if-empty"
                        value={compSlug}
                        onChange={(e) => setCompSlug(e.target.value)}
                      />
                    </div>
                    <Textarea
                      label="Short Summary"
                      required
                      rows={2}
                      value={compSummary}
                      onChange={(e) => setCompSummary(e.target.value)}
                    />
                    <Textarea
                      label="Description"
                      rows={3}
                      value={compDescription}
                      onChange={(e) => setCompDescription(e.target.value)}
                    />
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Select
                        label="Category"
                        value={compCategory}
                        onChange={(e) => setCompCategory(e.target.value)}
                      >
                        <option value="AI_ML">AI & ML</option>
                        <option value="WEB_APP">Web App</option>
                        <option value="MOBILE">Mobile</option>
                        <option value="DATA_SCIENCE">Data Science</option>
                        <option value="CYBERSECURITY">Cybersecurity</option>
                        <option value="OTHER">Other</option>
                      </Select>
                      <Select
                        label="Format"
                        value={compFormat}
                        onChange={(e) => setCompFormat(e.target.value)}
                      >
                        <option value="SOLO">SOLO</option>
                        <option value="TEAM">TEAM</option>
                      </Select>
                      <Select
                        label="Skill Level"
                        value={compLevel}
                        onChange={(e) => setCompLevel(e.target.value)}
                      >
                        <option value="BEGINNER">BEGINNER</option>
                        <option value="INTERMEDIATE">INTERMEDIATE</option>
                        <option value="ADVANCED">ADVANCED</option>
                      </Select>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <Input
                        label="Registration Start"
                        type="datetime-local"
                        value={regStartAt}
                        onChange={(e) => setRegStartAt(e.target.value)}
                      />
                      <Input
                        label="Registration Deadline"
                        type="datetime-local"
                        value={regEndAt}
                        onChange={(e) => setRegEndAt(e.target.value)}
                      />
                      <Input
                        label="Competition Start"
                        type="datetime-local"
                        value={compStartAt}
                        onChange={(e) => setCompStartAt(e.target.value)}
                      />
                      <Input
                        label="Submission Deadline"
                        type="datetime-local"
                        value={subDeadlineAt}
                        onChange={(e) => setSubDeadlineAt(e.target.value)}
                      />
                      <Input
                        label="Competition End"
                        type="datetime-local"
                        value={compEndAt}
                        onChange={(e) => setCompEndAt(e.target.value)}
                      />
                    </div>
                    {compFormError && (
                      <div
                        role="alert"
                        className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text)]"
                      >
                        {compFormError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Button type="submit">
                        {editingCompId ? "Save Changes" : "Create Draft"}
                      </Button>
                      {editingCompId && (
                        <Button type="button" variant="outline" onClick={resetCompForm}>
                          Cancel Edit
                        </Button>
                      )}
                    </div>
                  </form>
                </Card>

                <Card>
                  <h2 className="mb-3 font-heading text-base font-semibold">
                    Company Competitions
                  </h2>
                  {competitions.length === 0 ? (
                    <p className="text-sm text-[var(--text-secondary)]">
                      No competitions created yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {competitions.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] p-3"
                        >
                          <div>
                            <p className="font-medium">{c.title}</p>
                            <p className="text-xs text-[var(--text-muted)]">{c.format}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge>{c.status}</Badge>
                            {c.status === "DRAFT" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingCompId(c.id);
                                    setCompTitle(c.title);
                                    setCompSlug(c.slug ?? "");
                                    setCompSummary(c.summary ?? "");
                                    setCompDescription(c.description ?? "");
                                    setCompCategory(c.category ?? "AI_ML");
                                    setCompFormat(c.format);
                                    setCompLevel(c.skillLevel ?? "INTERMEDIATE");
                                    setRegStartAt(
                                      c.registrationStartAt
                                        ? c.registrationStartAt.slice(0, 16)
                                        : ""
                                    );
                                    setRegEndAt(
                                      c.registrationEndAt ? c.registrationEndAt.slice(0, 16) : ""
                                    );
                                    setCompStartAt(
                                      c.competitionStartAt
                                        ? c.competitionStartAt.slice(0, 16)
                                        : ""
                                    );
                                    setSubDeadlineAt(
                                      c.submissionDeadlineAt
                                        ? c.submissionDeadlineAt.slice(0, 16)
                                        : ""
                                    );
                                    setCompEndAt(
                                      c.competitionEndAt ? c.competitionEndAt.slice(0, 16) : ""
                                    );
                                  }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => handlePublishCompetition(c.id)}
                                >
                                  Publish
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {competitions.length > 0 && (
                  <Card className="space-y-4">
                    <Select
                      label="Manage Judging for Competition"
                      value={selectedCompId}
                      onChange={(e) => setSelectedCompId(e.target.value)}
                    >
                      {competitions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </Select>

                    <form onSubmit={handleAssignJudge} className="flex gap-2">
                      <div className="flex-1">
                        <Input
                          placeholder="Judge User ID (UUID)"
                          required
                          value={judgeUserId}
                          onChange={(e) => setJudgeUserId(e.target.value)}
                        />
                      </div>
                      <Button type="submit" size="sm">
                        Assign Judge
                      </Button>
                    </form>

                    <form onSubmit={handleAddCriterion} className="grid gap-2 sm:grid-cols-3">
                      <Input
                        placeholder="Criterion Name"
                        required
                        value={criterionName}
                        onChange={(e) => setCriterionName(e.target.value)}
                      />
                      <Input
                        type="number"
                        placeholder="Weight %"
                        required
                        value={criterionWeight}
                        onChange={(e) => setCriterionWeight(e.target.value)}
                      />
                      <Button type="submit" size="sm" variant="secondary">
                        Save Criterion
                      </Button>
                    </form>
                  </Card>
                )}

                {competitions.length > 0 && (
                  <Card className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-heading text-base font-semibold">
                        Competition Submissions (Post-Deadline)
                      </h2>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={loadSubmissions}
                        disabled={submissionsLoading}
                      >
                        {submissionsLoading ? "Loading..." : "Load Submissions"}
                      </Button>
                    </div>
                    {submissionsError ? (
                      <div
                        role="alert"
                        className="rounded-lg bg-[var(--status-warning-bg)] px-3 py-2 text-xs text-[var(--status-warning-text)]"
                      >
                        {submissionsError}
                      </div>
                    ) : companySubmissions.length === 0 ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        No submissions loaded yet. Click &ldquo;Load Submissions&rdquo; after
                        the submission deadline.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {companySubmissions.map((s) => {
                          const latest = s.versions?.[0];
                          return (
                            <div
                              key={s.id}
                              className="rounded-lg border border-[var(--border-default)] p-3 text-sm"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-medium">{s.id}</span>
                                <Badge>{s.status}</Badge>
                              </div>
                              {latest && (
                                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                  v{latest.versionNumber}: {latest.description}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}
              </div>
            )}

            {tab === "results" && (
              <div className="space-y-6">
                <Card className="space-y-4">
                  <h2 className="font-heading text-base font-semibold">
                    Results Preparation & Approval
                  </h2>
                  {competitions.length > 0 ? (
                    <>
                      <Select
                        label="Competition"
                        value={selectedCompId}
                        onChange={(e) => setSelectedCompId(e.target.value)}
                      >
                        {competitions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </Select>
                      <div className="flex flex-wrap gap-2">
                        <Button onClick={handlePrepareResults}>Prepare Results</Button>
                        {isOwner && (
                          <div className="flex flex-1 gap-2">
                            <Input
                              placeholder="Result ID to approve"
                              value={resultIdInput}
                              onChange={(e) => setResultIdInput(e.target.value)}
                            />
                            <Button variant="secondary" onClick={handleApproveResults}>
                              Approve Results (Owner)
                            </Button>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[var(--text-secondary)]">
                      Create a competition first to manage results and payouts.
                    </p>
                  )}
                </Card>

                {competitions.length > 0 && (
                  <Card className="space-y-4">
                    <h2 className="font-heading text-base font-semibold">
                      Prize Configuration
                    </h2>
                    <form onSubmit={handleCreatePrize} className="grid gap-3 sm:grid-cols-5">
                      <Input
                        placeholder="Prize Name"
                        required
                        value={prizeName}
                        onChange={(e) => setPrizeName(e.target.value)}
                      />
                      <Select value={prizeType} onChange={(e) => setPrizeType(e.target.value)}>
                        <option value="CASH">CASH</option>
                        <option value="NON_CASH">NON_CASH</option>
                      </Select>
                      <Input
                        type="number"
                        placeholder="Value"
                        value={prizeValue}
                        onChange={(e) => setPrizeValue(e.target.value)}
                      />
                      <Input
                        placeholder="Currency"
                        value={prizeCurrency}
                        onChange={(e) => setPrizeCurrency(e.target.value)}
                      />
                      <Input
                        type="number"
                        min={1}
                        max={3}
                        placeholder="Rank"
                        value={prizeRank}
                        onChange={(e) => setPrizeRank(e.target.value)}
                      />
                      <div className="sm:col-span-5">
                        <Button type="submit" size="sm">
                          Add Prize
                        </Button>
                      </div>
                    </form>
                    <div className="border-t border-[var(--border-default)] pt-4">
                      <h3 className="mb-2 text-sm font-semibold">Allocate Prize to Winner</h3>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Input
                          placeholder="Prize ID"
                          value={allocPrizeId}
                          onChange={(e) => setAllocPrizeId(e.target.value)}
                        />
                        <Input
                          placeholder="Winner ID"
                          value={allocWinnerId}
                          onChange={(e) => setAllocWinnerId(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            if (!allocPrizeId.trim() || !allocWinnerId.trim()) return;
                            try {
                              await apiFetch(
                                `/api/v1/companies/${selectedCompanyId}/competitions/${selectedCompId}/prizes/${allocPrizeId.trim()}/allocate`,
                                {
                                  method: "POST",
                                  body: { winnerId: allocWinnerId.trim() },
                                }
                              );
                              showToast("Prize allocated to winner", "success");
                              setAllocPrizeId("");
                              setAllocWinnerId("");
                            } catch (err) {
                              showToast(
                                err instanceof ApiError ? err.message : "Allocation failed",
                                "error"
                              );
                            }
                          }}
                        >
                          Allocate Prize
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}

                {competitions.length > 0 && (
                  <Card className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-heading text-base font-semibold">
                        Payout History & Execution
                      </h2>
                      <Button size="sm" variant="outline" onClick={loadPayouts}>
                        Refresh Payouts
                      </Button>
                    </div>
                    {payouts.length === 0 ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        No payouts loaded for this competition.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {payouts.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] p-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">
                                {p.amount} {p.currency}
                              </p>
                              <Badge>{p.status}</Badge>
                            </div>
                            {isOwner && (
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handlePayoutAction(p.id, "approve")}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => handlePayoutAction(p.id, "execute")}
                                >
                                  Record Execution
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => handlePayoutAction(p.id, "fail")}
                                >
                                  Mark Failed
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
            )}

            {tab === "governance" && (
              <Card className="space-y-4">
                <h2 className="font-heading text-base font-semibold">
                  Competition Cancellation Request {isOwner ? "(Owner)" : ""}
                </h2>
                {isOwner && competitions.length > 0 ? (
                  <form onSubmit={handleRequestCancellation} className="space-y-3">
                    <Select
                      label="Competition"
                      value={selectedCompId}
                      onChange={(e) => setSelectedCompId(e.target.value)}
                    >
                      {competitions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </Select>
                    <Textarea
                      label="Cancellation Reason"
                      required
                      rows={2}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                    />
                    <Button type="submit" variant="danger">
                      Submit Cancellation Request
                    </Button>
                  </form>
                ) : (
                  <p className="text-sm text-[var(--text-secondary)]">
                    Only Company Owners can submit competition cancellation requests.
                  </p>
                )}

                {cancellations.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--border-default)] pt-3">
                    {cancellations.map((cr) => (
                      <div
                        key={cr.id}
                        className="flex items-center justify-between rounded border border-[var(--border-default)] p-2.5 text-sm"
                      >
                        <span>{cr.reason}</span>
                        <Badge>{cr.status}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
