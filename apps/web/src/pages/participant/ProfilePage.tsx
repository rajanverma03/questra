import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Textarea } from "../../components/ui/Textarea";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { useAuth } from "../../app/AuthContext";
import { apiFetch, ApiError } from "../../lib/api-client";
import { useToast } from "../../components/ui/Toast";

export function ProfilePage() {
  const { me, refreshSession, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(me?.profile?.displayName ?? "");
  const [headline, setHeadline] = useState(me?.profile?.headline ?? "");
  const [bio, setBio] = useState(me?.profile?.bio ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/v1/me/profile", {
        method: "PATCH",
        body: {
          displayName: displayName.trim() || undefined,
          headline: headline.trim() || undefined,
          bio: bio.trim() || undefined,
        },
      });
      await refreshSession();
      showToast("Profile updated", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to update profile", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleAnonymize = async () => {
    try {
      await apiFetch("/api/v1/me/anonymize", { method: "POST", body: {} });
      await signOut();
      showToast("Account anonymized", "info");
      navigate("/");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not anonymize account", "error");
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-2xl font-bold">Profile & Privacy</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Update your public builder profile or manage account anonymization.
          </p>
        </div>

        <Card>
          <form onSubmit={handleSave} className="space-y-4">
            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <Input
              label="Headline"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Full-stack engineer & AI builder"
            />
            <Textarea
              label="Bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Profile"}
            </Button>
          </form>
        </Card>

        <Card className="border-red-300 dark:border-red-900">
          <h2 className="font-heading text-base font-semibold text-red-600">
            Account Anonymization
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Anonymizing your account revokes all sessions and removes personal details while
            retaining competition integrity records.
          </p>
          <div className="mt-4">
            <Button variant="danger" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
              Anonymize My Account
            </Button>
          </div>
        </Card>

        <Modal
          open={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          title="Confirm Account Anonymization"
        >
          <p className="text-sm text-[var(--text-secondary)]">
            This action is irreversible. Your personal profile will be anonymized and you will
            be signed out immediately.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="outline" onClick={() => setConfirmDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleAnonymize}>
              Confirm Anonymization
            </Button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
}
