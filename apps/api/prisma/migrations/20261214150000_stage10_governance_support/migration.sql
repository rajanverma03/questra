-- ============================================================================
-- Stage 10: Platform Governance & Support
-- ============================================================================

ALTER TYPE "notification_type" ADD VALUE 'COMPETITION_CANCELLED';
ALTER TYPE "notification_type" ADD VALUE 'SUPPORT_TICKET_UPDATED';

CREATE TYPE "cancellation_request_status" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXECUTED');
CREATE TYPE "report_target_type" AS ENUM ('USER', 'COMPANY', 'COMPETITION', 'TEAM', 'SUBMISSION');
CREATE TYPE "report_status" AS ENUM ('OPEN', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'RESOLVED', 'DISMISSED');
CREATE TYPE "support_ticket_status" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED');

CREATE TABLE "competition_cancellation_requests" (
  "id" TEXT NOT NULL,
  "competition_id" TEXT NOT NULL,
  "requested_by_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "cancellation_request_status" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "reviewed_by_id" TEXT,
  "decision_reason" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "executed_by_id" TEXT,
  "executed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "competition_cancellation_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "competition_cancellation_requests_competition_id_status_idx"
  ON "competition_cancellation_requests" ("competition_id", "status");
CREATE UNIQUE INDEX "uq_ccr_one_open"
  ON "competition_cancellation_requests" ("competition_id")
  WHERE "status" IN ('PENDING_APPROVAL', 'APPROVED');

ALTER TABLE "competition_cancellation_requests"
  ADD CONSTRAINT "competition_cancellation_requests_competition_id_fkey"
    FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_cancellation_requests_requested_by_id_fkey"
    FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_cancellation_requests_reviewed_by_id_fkey"
    FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "competition_cancellation_requests_executed_by_id_fkey"
    FOREIGN KEY ("executed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "user_reports" (
  "id" TEXT NOT NULL,
  "reporter_id" TEXT NOT NULL,
  "target_type" "report_target_type" NOT NULL,
  "target_id" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" "report_status" NOT NULL DEFAULT 'OPEN',
  "moderator_id" TEXT,
  "internal_notes" TEXT,
  "resolution" TEXT,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_reports_reporter_id_status_idx" ON "user_reports" ("reporter_id", "status");
CREATE INDEX "user_reports_target_type_target_id_idx" ON "user_reports" ("target_type", "target_id");
CREATE UNIQUE INDEX "uq_ur_active_report"
  ON "user_reports" ("reporter_id", "target_type", "target_id")
  WHERE "status" IN ('OPEN', 'UNDER_REVIEW', 'ACTION_REQUIRED');

ALTER TABLE "user_reports"
  ADD CONSTRAINT "user_reports_reporter_id_fkey"
    FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "user_reports_moderator_id_fkey"
    FOREIGN KEY ("moderator_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "support_tickets" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "status" "support_ticket_status" NOT NULL DEFAULT 'OPEN',
  "assigned_to_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "support_tickets_user_id_status_idx" ON "support_tickets" ("user_id", "status");
CREATE INDEX "support_tickets_status_assigned_to_id_idx" ON "support_tickets" ("status", "assigned_to_id");

ALTER TABLE "support_tickets"
  ADD CONSTRAINT "support_tickets_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "support_tickets_assigned_to_id_fkey"
    FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "support_ticket_messages" (
  "id" TEXT NOT NULL,
  "ticket_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "is_internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "support_ticket_messages_ticket_id_created_at_idx" ON "support_ticket_messages" ("ticket_id", "created_at");

ALTER TABLE "support_ticket_messages"
  ADD CONSTRAINT "support_ticket_messages_ticket_id_fkey"
    FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "support_ticket_messages_author_id_fkey"
    FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
