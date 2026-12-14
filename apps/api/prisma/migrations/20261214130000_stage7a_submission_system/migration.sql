-- ============================================================================
-- Stage 7a: Submission System
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'SUBMISSION_CREATED';
ALTER TYPE "notification_type" ADD VALUE 'SUBMISSION_WITHDRAWN';

CREATE TYPE "submission_owner_type" AS ENUM ('SOLO', 'TEAM');
CREATE TYPE "submission_status" AS ENUM ('SUBMITTED', 'WITHDRAWN', 'DISQUALIFIED');

CREATE TABLE "competition_submissions" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "owner_type" "submission_owner_type" NOT NULL,
  "solo_registration_id" TEXT,
  "team_registration_id" TEXT,
  "status" "submission_status" NOT NULL DEFAULT 'SUBMITTED',
  "withdrawn_at" TIMESTAMP(3),
  "withdrawal_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_submissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "competition_submissions_solo_registration_id_key" ON "competition_submissions" ("solo_registration_id");
CREATE UNIQUE INDEX "competition_submissions_team_registration_id_key" ON "competition_submissions" ("team_registration_id");
CREATE INDEX "competition_submissions_competition_id_status_idx" ON "competition_submissions" ("competition_id", "status");

ALTER TABLE "competition_submissions"
  ADD CONSTRAINT "competition_submissions_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_submissions_solo_registration_id_fkey"
    FOREIGN KEY ("solo_registration_id") REFERENCES "competition_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_submissions_team_registration_id_fkey"
    FOREIGN KEY ("team_registration_id") REFERENCES "competition_team_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_cs_owner_xor"
    CHECK (
      ("owner_type" = 'SOLO' AND "solo_registration_id" IS NOT NULL AND "team_registration_id" IS NULL) OR
      ("owner_type" = 'TEAM' AND "team_registration_id" IS NOT NULL AND "solo_registration_id" IS NULL)
    );

CREATE TABLE "submission_versions" (
  "id" TEXT NOT NULL,
  "submission_id" TEXT NOT NULL,
  "version_number" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "repository_url" TEXT,
  "demo_url" TEXT,
  "video_url" TEXT,
  "document_url" TEXT,
  "ai_assistance_disclosure" TEXT,
  "created_by_id" TEXT NOT NULL,
  "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "submission_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_sv_submission_version" ON "submission_versions" ("submission_id", "version_number");

ALTER TABLE "submission_versions"
  ADD CONSTRAINT "submission_versions_submission_id_fkey"
    FOREIGN KEY ("submission_id") REFERENCES "competition_submissions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "submission_versions_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE OR REPLACE FUNCTION fn_sv_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'submission_versions is immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_sv_immutable"
  BEFORE UPDATE OR DELETE ON "submission_versions"
  FOR EACH ROW
  EXECUTE FUNCTION fn_sv_immutable();

CREATE TRIGGER "trg_sv_no_truncate"
  BEFORE TRUNCATE ON "submission_versions"
  FOR EACH STATEMENT
  EXECUTE FUNCTION fn_sv_immutable();

CREATE TABLE "submission_attachments" (
  "id" TEXT NOT NULL,
  "submission_version_id" TEXT NOT NULL,
  "original_filename" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "storage_key" TEXT NOT NULL,
  "uploaded_by_id" TEXT NOT NULL,
  "status" "file_status" NOT NULL DEFAULT 'PENDING_UPLOAD',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "submission_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "submission_attachments_storage_key_key" ON "submission_attachments" ("storage_key");
CREATE INDEX "submission_attachments_submission_version_id_idx" ON "submission_attachments" ("submission_version_id");

ALTER TABLE "submission_attachments"
  ADD CONSTRAINT "submission_attachments_submission_version_id_fkey"
    FOREIGN KEY ("submission_version_id") REFERENCES "submission_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "submission_attachments_uploaded_by_id_fkey"
    FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
