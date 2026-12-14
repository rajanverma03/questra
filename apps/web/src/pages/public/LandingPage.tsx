import { Link } from "react-router-dom";
import { ArrowRight, Award, ShieldCheck, Users, Zap } from "lucide-react";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";

export function LandingPage() {
  return (
    <PublicLayout>
      <section className="border-b border-[var(--border-default)] bg-[var(--bg-card)] py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="primary" className="mb-4">
              QUESTRA by Business Labs
            </Badge>
            <h1 className="font-heading text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Build. Compete.{" "}
              <span className="underline decoration-[var(--brand-primary)] decoration-4 underline-offset-4">
                Get Recognized.
              </span>
            </h1>
            <p className="mt-6 text-base text-[var(--text-secondary)] sm:text-lg">
              Join industry-backed competitions, collaborate in teams or solo, submit
              real-world solutions, and earn verified recognition and prizes — always
              free for participants.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link to="/competitions">
                <Button size="lg">
                  Explore Competitions <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/how-it-works">
                <Button size="lg" variant="outline">
                  How It Works
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 text-center">
            <h2 className="font-heading text-2xl font-bold sm:text-3xl">
              Built for Serious Builders & Verified Companies
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Transparent judging, conflict-of-interest safeguards, and auditable results.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <Zap className="mb-3 h-6 w-6 text-[var(--text-primary)]" />
              <h3 className="font-heading text-base font-semibold">Free Participation</h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Every competition on QUESTRA is free for participants. No entry fees.
              </p>
            </Card>
            <Card>
              <Users className="mb-3 h-6 w-6 text-[var(--text-primary)]" />
              <h3 className="font-heading text-base font-semibold">Solo or Team</h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Compete independently or form teams with invite-only membership locks.
              </p>
            </Card>
            <Card>
              <ShieldCheck className="mb-3 h-6 w-6 text-[var(--text-primary)]" />
              <h3 className="font-heading text-base font-semibold">Fair Judging</h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Weighted rubrics, anonymous judge feedback, and strict COI enforcement.
              </p>
            </Card>
            <Card>
              <Award className="mb-3 h-6 w-6 text-[var(--text-primary)]" />
              <h3 className="font-heading text-base font-semibold">Verified Prizes</h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Approved results, formal appeals, and tracked prize payouts.
              </p>
            </Card>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
