-- ============================================================================
-- Stage 4: Competition Foundation
-- ============================================================================

CREATE TYPE "competition_category" AS ENUM (
  'WEB_DEVELOPMENT',
  'APP_DEVELOPMENT',
  'UI_UX_PRODUCT_DESIGN',
  'AI_ML',
  'DATA_ANALYTICS',
  'GAME_DEVELOPMENT',
  'CYBERSECURITY',
  'CLOUD_DEVOPS',
  'SOFTWARE_SYSTEMS_ENGINEERING'
);

CREATE TYPE "skill_level" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');
CREATE TYPE "competition_format" AS ENUM ('SOLO', 'TEAM');
CREATE TYPE "competition_status" AS ENUM (
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'ARCHIVED'
);

CREATE TABLE "competitions" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "created_by_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" "competition_category" NOT NULL,
  "skill_level" "skill_level" NOT NULL,
  "format" "competition_format" NOT NULL,
  "status" "competition_status" NOT NULL DEFAULT 'DRAFT',
  "min_team_size" INTEGER,
  "max_team_size" INTEGER,
  "eligibility_criteria" TEXT,
  "registration_start_at" TIMESTAMP(3),
  "registration_end_at" TIMESTAMP(3),
  "competition_start_at" TIMESTAMP(3),
  "competition_end_at" TIMESTAMP(3),
  "submission_deadline_at" TIMESTAMP(3),
  "published_at" TIMESTAMP(3),
  "archived_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competitions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_competitions_company_slug" ON "competitions" ("company_id", "slug");
CREATE INDEX "competitions_status_category_skill_level_format_idx"
  ON "competitions" ("status", "category", "skill_level", "format");
CREATE INDEX "competitions_company_id_status_idx"
  ON "competitions" ("company_id", "status");

ALTER TABLE "competitions"
  ADD CONSTRAINT "competitions_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competitions_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "chk_competitions_team_size"
    CHECK (
      ("format" = 'SOLO' AND "min_team_size" IS NULL AND "max_team_size" IS NULL) OR
      ("format" = 'TEAM' AND ("min_team_size" IS NULL OR "min_team_size" >= 1) AND ("max_team_size" IS NULL OR "max_team_size" >= COALESCE("min_team_size", 1)))
    ),
  ADD CONSTRAINT "chk_competitions_dates"
    CHECK (
      ("registration_start_at" IS NULL OR "registration_end_at" IS NULL OR "registration_start_at" < "registration_end_at") AND
      ("registration_end_at" IS NULL OR "competition_start_at" IS NULL OR "registration_end_at" <= "competition_start_at") AND
      ("competition_start_at" IS NULL OR "submission_deadline_at" IS NULL OR "competition_start_at" < "submission_deadline_at") AND
      ("submission_deadline_at" IS NULL OR "competition_end_at" IS NULL OR "submission_deadline_at" <= "competition_end_at")
    );
