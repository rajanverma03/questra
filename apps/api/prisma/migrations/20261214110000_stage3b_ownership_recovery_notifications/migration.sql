-- ============================================================================
-- Stage 3b: Ownership Recovery & Notifications
-- ============================================================================

-- 1. Extend invitation_source enum
ALTER TYPE "invitation_source" ADD VALUE 'OWNERSHIP_RECOVERY';

-- 2. Create Stage 3b enums
CREATE TYPE "ownership_recovery_status" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'COMPLETED');
CREATE TYPE "ownership_recovery_reason_code" AS ENUM ('SOLE_OWNER_UNAVAILABLE', 'DISPUTE_RESOLUTION', 'ACCOUNT_COMPROMISE', 'LEGAL_ORDER');
CREATE TYPE "ownership_recovery_verification_method" AS ENUM ('GOVERNMENT_ID_AND_REGISTRY', 'NOTARIZED_AFFIDAVIT', 'COURT_ORDER', 'DOMAIN_DNS_AND_CORPORATE_EMAIL');
CREATE TYPE "notification_type" AS ENUM ('COMPANY_INVITATION_RECEIVED', 'OWNERSHIP_RECOVERY_INITIATED', 'OWNERSHIP_RECOVERY_DECIDED', 'COMPANY_VERIFICATION_DECIDED');
CREATE TYPE "notification_channel" AS ENUM ('IN_APP', 'EMAIL');

-- 3. Create company_ownership_recoveries
CREATE TABLE "company_ownership_recoveries" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "target_user_id" TEXT NOT NULL,
  "initiated_by_id" TEXT NOT NULL,
  "reason_code" "ownership_recovery_reason_code" NOT NULL,
  "verification_method" "ownership_recovery_verification_method" NOT NULL,
  "evidence_summary" TEXT NOT NULL,
  "external_case_reference" TEXT NOT NULL,
  "status" "ownership_recovery_status" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "approved_by_id" TEXT,
  "decided_at" TIMESTAMP(3),
  "decision_reason" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "company_ownership_recoveries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "company_ownership_recoveries_company_id_status_idx"
  ON "company_ownership_recoveries" ("company_id", "status");
CREATE INDEX "company_ownership_recoveries_target_user_id_status_idx"
  ON "company_ownership_recoveries" ("target_user_id", "status");
CREATE UNIQUE INDEX "uq_cor_one_open"
  ON "company_ownership_recoveries" ("company_id")
  WHERE "status" IN ('PENDING_APPROVAL', 'APPROVED');

ALTER TABLE "company_ownership_recoveries"
  ADD CONSTRAINT "company_ownership_recoveries_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_ownership_recoveries_target_user_id_fkey"
    FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_ownership_recoveries_initiated_by_id_fkey"
    FOREIGN KEY ("initiated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_ownership_recoveries_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cor_actors"
    CHECK (
      "target_user_id" <> "initiated_by_id" AND
      ("approved_by_id" IS NULL OR ("approved_by_id" <> "initiated_by_id" AND "approved_by_id" <> "target_user_id"))
    ),
  ADD CONSTRAINT "chk_cor_lengths"
    CHECK (
      char_length("evidence_summary") BETWEEN 10 AND 2000 AND
      char_length("external_case_reference") BETWEEN 3 AND 120 AND
      ("decision_reason" IS NULL OR char_length("decision_reason") BETWEEN 3 AND 500)
    ),
  ADD CONSTRAINT "chk_cor_status_consistency"
    CHECK (
      ("status" IN ('PENDING_APPROVAL', 'EXPIRED', 'CANCELLED') AND "approved_by_id" IS NULL AND "decided_at" IS NULL) OR
      ("status" = 'REJECTED' AND "approved_by_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "decision_reason" IS NOT NULL) OR
      ("status" IN ('APPROVED', 'COMPLETED') AND "approved_by_id" IS NOT NULL AND "decided_at" IS NOT NULL)
    );

-- 4. Link company_invitations.recovery_request_id -> company_ownership_recoveries.id
ALTER TABLE "company_invitations" ADD COLUMN "recovery_request_id" TEXT;
CREATE UNIQUE INDEX "company_invitations_recovery_request_id_key"
  ON "company_invitations" ("recovery_request_id");

ALTER TABLE "company_invitations"
  ADD CONSTRAINT "company_invitations_recovery_request_id_fkey"
    FOREIGN KEY ("recovery_request_id") REFERENCES "company_ownership_recoveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_ci_source_recovery_linkage"
    CHECK (
      ("source"::text = 'OWNERSHIP_RECOVERY' AND "recovery_request_id" IS NOT NULL AND "role" = 'COMPANY_OWNER') OR
      ("source"::text = 'OWNER_INVITE' AND "recovery_request_id" IS NULL)
    );

-- 5. Create notifications table
CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "type" "notification_type" NOT NULL,
  "channel" "notification_channel" NOT NULL DEFAULT 'IN_APP',
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "dedupe_key" TEXT,
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "notifications" ("dedupe_key");
CREATE INDEX "notifications_user_id_read_at_created_at_idx" ON "notifications" ("user_id", "read_at", "created_at");

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
