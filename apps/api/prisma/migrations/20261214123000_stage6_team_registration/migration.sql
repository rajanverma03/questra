-- ============================================================================
-- Stage 6: Team Registration
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'TEAM_INVITATION_RECEIVED';
ALTER TYPE "notification_type" ADD VALUE 'TEAM_LEADERSHIP_TRANSFERRED';
ALTER TYPE "notification_type" ADD VALUE 'TEAM_COMPETITION_REGISTERED';
ALTER TYPE "notification_type" ADD VALUE 'TEAM_COMPETITION_WITHDRAWN';

CREATE TYPE "team_status" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "team_role" AS ENUM ('LEADER', 'MEMBER');
CREATE TYPE "team_membership_status" AS ENUM ('ACTIVE', 'LEFT', 'REMOVED');

CREATE TABLE "teams" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "leader_id" TEXT NOT NULL,
  "status" "team_status" NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "teams_leader_id_status_idx" ON "teams" ("leader_id", "status");

ALTER TABLE "teams"
  ADD CONSTRAINT "teams_leader_id_fkey"
    FOREIGN KEY ("leader_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "team_memberships" (
  "id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "role" "team_role" NOT NULL DEFAULT 'MEMBER',
  "status" "team_membership_status" NOT NULL DEFAULT 'ACTIVE',
  "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "left_at" TIMESTAMP(3),
  CONSTRAINT "team_memberships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_tm_team_user" ON "team_memberships" ("team_id", "user_id");
CREATE INDEX "team_memberships_user_id_status_idx" ON "team_memberships" ("user_id", "status");

ALTER TABLE "team_memberships"
  ADD CONSTRAINT "team_memberships_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "team_memberships_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "team_invitations" (
  "id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "invited_email" VARCHAR(254) NOT NULL,
  "status" "invitation_status" NOT NULL DEFAULT 'PENDING',
  "invited_by_id" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "responded_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "team_invitations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "team_invitations_invited_email_status_idx" ON "team_invitations" ("invited_email", "status");
CREATE INDEX "team_invitations_team_id_status_idx" ON "team_invitations" ("team_id", "status");
CREATE UNIQUE INDEX "uq_ti_one_pending" ON "team_invitations" ("team_id", "invited_email") WHERE "status" = 'PENDING';

ALTER TABLE "team_invitations"
  ADD CONSTRAINT "team_invitations_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "team_invitations_invited_by_id_fkey"
    FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "competition_team_registrations" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "status" "registration_status" NOT NULL DEFAULT 'REGISTERED',
  "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelled_at" TIMESTAMP(3),
  "cancellation_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_team_registrations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "uq_ctr_competition_team" ON "competition_team_registrations" ("competition_id", "team_id");
CREATE INDEX "competition_team_registrations_team_id_status_idx" ON "competition_team_registrations" ("team_id", "status");
CREATE INDEX "competition_team_registrations_competition_id_status_idx" ON "competition_team_registrations" ("competition_id", "status");

ALTER TABLE "competition_team_registrations"
  ADD CONSTRAINT "competition_team_registrations_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_team_registrations_team_id_fkey"
    FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
