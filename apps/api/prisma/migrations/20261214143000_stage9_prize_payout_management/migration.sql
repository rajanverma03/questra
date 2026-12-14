-- ============================================================================
-- Stage 9: Prize & Payout Management
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'PRIZE_ALLOCATED';
ALTER TYPE "notification_type" ADD VALUE 'PAYOUT_COMPLETED';
ALTER TYPE "notification_type" ADD VALUE 'PAYOUT_MANUAL_REVIEW';

CREATE TYPE "prize_type" AS ENUM ('CASH', 'NON_CASH');
CREATE TYPE "payout_status" AS ENUM ('PENDING', 'APPROVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'MANUAL_REVIEW_REQUIRED');

CREATE TABLE "competition_prizes" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "prize_type" "prize_type" NOT NULL,
  "amount_minor" INTEGER,
  "currency" TEXT,
  "eligible_rank" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_prizes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "competition_prizes_competition_id_eligible_rank_idx"
  ON "competition_prizes" ("competition_id", "eligible_rank");

ALTER TABLE "competition_prizes"
  ADD CONSTRAINT "competition_prizes_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cp_rank" CHECK ("eligible_rank" BETWEEN 1 AND 3),
  ADD CONSTRAINT "chk_cp_cash_value"
    CHECK (
      ("prize_type" = 'CASH' AND "amount_minor" IS NOT NULL AND "amount_minor" > 0 AND "currency" IS NOT NULL) OR
      ("prize_type" = 'NON_CASH' AND "amount_minor" IS NULL AND "currency" IS NULL)
    );

CREATE TABLE "winner_prize_allocations" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "result_id" TEXT NOT NULL,
  "winner_id" TEXT NOT NULL,
  "prize_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "winner_prize_allocations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_wpa_winner_prize" ON "winner_prize_allocations" ("winner_id", "prize_id");
CREATE INDEX "winner_prize_allocations_competition_id_result_id_idx"
  ON "winner_prize_allocations" ("competition_id", "result_id");

ALTER TABLE "winner_prize_allocations"
  ADD CONSTRAINT "winner_prize_allocations_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "winner_prize_allocations_result_id_fkey"
    FOREIGN KEY ("result_id") REFERENCES "competition_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "winner_prize_allocations_winner_id_fkey"
    FOREIGN KEY ("winner_id") REFERENCES "competition_winners"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "winner_prize_allocations_prize_id_fkey"
    FOREIGN KEY ("prize_id") REFERENCES "competition_prizes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "payouts" (
  "id" TEXT NOT NULL,
  "allocation_id" TEXT NOT NULL,
  "recipient_user_id" TEXT NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "payout_status" NOT NULL DEFAULT 'PENDING',
  "approved_by_id" TEXT,
  "executed_by_id" TEXT,
  "approved_at" TIMESTAMP(3),
  "executed_at" TIMESTAMP(3),
  "external_reference" TEXT,
  "failure_reason" TEXT,
  "manual_review_required" BOOLEAN NOT NULL DEFAULT false,
  "manual_review_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payouts_allocation_id_key" ON "payouts" ("allocation_id");
CREATE INDEX "payouts_recipient_user_id_status_idx" ON "payouts" ("recipient_user_id", "status");
CREATE INDEX "payouts_status_manual_review_required_idx" ON "payouts" ("status", "manual_review_required");
CREATE UNIQUE INDEX "uq_payouts_external_ref" ON "payouts" ("external_reference") WHERE "external_reference" IS NOT NULL;

ALTER TABLE "payouts"
  ADD CONSTRAINT "payouts_allocation_id_fkey"
    FOREIGN KEY ("allocation_id") REFERENCES "winner_prize_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "payouts_recipient_user_id_fkey"
    FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "payouts_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "payouts_executed_by_id_fkey"
    FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_payouts_amount" CHECK ("amount_minor" >= 0);
