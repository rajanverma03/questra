-- ============================================================================
-- Stage 5: Participant Registration Foundation
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'COMPETITION_REGISTERED';
ALTER TYPE "notification_type" ADD VALUE 'COMPETITION_REGISTRATION_CANCELLED';

CREATE TYPE "registration_status" AS ENUM ('REGISTERED', 'CANCELLED');

CREATE TABLE "competition_registrations" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "status" "registration_status" NOT NULL DEFAULT 'REGISTERED',
  "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelled_at" TIMESTAMP(3),
  "cancellation_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_registrations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_cr_competition_user" ON "competition_registrations" ("competition_id", "user_id");
CREATE INDEX "competition_registrations_user_id_status_idx" ON "competition_registrations" ("user_id", "status");
CREATE INDEX "competition_registrations_competition_id_status_idx" ON "competition_registrations" ("competition_id", "status");

ALTER TABLE "competition_registrations"
  ADD CONSTRAINT "competition_registrations_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_registrations_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cr_status_consistency"
    CHECK (
      ("status" = 'REGISTERED' AND "cancelled_at" IS NULL) OR
      ("status" = 'CANCELLED' AND "cancelled_at" IS NOT NULL)
    );
