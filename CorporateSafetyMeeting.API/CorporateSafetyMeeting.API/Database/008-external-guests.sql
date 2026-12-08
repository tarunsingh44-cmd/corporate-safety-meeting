BEGIN;
CREATE TABLE IF NOT EXISTS "GuestInvitation" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
 "Name" varchar(200) NOT NULL, "Email" varchar(320) NOT NULL,
 "TokenHash" varchar(64) NOT NULL UNIQUE, "Version" integer NOT NULL DEFAULT 1,
 "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "CreatedOn" timestamptz NOT NULL,
 "ExpiresAt" timestamptz NOT NULL, "TokenUsedOn" timestamptz NULL, "RevokedOn" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_GuestInvitation_Meeting" ON "GuestInvitation"("MeetingOccurrenceId");
CREATE TABLE IF NOT EXISTS "GuestSession" (
 "Id" uuid PRIMARY KEY, "GuestId" bigint NOT NULL REFERENCES "GuestInvitation"("Id"),
 "Version" integer NOT NULL, "ExpiresAt" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "GuestRoomPresence" (
 "ConnectionId" varchar(200) PRIMARY KEY, "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
 "GuestId" bigint NOT NULL REFERENCES "GuestInvitation"("Id"), "SessionId" uuid NOT NULL REFERENCES "GuestSession"("Id"),
 "InstanceId" uuid NOT NULL, "LastSeenOn" timestamp without time zone NOT NULL
);
CREATE TABLE IF NOT EXISTS "GuestRoomVisit" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "GuestId" bigint NOT NULL REFERENCES "GuestInvitation"("Id"),
 "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
 "JoinedOn" timestamp without time zone NOT NULL, "LeftOn" timestamp without time zone NULL,
 "LastSeenOn" timestamp without time zone NOT NULL, "CloseReason" varchar(40) NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "IX_GuestVisit_Open" ON "GuestRoomVisit"("GuestId") WHERE "LeftOn" IS NULL;
ALTER TABLE "MeetingEmailDelivery" ADD COLUMN IF NOT EXISTS "GuestInvitationId" bigint NULL REFERENCES "GuestInvitation"("Id");
ALTER TABLE "MeetingEmailDelivery" ADD COLUMN IF NOT EXISTS "GuestVersion" integer NULL;
ALTER TABLE "MeetingEmailDelivery" ADD COLUMN IF NOT EXISTS "ProtectedToken" text NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Email_GuestVersion" ON "MeetingEmailDelivery"("GuestInvitationId","GuestVersion") WHERE "GuestInvitationId" IS NOT NULL;
COMMIT;
