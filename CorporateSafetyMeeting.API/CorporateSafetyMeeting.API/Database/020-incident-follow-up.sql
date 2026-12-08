-- Incident follow-up: each report belongs to a facility (organizers see their own facilities' reports), moves through
-- Open → Under review → Closed (with a recorded outcome), can be corrected, and keeps a history of every change.
-- Additive and repeatable. Existing reports keep their data; those with a review meeting start as "Under review".
BEGIN;
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "FacilityId" bigint NULL REFERENCES "Facility"("Id");
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "Status" varchar(20) NOT NULL DEFAULT 'Open';
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "Outcome" varchar(2000) NULL;
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "ClosedBy" integer NULL REFERENCES "Employees"("EmployeeId");
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "ClosedOn" timestamp without time zone NULL;
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "ModifiedBy" integer NULL REFERENCES "Employees"("EmployeeId");
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "ModifiedOn" timestamp without time zone NULL;
ALTER TABLE "Incident" ADD COLUMN IF NOT EXISTS "Version" integer NOT NULL DEFAULT 1;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CK_Incident_Status') THEN
    UPDATE "Incident" SET "Status" = 'Under review' WHERE "MeetingOccurrenceId" IS NOT NULL;
    ALTER TABLE "Incident" ADD CONSTRAINT "CK_Incident_Status" CHECK ("Status" IN ('Open', 'Under review', 'Closed'));
    ALTER TABLE "Incident" ADD CONSTRAINT "CK_Incident_Closed" CHECK (
      ("Status" = 'Closed') = ("ClosedBy" IS NOT NULL AND "ClosedOn" IS NOT NULL AND "Outcome" IS NOT NULL));
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS "IncidentHistory" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "IncidentId" bigint NOT NULL REFERENCES "Incident"("IncidentId"),
  "Action" varchar(30) NOT NULL CHECK ("Action" IN ('Reported', 'Edited', 'Under review', 'Reopened', 'Closed', 'Review meeting')),
  "Note" varchar(2000) NULL,
  "Details" jsonb NOT NULL DEFAULT '{}',
  "ChangedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "ChangedOn" timestamp without time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS "IX_IncidentHistory_Incident" ON "IncidentHistory"("IncidentId", "Id");
CREATE INDEX IF NOT EXISTS "IX_Incident_Facility" ON "Incident"("FacilityId");
CREATE INDEX IF NOT EXISTS "IX_Incident_Status" ON "Incident"("Status");
COMMIT;
