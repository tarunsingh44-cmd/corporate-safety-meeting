-- One opt-in automatic reminder per published invitation revision. All clocks are UTC.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingAutomaticReminder" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "InvitationId" bigint NOT NULL UNIQUE REFERENCES "MeetingInvitation"("Id"),
  "MinutesBefore" integer NOT NULL CHECK ("MinutesBefore" BETWEEN 1 AND 10080),
  "DueOn" timestamp without time zone NOT NULL,
  "State" varchar(16) NOT NULL CHECK ("State" IN ('Scheduled','Cancelled','Delivered','Skipped')),
  "ScheduledBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  "ModifiedOn" timestamp without time zone NOT NULL,
  "ModifiedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "FinishedOn" timestamp without time zone NULL,
  "DeliveredCount" integer NOT NULL DEFAULT 0 CHECK ("DeliveredCount" >= 0),
  "Result" varchar(300) NULL
);
CREATE INDEX IF NOT EXISTS "IX_AutomaticReminder_Due" ON "MeetingAutomaticReminder"("DueOn","Id") WHERE "State"='Scheduled';
COMMIT;
