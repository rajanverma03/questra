-- ============================================================================
-- Stage 3a: Invitations, Verification, Identity History & Permanent Slug Registry
-- ============================================================================

-- 1. Drop Stage 2 objects dependent on company_verifications.status
DROP TRIGGER IF EXISTS "trg_company_verification_immutable" ON "company_verifications";
DROP INDEX IF EXISTS "uq_company_verifications_one_open";
ALTER TABLE "company_verifications" DROP CONSTRAINT IF EXISTS "chk_company_verification_decision";

-- 2. Create new enums
CREATE TYPE "verification_record_status" AS ENUM ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'REVOKED', 'SUPERSEDED');
CREATE TYPE "identity_change_kind" AS ENUM ('CREATED', 'IDENTITY_CHANGED', 'RESTORED');
CREATE TYPE "invitation_status" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED');
CREATE TYPE "invitation_source" AS ENUM ('OWNER_INVITE');

-- 3. Convert company_verifications.status (VERIFIED -> APPROVED) & preserve notes -> internal_notes
ALTER TABLE "company_verifications"
  ADD COLUMN "is_legacy_backfill" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "legal_name" TEXT,
  ADD COLUMN "registration_number" TEXT,
  ADD COLUMN "registration_country" TEXT,
  ADD COLUMN "registered_address" TEXT,
  ADD COLUMN "official_website" TEXT,
  ADD COLUMN "submitted_company_name" TEXT,
  ADD COLUMN "submitted_slug" TEXT,
  ADD COLUMN "submitted_website" TEXT,
  ADD COLUMN "submitted_by_id" TEXT,
  ADD COLUMN "decision_reason" TEXT,
  ADD COLUMN "internal_notes" TEXT,
  ADD COLUMN "revoked_by_id" TEXT,
  ADD COLUMN "revoked_at" TIMESTAMP(3),
  ADD COLUMN "revocation_reason" TEXT;

UPDATE "company_verifications"
SET
  "internal_notes" = "notes",
  "is_legacy_backfill" = true;

ALTER TABLE "company_verifications"
  ALTER COLUMN "status" DROP DEFAULT,
  ALTER COLUMN "status" TYPE "verification_record_status" USING (
    CASE "status"::text
      WHEN 'VERIFIED' THEN 'APPROVED'::"verification_record_status"
      WHEN 'PENDING' THEN 'PENDING'::"verification_record_status"
      WHEN 'UNDER_REVIEW' THEN 'UNDER_REVIEW'::"verification_record_status"
      WHEN 'REJECTED' THEN 'REJECTED'::"verification_record_status"
      WHEN 'REVOKED' THEN 'REVOKED'::"verification_record_status"
      ELSE 'PENDING'::"verification_record_status"
    END
  ),
  ALTER COLUMN "status" SET DEFAULT 'PENDING'::"verification_record_status";

ALTER TABLE "company_verifications" DROP COLUMN "notes";

-- 4. Preflight data-integrity checks & duplicate APPROVED deduplication
DO $$
DECLARE
  v_unbacked_verified INTEGER;
  v_unbacked_open INTEGER;
BEGIN
  WITH ranked AS (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "company_id" ORDER BY "reviewed_at" DESC NULLS LAST, "created_at" DESC) AS rn
    FROM "company_verifications"
    WHERE "status" = 'APPROVED'
  )
  UPDATE "company_verifications" cv
  SET "status" = 'SUPERSEDED'
  FROM ranked r
  WHERE cv."id" = r."id" AND r.rn > 1;

  SELECT COUNT(*) INTO v_unbacked_verified
  FROM "companies" c
  WHERE c."verification_status" = 'VERIFIED'
    AND NOT EXISTS (
      SELECT 1 FROM "company_verifications" cv
      WHERE cv."company_id" = c."id" AND cv."status" = 'APPROVED'
    );
  IF v_unbacked_verified > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % VERIFIED companies lack an APPROVED verification record', v_unbacked_verified;
  END IF;

  SELECT COUNT(*) INTO v_unbacked_open
  FROM "companies" c
  WHERE c."verification_status" IN ('PENDING', 'UNDER_REVIEW')
    AND NOT EXISTS (
      SELECT 1 FROM "company_verifications" cv
      WHERE cv."company_id" = c."id" AND cv."status" IN ('PENDING', 'UNDER_REVIEW')
    );
  IF v_unbacked_open > 0 THEN
    RAISE EXCEPTION 'Preflight failed: % open-status companies lack an open verification record', v_unbacked_open;
  END IF;
END $$;

-- 5. Recreate open-review unique index & add one-approved-record-per-company index
CREATE UNIQUE INDEX "uq_company_verifications_one_open"
  ON "company_verifications" ("company_id")
  WHERE "status" IN ('PENDING', 'UNDER_REVIEW');

CREATE UNIQUE INDEX "uq_cv_one_approved"
  ON "company_verifications" ("company_id")
  WHERE "status" = 'APPROVED';

CREATE UNIQUE INDEX "uq_cv_id_company"
  ON "company_verifications" ("id", "company_id");

ALTER TABLE "company_verifications"
  ADD CONSTRAINT "company_verifications_submitted_by_id_fkey"
    FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_verifications_revoked_by_id_fkey"
    FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. CompanyMembership composite unique key
CREATE UNIQUE INDEX "uq_cm_id_company_user"
  ON "company_memberships" ("id", "company_id", "user_id");

-- 7. ReservedCompanySlug + backfill + Company composite FK
CREATE TABLE "reserved_company_slugs" (
  "slug" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reserved_company_slugs_pkey" PRIMARY KEY ("slug")
);

CREATE UNIQUE INDEX "uq_rcs_slug_company"
  ON "reserved_company_slugs" ("slug", "company_id");

INSERT INTO "reserved_company_slugs" ("slug", "company_id", "created_at")
SELECT "slug", "id", "created_at" FROM "companies";

ALTER TABLE "companies"
  ADD CONSTRAINT "companies_slug_id_fkey"
  FOREIGN KEY ("slug", "id") REFERENCES "reserved_company_slugs"("slug", "company_id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. VerificationResubmissionGrant
CREATE TABLE "verification_resubmission_grants" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "granted_by_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "consumed_by_verification_id" TEXT,
  "consumed_company_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "verification_resubmission_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "verification_resubmission_grants_consumed_by_verification_i_key"
  ON "verification_resubmission_grants" ("consumed_by_verification_id");
CREATE UNIQUE INDEX "uq_vrg_consumed_ver_company"
  ON "verification_resubmission_grants" ("consumed_by_verification_id", "consumed_company_id");
CREATE INDEX "verification_resubmission_grants_company_id_consumed_at_idx"
  ON "verification_resubmission_grants" ("company_id", "consumed_at");
CREATE UNIQUE INDEX "uq_vrg_one_unconsumed"
  ON "verification_resubmission_grants" ("company_id")
  WHERE "consumed_at" IS NULL;

ALTER TABLE "verification_resubmission_grants"
  ADD CONSTRAINT "verification_resubmission_grants_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "verification_resubmission_grants_granted_by_id_fkey"
    FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "verification_resubmission_grants_consumed_by_verification__fkey"
    FOREIGN KEY ("consumed_by_verification_id", "consumed_company_id")
    REFERENCES "company_verifications"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_vrg_consumed_consistency"
    CHECK (
      ("consumed_at" IS NULL AND "consumed_by_verification_id" IS NULL AND "consumed_company_id" IS NULL) OR
      ("consumed_at" IS NOT NULL AND "consumed_by_verification_id" IS NOT NULL AND "consumed_company_id" = "company_id")
    );

-- 9. CompanyIdentityHistory + backfill
CREATE TABLE "company_identity_history" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "website" TEXT,
  "verification_status_at_change" "company_verification_status" NOT NULL,
  "approved_verification_id" TEXT,
  "changed_by_id" TEXT NOT NULL,
  "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "change_kind" "identity_change_kind" NOT NULL,
  CONSTRAINT "company_identity_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "company_identity_history_company_id_changed_at_idx"
  ON "company_identity_history" ("company_id", "changed_at");

ALTER TABLE "company_identity_history"
  ADD CONSTRAINT "company_identity_history_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "company_identity_history_changed_by_id_fkey"
    FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "company_identity_history_approved_verification_id_company__fkey"
    FOREIGN KEY ("approved_verification_id", "company_id")
    REFERENCES "company_verifications"("id", "company_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

INSERT INTO "company_identity_history" (
  "id", "company_id", "name", "slug", "website",
  "verification_status_at_change", "approved_verification_id", "changed_by_id", "changed_at", "change_kind"
)
SELECT
  'cih_' || c."id",
  c."id",
  c."name",
  c."slug",
  c."website",
  c."verification_status",
  (SELECT cv."id" FROM "company_verifications" cv WHERE cv."company_id" = c."id" AND cv."status" = 'APPROVED' LIMIT 1),
  c."created_by_id",
  c."created_at",
  'CREATED'::"identity_change_kind"
FROM "companies" c;

-- 10. CompanyInvitation
CREATE TABLE "company_invitations" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "invited_email" VARCHAR(254) NOT NULL,
  "role" "company_role" NOT NULL,
  "source" "invitation_source" NOT NULL DEFAULT 'OWNER_INVITE',
  "status" "invitation_status" NOT NULL DEFAULT 'PENDING',
  "expires_at" TIMESTAMP(3) NOT NULL,
  "invited_by_id" TEXT NOT NULL,
  "accepted_by_user_id" TEXT,
  "accepted_company_id" TEXT,
  "membership_id" TEXT,
  "responded_at" TIMESTAMP(3),
  "revoked_by_id" TEXT,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "company_invitations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "company_invitations_invited_email_status_idx"
  ON "company_invitations" ("invited_email", "status");
CREATE INDEX "company_invitations_company_id_status_idx"
  ON "company_invitations" ("company_id", "status");
CREATE UNIQUE INDEX "uq_ci_one_pending"
  ON "company_invitations" ("company_id", "invited_email")
  WHERE "status" = 'PENDING';

ALTER TABLE "company_invitations"
  ADD CONSTRAINT "company_invitations_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_invitations_invited_by_id_fkey"
    FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_invitations_accepted_by_user_id_fkey"
    FOREIGN KEY ("accepted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_invitations_revoked_by_id_fkey"
    FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "company_invitations_membership_id_accepted_company_id_acce_fkey"
    FOREIGN KEY ("membership_id", "accepted_company_id", "accepted_by_user_id")
    REFERENCES "company_memberships"("id", "company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_ci_email_format"
    CHECK (
      char_length("invited_email") <= 254 AND
      "invited_email" = btrim(lower("invited_email")) AND
      "invited_email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ),
  ADD CONSTRAINT "chk_ci_accepted_company"
    CHECK ("accepted_company_id" IS NULL OR "accepted_company_id" = "company_id"),
  ADD CONSTRAINT "chk_ci_status_consistency"
    CHECK (
      ("status" = 'ACCEPTED' AND "accepted_by_user_id" IS NOT NULL AND "accepted_company_id" = "company_id" AND "membership_id" IS NOT NULL AND "responded_at" IS NOT NULL AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL) OR
      ("status" = 'DECLINED' AND "responded_at" IS NOT NULL AND "accepted_by_user_id" IS NULL AND "accepted_company_id" IS NULL AND "membership_id" IS NULL AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL) OR
      ("status" = 'REVOKED' AND "revoked_by_id" IS NOT NULL AND "revoked_at" IS NOT NULL AND "accepted_by_user_id" IS NULL AND "accepted_company_id" IS NULL AND "membership_id" IS NULL AND "responded_at" IS NULL) OR
      ("status" IN ('PENDING', 'EXPIRED') AND "accepted_by_user_id" IS NULL AND "accepted_company_id" IS NULL AND "membership_id" IS NULL AND "responded_at" IS NULL AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL)
    );

-- 11. CompanyVerification CHECK constraints & Triggers (C1, N2/N3)
ALTER TABLE "company_verifications"
  ADD CONSTRAINT "chk_cv_legacy_fields"
    CHECK (
      ("is_legacy_backfill" = true AND "legal_name" IS NULL AND "registration_number" IS NULL AND "registration_country" IS NULL AND "registered_address" IS NULL AND "official_website" IS NULL AND "submitted_company_name" IS NULL AND "submitted_slug" IS NULL AND "submitted_website" IS NULL AND "submitted_by_id" IS NULL) OR
      ("is_legacy_backfill" = false AND "legal_name" IS NOT NULL AND "registration_number" IS NOT NULL AND "registration_country" IS NOT NULL AND "registered_address" IS NOT NULL AND "official_website" IS NOT NULL AND "submitted_company_name" IS NOT NULL AND "submitted_slug" IS NOT NULL AND "submitted_by_id" IS NOT NULL)
    ),
  ADD CONSTRAINT "chk_cv_status_consistency"
    CHECK (
      ("status" IN ('PENDING', 'UNDER_REVIEW') AND "reviewed_by_id" IS NULL AND "reviewed_at" IS NULL AND "decision_reason" IS NULL AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL AND "revocation_reason" IS NULL) OR
      ("status" IN ('APPROVED', 'SUPERSEDED') AND "reviewed_by_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL AND "revocation_reason" IS NULL) OR
      ("status" = 'REJECTED' AND "reviewed_by_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND ("is_legacy_backfill" = true OR "decision_reason" IS NOT NULL) AND "revoked_by_id" IS NULL AND "revoked_at" IS NULL AND "revocation_reason" IS NULL) OR
      ("status" = 'REVOKED' AND "reviewed_by_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "revoked_by_id" IS NOT NULL AND "revoked_at" IS NOT NULL AND "revocation_reason" IS NOT NULL)
    );

CREATE OR REPLACE FUNCTION fn_cv_force_non_legacy()
RETURNS TRIGGER AS $$
BEGIN
  NEW.is_legacy_backfill := false;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_cv_force_non_legacy"
  BEFORE INSERT ON "company_verifications"
  FOR EACH ROW
  EXECUTE FUNCTION fn_cv_force_non_legacy();

CREATE OR REPLACE FUNCTION fn_company_verification_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'CompanyVerification records cannot be deleted';
  END IF;

  IF OLD.status IN ('PENDING', 'UNDER_REVIEW') AND NEW.status IN ('APPROVED', 'REJECTED') THEN
    IF (to_jsonb(OLD) - ARRAY['status','reviewed_by_id','reviewed_at','decision_reason','internal_notes','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['status','reviewed_by_id','reviewed_at','decision_reason','internal_notes','updated_at']) THEN
      RAISE EXCEPTION 'Only review decision fields may change during PENDING/UNDER_REVIEW review';
    END IF;
    RETURN NEW;
  ELSIF OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED' THEN
    IF (to_jsonb(OLD) - ARRAY['status','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['status','updated_at']) THEN
      RAISE EXCEPTION 'Only status and updated_at may change during APPROVED -> SUPERSEDED';
    END IF;
    RETURN NEW;
  ELSIF OLD.status = 'APPROVED' AND NEW.status = 'REVOKED' THEN
    IF (to_jsonb(OLD) - ARRAY['status','revoked_by_id','revoked_at','revocation_reason','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['status','revoked_by_id','revoked_at','revocation_reason','updated_at']) THEN
      RAISE EXCEPTION 'Only revocation fields may change during APPROVED -> REVOKED';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Prohibited CompanyVerification transition: % -> %', OLD.status, NEW.status;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_company_verification_immutable"
  BEFORE UPDATE OR DELETE ON "company_verifications"
  FOR EACH ROW
  EXECUTE FUNCTION fn_company_verification_immutable();

-- 12. CompanyIdentityHistory Append-Only Triggers
CREATE OR REPLACE FUNCTION fn_cih_force_changed_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.changed_at := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_company_identity_history_force_changed_at"
  BEFORE INSERT ON "company_identity_history"
  FOR EACH ROW
  EXECUTE FUNCTION fn_cih_force_changed_at();

CREATE OR REPLACE FUNCTION fn_cih_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'company_identity_history is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_company_identity_history_no_update_delete"
  BEFORE UPDATE OR DELETE ON "company_identity_history"
  FOR EACH ROW
  EXECUTE FUNCTION fn_cih_immutable();

CREATE TRIGGER "trg_company_identity_history_no_truncate"
  BEFORE TRUNCATE ON "company_identity_history"
  FOR EACH STATEMENT
  EXECUTE FUNCTION fn_cih_immutable();

-- 13. Deferred REVOKED Membership Reactivation Backstop (N1)
CREATE OR REPLACE FUNCTION fn_cm_no_direct_revoked_reactivation()
RETURNS TRIGGER AS $$
DECLARE
  v_valid_invite INTEGER;
BEGIN
  IF OLD.status = 'REVOKED' AND NEW.status <> 'REVOKED' THEN
    IF NEW.status <> 'ACTIVE' THEN
      RAISE EXCEPTION 'REVOKED membership % cannot transition directly to %', NEW.id, NEW.status;
    END IF;

    SELECT COUNT(*) INTO v_valid_invite
    FROM "company_invitations" ci
    WHERE ci."membership_id" = NEW.id
      AND ci."company_id" = NEW.company_id
      AND ci."accepted_by_user_id" = NEW.user_id
      AND ci."role" = NEW.role
      AND ci."status" = 'ACCEPTED'
      AND ci."responded_at" = date_trunc('milliseconds', CURRENT_TIMESTAMP);

    IF v_valid_invite < 1 THEN
      RAISE EXCEPTION 'REVOKED membership % may only be reactivated via accepted invitation in the same transaction', NEW.id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "trg_cm_no_direct_revoked_reactivation"
  AFTER UPDATE ON "company_memberships"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_cm_no_direct_revoked_reactivation();

-- 14. Update AuditLog FK onUpdate to RESTRICT (L5)
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_actor_id_fkey";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_company_id_fkey";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
