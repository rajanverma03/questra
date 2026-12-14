-- CreateEnum
CREATE TYPE "platform_role" AS ENUM ('SUPER_ADMIN', 'PLATFORM_ADMIN');

-- CreateEnum
CREATE TYPE "grant_source" AS ENUM ('BOOTSTRAP', 'ADMIN');

-- CreateEnum
CREATE TYPE "company_role" AS ENUM ('COMPANY_OWNER', 'COMPANY_MANAGER');

-- CreateEnum
CREATE TYPE "membership_status" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "company_status" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "company_verification_status" AS ENUM ('UNVERIFIED', 'PENDING', 'UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "file_purpose" AS ENUM ('COMPANY_VERIFICATION_DOC', 'COMPANY_LOGO', 'AVATAR');

-- CreateEnum
CREATE TYPE "file_status" AS ENUM ('PENDING_UPLOAD', 'READY', 'QUARANTINED', 'PENDING_DELETION', 'DELETED');

-- CreateEnum
CREATE TYPE "audit_actor_type" AS ENUM ('USER', 'SYSTEM');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "bio" TEXT,
    "avatar_file_id" TEXT,
    "suspended_at" TIMESTAMP(3),
    "suspended_by_id" TEXT,
    "suspension_reason" TEXT,
    "anonymized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_role_assignments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "platform_role" NOT NULL,
    "grant_source" "grant_source" NOT NULL,
    "granted_by_id" TEXT,
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "revocation_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_role_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "companies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "website" TEXT,
    "logo_file_id" TEXT,
    "status" "company_status" NOT NULL DEFAULT 'ACTIVE',
    "verification_status" "company_verification_status" NOT NULL DEFAULT 'UNVERIFIED',
    "verified_at" TIMESTAMP(3),
    "created_by_id" TEXT NOT NULL,
    "deleted_at" TIMESTAMP(3),
    "deleted_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_memberships" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "company_role" NOT NULL,
    "status" "membership_status" NOT NULL DEFAULT 'ACTIVE',
    "invited_by_id" TEXT,
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status_changed_by_id" TEXT,
    "status_changed_at" TIMESTAMP(3),
    "status_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_verifications" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "status" "company_verification_status" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_verification_documents" (
    "id" TEXT NOT NULL,
    "verification_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_verification_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stored_files" (
    "id" TEXT NOT NULL,
    "object_key" TEXT NOT NULL,
    "uploaded_by_id" TEXT NOT NULL,
    "company_id" TEXT,
    "purpose" "file_purpose" NOT NULL,
    "status" "file_status" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum_sha256" TEXT,
    "expires_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stored_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_type" "audit_actor_type" NOT NULL,
    "actor_id" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT NOT NULL,
    "company_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "request_id" TEXT,
    "ip_address" INET,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_user_id_key" ON "user_profiles"("user_id");

-- CreateIndex
CREATE INDEX "user_role_assignments_user_id_role_idx" ON "user_role_assignments"("user_id", "role");

-- CreateIndex
CREATE INDEX "companies_status_verification_status_idx" ON "companies"("status", "verification_status");

-- CreateIndex
CREATE INDEX "company_memberships_user_id_status_idx" ON "company_memberships"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "company_memberships_company_id_user_id_key" ON "company_memberships"("company_id", "user_id");

-- CreateIndex
CREATE INDEX "company_verifications_company_id_status_idx" ON "company_verifications"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "company_verifications_id_company_id_key" ON "company_verifications"("id", "company_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_verification_documents_verification_id_file_id_key" ON "company_verification_documents"("verification_id", "file_id");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_object_key_key" ON "stored_files"("object_key");

-- CreateIndex
CREATE INDEX "stored_files_uploaded_by_id_purpose_idx" ON "stored_files"("uploaded_by_id", "purpose");

-- CreateIndex
CREATE INDEX "stored_files_company_id_purpose_idx" ON "stored_files"("company_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "stored_files_id_company_id_key" ON "stored_files"("id", "company_id");

-- CreateIndex
CREATE INDEX "audit_logs_resource_type_resource_id_idx" ON "audit_logs"("resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_company_id_created_at_idx" ON "audit_logs"("company_id", "created_at");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_avatar_file_id_fkey" FOREIGN KEY ("avatar_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_suspended_by_id_fkey" FOREIGN KEY ("suspended_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_granted_by_id_fkey" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_role_assignments" ADD CONSTRAINT "user_role_assignments_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_logo_file_id_fkey" FOREIGN KEY ("logo_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_memberships" ADD CONSTRAINT "company_memberships_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_memberships" ADD CONSTRAINT "company_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_memberships" ADD CONSTRAINT "company_memberships_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_memberships" ADD CONSTRAINT "company_memberships_status_changed_by_id_fkey" FOREIGN KEY ("status_changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_verifications" ADD CONSTRAINT "company_verifications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_verifications" ADD CONSTRAINT "company_verifications_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_verification_documents" ADD CONSTRAINT "company_verification_documents_verification_id_company_id_fkey" FOREIGN KEY ("verification_id", "company_id") REFERENCES "company_verifications"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_verification_documents" ADD CONSTRAINT "company_verification_documents_file_id_company_id_fkey" FOREIGN KEY ("file_id", "company_id") REFERENCES "stored_files"("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Stage 2 Raw SQL Constraints, Partial Unique Indexes & Triggers
-- ============================================================================

-- 1. Partial Unique Indexes
CREATE UNIQUE INDEX "uq_user_role_assignments_active_grant"
  ON "user_role_assignments" ("user_id", "role")
  WHERE "revoked_at" IS NULL;

CREATE UNIQUE INDEX "uq_companies_slug_active"
  ON "companies" ("slug")
  WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "uq_company_verifications_one_open"
  ON "company_verifications" ("company_id")
  WHERE "status" IN ('PENDING', 'UNDER_REVIEW');

-- 2. CHECK Constraints
ALTER TABLE "user_role_assignments"
  ADD CONSTRAINT "chk_ura_grant_source_consistency"
  CHECK (
    ("grant_source" = 'BOOTSTRAP' AND "granted_by_id" IS NULL) OR
    ("grant_source" = 'ADMIN' AND "granted_by_id" IS NOT NULL)
  );

ALTER TABLE "user_role_assignments"
  ADD CONSTRAINT "chk_ura_no_self_grant"
  CHECK ("granted_by_id" IS NULL OR "granted_by_id" <> "user_id");

ALTER TABLE "user_role_assignments"
  ADD CONSTRAINT "chk_ura_revocation_consistency"
  CHECK (
    ("revoked_at" IS NULL AND "revoked_by_id" IS NULL) OR
    ("revoked_at" IS NOT NULL AND "revoked_by_id" IS NOT NULL)
  );

ALTER TABLE "user_profiles"
  ADD CONSTRAINT "chk_user_profiles_suspension_consistency"
  CHECK (
    ("suspended_at" IS NULL AND "suspended_by_id" IS NULL) OR
    ("suspended_at" IS NOT NULL AND "suspended_by_id" IS NOT NULL)
  );

ALTER TABLE "companies"
  ADD CONSTRAINT "chk_companies_slug_format"
  CHECK ("slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');

ALTER TABLE "company_verifications"
  ADD CONSTRAINT "chk_company_verification_decision"
  CHECK (
    ("status" IN ('VERIFIED', 'REJECTED', 'REVOKED') AND "reviewed_by_id" IS NOT NULL AND "reviewed_at" IS NOT NULL) OR
    ("status" IN ('PENDING', 'UNDER_REVIEW', 'UNVERIFIED') AND "reviewed_by_id" IS NULL AND "reviewed_at" IS NULL)
  );

ALTER TABLE "stored_files"
  ADD CONSTRAINT "chk_stored_files_size"
  CHECK ("size_bytes" > 0 AND "size_bytes" <= 26214400);

ALTER TABLE "stored_files"
  ADD CONSTRAINT "chk_stored_files_deleted_consistency"
  CHECK (
    ("status" = 'DELETED' AND "deleted_at" IS NOT NULL) OR
    ("status" <> 'DELETED' AND "deleted_at" IS NULL)
  );

ALTER TABLE "stored_files"
  ADD CONSTRAINT "chk_stored_files_purpose_company"
  CHECK (
    ("purpose" IN ('COMPANY_VERIFICATION_DOC', 'COMPANY_LOGO') AND "company_id" IS NOT NULL) OR
    ("purpose" = 'AVATAR' AND "company_id" IS NULL)
  );

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "chk_audit_logs_actor_consistency"
  CHECK (
    ("actor_type" = 'SYSTEM' AND "actor_id" IS NULL) OR
    ("actor_type" = 'USER' AND "actor_id" IS NOT NULL)
  );

-- 3. AuditLog Triggers (forced INSERT timestamp, DELETE, TRUNCATE, full-row UPDATE)
CREATE OR REPLACE FUNCTION fn_audit_logs_force_created_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.created_at := CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_logs_force_created_at"
  BEFORE INSERT ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_logs_force_created_at();

CREATE OR REPLACE FUNCTION fn_audit_logs_no_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: DELETE is prohibited';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_logs_no_delete"
  BEFORE DELETE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_logs_no_delete();

CREATE OR REPLACE FUNCTION fn_audit_logs_no_truncate()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: TRUNCATE is prohibited';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_logs_no_truncate"
  BEFORE TRUNCATE ON "audit_logs"
  FOR EACH STATEMENT
  EXECUTE FUNCTION fn_audit_logs_no_truncate();

CREATE OR REPLACE FUNCTION fn_audit_logs_append_only_update()
RETURNS TRIGGER AS $$
BEGIN
  IF (to_jsonb(OLD) - 'ip_address') IS DISTINCT FROM (to_jsonb(NEW) - 'ip_address') THEN
    RAISE EXCEPTION 'audit_logs is append-only: only ip_address may be nullified after 90 days';
  END IF;

  IF NOT (
    OLD.ip_address IS NOT NULL AND
    NEW.ip_address IS NULL AND
    OLD.created_at < (CURRENT_TIMESTAMP - INTERVAL '90 days')
  ) THEN
    RAISE EXCEPTION 'audit_logs ip_address can only be nullified after 90 days';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_audit_logs_append_only_update"
  BEFORE UPDATE ON "audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION fn_audit_logs_append_only_update();

-- 4. Completed CompanyVerification Immutability Trigger
CREATE OR REPLACE FUNCTION fn_company_verification_immutable()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status IN ('VERIFIED', 'REJECTED', 'REVOKED') THEN
    RAISE EXCEPTION 'Completed CompanyVerification records (%) are immutable', OLD.status;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_company_verification_immutable"
  BEFORE UPDATE OR DELETE ON "company_verifications"
  FOR EACH ROW
  EXECUTE FUNCTION fn_company_verification_immutable();

-- 5. Deferred Last-Active-Owner Constraint Trigger
CREATE OR REPLACE FUNCTION fn_company_must_have_active_owner()
RETURNS TRIGGER AS $$
DECLARE
  v_company_id TEXT;
  v_deleted_at TIMESTAMPTZ;
  v_owner_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'companies' THEN
    v_company_id := NEW.id;
  ELSE
    v_company_id := COALESCE(NEW.company_id, OLD.company_id);
  END IF;

  SELECT "deleted_at" INTO v_deleted_at
  FROM "companies"
  WHERE "id" = v_company_id;

  IF FOUND AND v_deleted_at IS NULL THEN
    SELECT COUNT(*) INTO v_owner_count
    FROM "company_memberships"
    WHERE "company_id" = v_company_id
      AND "role" = 'COMPANY_OWNER'
      AND "status" = 'ACTIVE';

    IF v_owner_count < 1 THEN
      RAISE EXCEPTION 'Non-deleted company % must have at least one active COMPANY_OWNER', v_company_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "trg_company_must_have_active_owner"
  AFTER INSERT OR UPDATE OR DELETE ON "company_memberships"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_company_must_have_active_owner();

CREATE CONSTRAINT TRIGGER "trg_company_insert_must_have_active_owner"
  AFTER INSERT OR UPDATE ON "companies"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_company_must_have_active_owner();

-- 6. Deferred Last-Active-Super-Admin Constraint Trigger
CREATE OR REPLACE FUNCTION fn_must_have_active_super_admin()
RETURNS TRIGGER AS $$
DECLARE
  v_super_admin_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_super_admin_count
  FROM "user_role_assignments"
  WHERE "role" = 'SUPER_ADMIN'
    AND "revoked_at" IS NULL;

  IF v_super_admin_count < 1 THEN
    RAISE EXCEPTION 'Platform must have at least one active SUPER_ADMIN';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "trg_must_have_active_super_admin"
  AFTER UPDATE OR DELETE ON "user_role_assignments"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_must_have_active_super_admin();
