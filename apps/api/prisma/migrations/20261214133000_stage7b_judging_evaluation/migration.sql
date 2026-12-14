-- ============================================================================
-- Stage 7b: Judging & Evaluation
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'JUDGE_ASSIGNED';
ALTER TYPE "notification_type" ADD VALUE 'EVALUATION_SUBMITTED';

CREATE TYPE "judge_assignment_status" AS ENUM ('ACTIVE', 'REVOKED');
CREATE TYPE "evaluation_status" AS ENUM ('DRAFT', 'SUBMITTED');

ALTER TABLE "competitions" ADD COLUMN "criteria_finalized_at" TIMESTAMP(3);

CREATE TABLE "competition_judge_assignments" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "judge_id" TEXT NOT NULL,
  "assigned_by_id" TEXT NOT NULL,
  "status" "judge_assignment_status" NOT NULL DEFAULT 'ACTIVE',
  "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_judge_assignments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "competition_judge_assignments_competition_id_status_idx" ON "competition_judge_assignments" ("competition_id", "status");
CREATE INDEX "competition_judge_assignments_judge_id_status_idx" ON "competition_judge_assignments" ("judge_id", "status");
CREATE UNIQUE INDEX "uq_cja_active" ON "competition_judge_assignments" ("competition_id", "judge_id") WHERE "status" = 'ACTIVE';

ALTER TABLE "competition_judge_assignments"
  ADD CONSTRAINT "competition_judge_assignments_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_judge_assignments_judge_id_fkey"
    FOREIGN KEY ("judge_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_judge_assignments_assigned_by_id_fkey"
    FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "competition_evaluation_criteria" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "max_score" INTEGER NOT NULL,
  "weight" INTEGER NOT NULL,
  "display_order" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "competition_evaluation_criteria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "competition_evaluation_criteria_competition_id_display_order_idx" ON "competition_evaluation_criteria" ("competition_id", "display_order");

ALTER TABLE "competition_evaluation_criteria"
  ADD CONSTRAINT "competition_evaluation_criteria_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cec_positive" CHECK ("max_score" > 0 AND "weight" > 0 AND "weight" <= 100);

CREATE TABLE "competition_evaluations" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "submission_id" TEXT NOT NULL,
  "assignment_id" TEXT NOT NULL,
  "judge_id" TEXT NOT NULL,
  "status" "evaluation_status" NOT NULL DEFAULT 'DRAFT',
  "weighted_total" DOUBLE PRECISION,
  "feedback" TEXT,
  "private_notes" TEXT,
  "submitted_at" TIMESTAMP(3),
  "locked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_evaluations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_ce_submission_judge" ON "competition_evaluations" ("submission_id", "judge_id");
CREATE INDEX "competition_evaluations_competition_id_status_idx" ON "competition_evaluations" ("competition_id", "status");

ALTER TABLE "competition_evaluations"
  ADD CONSTRAINT "competition_evaluations_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_evaluations_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_evaluations_assignment_id_fkey"
    FOREIGN KEY ("assignment_id") REFERENCES "competition_judge_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_evaluations_judge_id_fkey"
    FOREIGN KEY ("judge_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION fn_ce_submitted_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'SUBMITTED' THEN
    RAISE EXCEPTION 'Submitted CompetitionEvaluation records are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_ce_submitted_immutable"
  BEFORE UPDATE OR DELETE ON "competition_evaluations"
  FOR EACH ROW
  EXECUTE FUNCTION fn_ce_submitted_immutable();

CREATE TABLE "competition_evaluation_scores" (
  "id" TEXT NOT NULL,
  "evaluation_id" TEXT NOT NULL,
  "criterion_id" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  CONSTRAINT "competition_evaluation_scores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_ces_evaluation_criterion" ON "competition_evaluation_scores" ("evaluation_id", "criterion_id");

ALTER TABLE "competition_evaluation_scores"
  ADD CONSTRAINT "competition_evaluation_scores_evaluation_id_fkey"
    FOREIGN KEY ("evaluation_id") REFERENCES "competition_evaluations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_evaluation_scores_criterion_id_fkey"
    FOREIGN KEY ("criterion_id") REFERENCES "competition_evaluation_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
