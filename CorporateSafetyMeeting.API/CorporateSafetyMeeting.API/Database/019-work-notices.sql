-- Personal work notices: an action item was assigned to you, your action item is overdue, or the minutes of a
-- meeting you attended were approved. Shown on "My action items" and emailed through the existing outbox.
-- MessageKey makes each notice idempotent per employee. Additive and repeatable.
BEGIN;
CREATE TABLE IF NOT EXISTS "WorkNotice" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "Kind" varchar(20) NOT NULL CHECK ("Kind" IN ('ActionAssigned','ActionOverdue','MinutesApproved')),
  "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
  "MeetingActionItemId" bigint NULL REFERENCES "MeetingActionItem"("MeetingActionItemId"),
  "MessageKey" varchar(100) NOT NULL,
  "Note" varchar(500) NULL,
  "CreatedBy" integer NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  "ReadOn" timestamp without time zone NULL,
  UNIQUE ("EmployeeId","MessageKey")
);
CREATE INDEX IF NOT EXISTS "IX_WorkNotice_Employee" ON "WorkNotice"("EmployeeId","Id" DESC);
CREATE INDEX IF NOT EXISTS "IX_WorkNotice_Unread" ON "WorkNotice"("EmployeeId") WHERE "ReadOn" IS NULL;

ALTER TABLE "MeetingEmailDelivery" ADD COLUMN IF NOT EXISTS "WorkNoticeId" bigint NULL REFERENCES "WorkNotice"("Id");
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Email_WorkNotice" ON "MeetingEmailDelivery"("WorkNoticeId") WHERE "WorkNoticeId" IS NOT NULL;
CREATE OR REPLACE FUNCTION csm_queue_work_notice_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "MeetingEmailDelivery" ("MeetingOccurrenceId","WorkNoticeId") VALUES (NEW."MeetingOccurrenceId",NEW."Id");
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS csm_work_notice_email ON "WorkNotice";
CREATE TRIGGER csm_work_notice_email AFTER INSERT ON "WorkNotice" FOR EACH ROW EXECUTE FUNCTION csm_queue_work_notice_email();
COMMIT;
