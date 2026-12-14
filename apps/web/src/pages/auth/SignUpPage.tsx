import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { apiFetch, ApiError } from "../../lib/api-client";

export function SignUpPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/auth/sign-up/email", {
        method: "POST",
        body: {
          name: name.trim(),
          email: email.trim(),
          password,
        },
      });
      setSuccess(true);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Unable to create account."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
        <Card>
          <h1 className="font-heading text-2xl font-bold">Join QUESTRA</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Participant access is always free. Build. Compete. Get Recognized.
          </p>

          {success ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-lg bg-[var(--status-success-bg)] p-4 text-sm text-[var(--status-success-text)]">
                Account created! Please check your email (or the API server logs in
                development) for your verification link before signing in.
              </div>
              <Link to="/sign-in" className="block">
                <Button className="w-full">Go to Sign In</Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <Input
                label="Full Name"
                name="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
              />
              <Input
                label="Email"
                type="email"
                name="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
              <Input
                label="Password"
                type="password"
                name="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />

              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-text)]"
                >
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Creating account..." : "Create Account"}
              </Button>
            </form>
          )}

          <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
            Already have an account?{" "}
            <Link to="/sign-in" className="font-semibold text-[var(--text-primary)] underline">
              Sign In
            </Link>
          </p>
        </Card>
      </div>
    </PublicLayout>
  );
}
