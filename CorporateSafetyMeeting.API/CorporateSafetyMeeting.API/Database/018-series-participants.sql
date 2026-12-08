-- Default participant list of a meeting series. Every meeting generated for the series afterwards,
-- including meetings added later by the rolling one-year window, starts with these people (status Pending).
-- Editing the list never removes anyone from meetings that already exist. Additive and repeatable.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingSeriesParticipant" (
  "MeetingSeriesId" bigint NOT NULL REFERENCES "MeetingSeries"("MeetingSeriesId"),
  "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "ParticipantRoleId" integer NOT NULL REFERENCES "ParticipantRoleMaster"("ParticipantRoleId"),
  "IsRequired" char(1) NOT NULL DEFAULT 'Y' CHECK ("IsRequired" IN ('Y','N')),
  "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  PRIMARY KEY ("MeetingSeriesId", "EmployeeId")
);
CREATE INDEX IF NOT EXISTS "IX_MeetingSeriesParticipant_Employee" ON "MeetingSeriesParticipant"("EmployeeId");
COMMIT;
