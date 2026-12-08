-- Incident reports, the employees named in them, and the review meeting created from each report.
-- Additive and repeatable. Clocks: OccurredOn is the reporter's local clock; *On audit columns store UTC.
BEGIN;
CREATE TABLE IF NOT EXISTS "Incident" (
  "IncidentId" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "Title" varchar(200) NOT NULL CHECK (length(trim("Title")) > 0),
  "IncidentType" varchar(30) NOT NULL CHECK ("IncidentType" IN ('Injury','Near miss','Property damage','Environmental','Fire','Unsafe condition','Other')),
  "Severity" varchar(10) NOT NULL CHECK ("Severity" IN ('Low','Medium','High','Critical')),
  "OccurredOn" timestamp without time zone NOT NULL,
  "Location" varchar(250) NULL,
  "Description" varchar(4000) NOT NULL CHECK (length(trim("Description")) > 0),
  "ImmediateAction" varchar(2000) NULL,
  "ReportedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  "MeetingOccurrenceId" bigint NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
  "MeetingCreatedBy" integer NULL REFERENCES "Employees"("EmployeeId"),
  "MeetingCreatedOn" timestamp without time zone NULL
);
CREATE TABLE IF NOT EXISTS "IncidentPerson" (
  "IncidentId" bigint NOT NULL REFERENCES "Incident"("IncidentId"),
  "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "Involvement" varchar(10) NOT NULL CHECK ("Involvement" IN ('Witness','Involved')),
  PRIMARY KEY ("IncidentId", "EmployeeId")
);
CREATE INDEX IF NOT EXISTS "IX_Incident_OccurredOn" ON "Incident"("OccurredOn" DESC);
CREATE INDEX IF NOT EXISTS "IX_Incident_Meeting" ON "Incident"("MeetingOccurrenceId");
CREATE INDEX IF NOT EXISTS "IX_IncidentPerson_Employee" ON "IncidentPerson"("EmployeeId");
COMMIT;
