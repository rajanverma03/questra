import { Link } from "react-router-dom";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";

const steps = [
  {
    step: "01",
    title: "Create Your Free Account",
    desc: "Sign up and verify your email. Participant access to every competition on QUESTRA is 100% free.",
  },
  {
    step: "02",
    title: "Register Solo or Form a Team",
    desc: "Join solo competitions directly or create a team and invite teammates before registration closes.",
  },
  {
    step: "03",
    title: "Submit Versioned Work",
    desc: "Submit your repository, demo, video, and AI disclosure. Every revision is immutably versioned until the deadline.",
  },
  {
    step: "04",
    title: "Get Judged & Recognized",
    desc: "Independent judges score against published rubrics. View your feedback, appeal if needed, and receive verified prizes.",
  },
];

export function HowItWorksPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <h1 className="font-heading text-3xl font-bold sm:text-4xl">How QUESTRA Works</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            From discovery to verified recognition in four transparent steps.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          {steps.map((s) => (
            <Card key={s.step}>
              <span className="font-accent text-2xl text-[var(--text-muted)]">{s.step}</span>
              <h2 className="mt-2 font-heading text-lg font-bold">{s.title}</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">{s.desc}</p>
            </Card>
          ))}
        </div>

        <div className="mt-10 text-center">
          <Link to="/competitions">
            <Button size="lg">Browse Open Competitions</Button>
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}
