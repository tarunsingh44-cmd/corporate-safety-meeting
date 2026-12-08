-- Additive local inbox: published content, recipient responses and retained notifications.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingInvitation" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
  "Revision" integer NOT NULL CHECK ("Revision" > 0),
  "Fingerprint" varchar(64) NOT NULL,
  "Snapshot" jsonb NOT NULL,
  "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  UNIQUE ("MeetingOccurrenceId","Revision")
);
CREATE TABLE IF NOT EXISTS "MeetingInvitationRecipient" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "MeetingInvitationId" bigint NOT NULL REFERENCES "MeetingInvitation"("Id"),
  "MeetingParticipantId" bigint NOT NULL REFERENCES "MeetingParticipant"("MeetingParticipantId"),
  "Response" varchar(16) NOT NULL DEFAULT 'Pending' CHECK ("Response" IN ('Pending','Accepted','Declined','Tentative')),
  "RespondedOn" timestamp without time zone NULL,
  UNIQUE ("MeetingInvitationId","MeetingParticipantId")
);
CREATE TABLE IF NOT EXISTS "MeetingNotification" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "RecipientId" bigint NOT NULL REFERENCES "MeetingInvitationRecipient"("Id"),
  "Kind" varchar(16) NOT NULL CHECK ("Kind" IN ('Invitation','Reminder','Changed','Cancelled')),
  "MessageKey" varchar(100) NOT NULL,
  "Note" varchar(500) NULL,
  "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
  "CreatedOn" timestamp without time zone NOT NULL,
  "ReadOn" timestamp without time zone NULL,
  UNIQUE ("RecipientId","MessageKey")
);
CREATE INDEX IF NOT EXISTS "IX_InvitationRecipient_Participant" ON "MeetingInvitationRecipient"("MeetingParticipantId");
CREATE INDEX IF NOT EXISTS "IX_Notification_Recipient" ON "MeetingNotification"("RecipientId","Id" DESC);
COMMIT;
