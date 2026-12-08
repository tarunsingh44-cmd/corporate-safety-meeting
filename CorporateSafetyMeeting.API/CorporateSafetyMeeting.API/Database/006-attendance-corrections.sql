-- Reviewed outcomes supplement, and never replace, original attendance and room visits.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingAttendanceCorrection" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
  "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "Revision" integer NOT NULL CHECK ("Revision" > 0),
  "State" varchar(16) NOT NULL CHECK ("State" IN ('Approved','Withdrawn')),
  "AttendanceStatusId" integer NOT NULL REFERENCES "AttendanceStatusMaster"("AttendanceStatusId"),
  "StatusName" varchar(16) NOT NULL CHECK ("StatusName" IN ('Present','Late','Absent','Excused')),
  "DurationMinutes" integer NULL CHECK ("DurationMinutes" >= 0),
  "Reason" varchar(500) NOT NULL CHECK (length(trim("Reason")) > 0),
  "ChangedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "ChangedOn" timestamp without time zone NOT NULL,
  "SourceToken" varchar(64) NOT NULL,
  "Evidence" jsonb NOT NULL,
  UNIQUE ("MeetingOccurrenceId", "EmployeeId"),
  CHECK ("StatusName" IN ('Present','Late') OR "DurationMinutes" IS NULL)
);
COMMIT;
