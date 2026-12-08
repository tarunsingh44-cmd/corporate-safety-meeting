-- Room presence is transient; attendance intervals are retained history. UTC clock values match existing attendance columns.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingAttendanceInterval" (
    "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "MeetingAttendanceId" bigint NOT NULL REFERENCES "MeetingAttendance" ("MeetingAttendanceId"),
    "JoinedOn" timestamp without time zone NOT NULL,
    "LeftOn" timestamp without time zone NULL,
    "LastSeenOn" timestamp without time zone NOT NULL,
    "CloseReason" varchar(40) NULL,
    CHECK ("LeftOn" IS NULL OR "LeftOn" >= "JoinedOn"),
    CHECK ("LastSeenOn" >= "JoinedOn")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_AttendanceInterval_Open" ON "MeetingAttendanceInterval" ("MeetingAttendanceId") WHERE "LeftOn" IS NULL;
CREATE INDEX IF NOT EXISTS "IX_AttendanceInterval_Attendance" ON "MeetingAttendanceInterval" ("MeetingAttendanceId");
CREATE TABLE IF NOT EXISTS "MeetingRoomPresence" (
    "ConnectionId" varchar(128) PRIMARY KEY,
    "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence" ("MeetingOccurrenceId"),
    "EmployeeId" integer NOT NULL REFERENCES "Employees" ("EmployeeId"),
    "SessionId" uuid NOT NULL,
    "InstanceId" uuid NOT NULL,
    "LastSeenOn" timestamp without time zone NOT NULL
);
CREATE INDEX IF NOT EXISTS "IX_RoomPresence_Occurrence" ON "MeetingRoomPresence" ("MeetingOccurrenceId");
COMMIT;
