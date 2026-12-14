-- ============================================================================
-- Stage 8: Results, Winners & Appeals
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'RESULTS_PUBLISHED';
ALTER TYPE "notification_type" ADD VALUE 'RESULTS_RETRACTED';
ALTER TYPE "notification_type" ADD VALUE 'APPEAL_SUBMITTED';
ALTER TYPE "notification_type" ADD VALUE 'APPEAL_DECIDED';

CREATE TYPE "result_status" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PUBLISHED', 'RETRACTED');
CREATE TYPE "appeal_category" AS ENUM ('PROCEDURAL_ERROR', 'ELIGIBILITY', 'CONFLICT_OF_INTEREST', 'SCORE_CALCULATION');
CREATE TYPE "appeal_status" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'UPHELD', 'REJECTED', 'CORRECTION_REQUIRED');

CREATE TABLE "competition_results" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "version_number" INTEGER NOT NULL,
  "status" "result_status" NOT NULL DEFAULT 'DRAFT',
  "created_by_id" TEXT NOT NULL,
  "approved_by_id" TEXT,
  "published_by_id" TEXT,
  "approved_at" TIMESTAMP(3),
  "published_at" TIMESTAMP(3),
  "retracted_at" TIMESTAMP(3),
  "retraction_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_results_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_cres_comp_version" ON "competition_results" ("competition_id", "version_number");
CREATE INDEX "competition_results_competition_id_status_idx" ON "competition_results" ("competition_id", "status");
CREATE UNIQUE INDEX "uq_cres_one_published" ON "competition_results" ("competition_id") WHERE "status" = 'PUBLISHED';

ALTER TABLE "competition_results"
  ADD CONSTRAINT "competition_results_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_results_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_results_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_results_published_by_id_fkey"
    FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "competition_winners" (
  "id" TEXT NOT NULL,
  "result_id" TEXT NOT NULL,
  "submission_id" TEXT NOT NULL,
  "rank" INTEGER NOT NULL,
  "final_score" DOUBLE PRECISION NOT NULL,
  "award_title" TEXT NOT NULL,
  "prize_description" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "competition_winners_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_cw_result_rank" ON "competition_winners" ("result_id", "rank");
CREATE UNIQUE INDEX "uq_cw_result_submission" ON "competition_winners" ("result_id", "submission_id");

ALTER TABLE "competition_winners"
  ADD CONSTRAINT "competition_winners_result_id_fkey"
    FOREIGN KEY ("result_id") REFERENCES "competition_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_winners_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cw_rank" CHECK ("rank" BETWEEN 1 AND 3);

CREATE TABLE "result_feedbacks" (
  "id" TEXT NOT NULL,
  "result_id" TEXT NOT NULL,
  "submission_id" TEXT NOT NULL,
  "final_score" DOUBLE PRECISION NOT NULL,
  "feedback_text" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "result_feedbacks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_rf_result_submission" ON "result_feedbacks" ("result_id", "submission_id");

ALTER TABLE "result_feedbacks"
  ADD CONSTRAINT "result_feedbacks_result_id_fkey"
    FOREIGN KEY ("result_id") REFERENCES "competition_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "result_feedbacks_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "competition_appeals" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "result_id" TEXT NOT NULL,
  "appellant_id" TEXT NOT NULL,
  "submission_id" TEXT NOT NULL,
  "category" "appeal_category" NOT NULL,
  "explanation" TEXT NOT NULL,
  "evidence_meta" TEXT,
  "status" "appeal_status" NOT NULL DEFAULT 'SUBMITTED',
  "reviewer_id" TEXT,
  "decision_reason" TEXT,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMP(3),
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_appeals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "competition_appeals_competition_id_status_idx" ON "competition_appeals" ("competition_id", "status");
CREATE INDEX "competition_appeals_appellant_id_result_id_category_idx" ON "competition_appeals" ("appellant_id", "result_id", "category");

ALTER TABLE "competition_appeals"
  ADD CONSTRAINT "competition_appeals_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_appeals_result_id_fkey"
    FOREIGN KEY ("result_id") REFERENCES "competition_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_appeals_appellant_id_fkey"
    FOREIGN KEY ("appellant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_appeals_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_appeals_reviewer_id_fkey"
    FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
