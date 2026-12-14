import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { apiFetch, ApiError } from "../../lib/api-client";

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("Verifying your email...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }

    let cancelled = false;
    apiFetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(() => {
        if (!cancelled) {
          setStatus("success");
          setMessage("Your email has been verified. You can now sign in.");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus("error");
          setMessage(
            err instanceof ApiError
              ? err.message
              : "Verification failed or link expired."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16">
        <Card className="text-center">
          <h1 className="font-heading text-2xl font-bold">Email Verification</h1>
          <p className="mt-3 text-sm text-[var(--text-secondary)]">{message}</p>
          {status !== "loading" && (
            <div className="mt-6">
              <Link to="/sign-in">
                <Button className="w-full">Continue to Sign In</Button>
              </Link>
            </div>
          )}
        </Card>
      </div>
    </PublicLayout>
  );
}
