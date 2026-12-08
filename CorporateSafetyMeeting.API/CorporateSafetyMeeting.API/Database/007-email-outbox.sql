-- Queue only notifications created after this migration; never resend historical inbox data.
BEGIN;
CREATE TABLE IF NOT EXISTS "MeetingEmailDelivery" (
  "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "MeetingOccurrenceId" bigint NOT NULL REFERENCES "MeetingOccurrence"("MeetingOccurrenceId"),
  "NotificationId" bigint UNIQUE REFERENCES "MeetingNotification"("Id"),
  "State" varchar(16) NOT NULL DEFAULT 'Pending' CHECK ("State" IN ('Pending','Captured','Sent','Failed','Skipped')),
  "Attempts" integer NOT NULL DEFAULT 0,
  "CreatedOn" timestamp without time zone NOT NULL DEFAULT timezone('UTC',now()),
  "NextAttemptOn" timestamp without time zone NOT NULL DEFAULT timezone('UTC',now()),
  "ProcessedOn" timestamp without time zone NULL,
  "Recipient" varchar(320) NULL, "Subject" text NULL, "TextBody" text NULL,
  "Result" varchar(300) NULL, "RetriedBy" integer NULL REFERENCES "Employees"("EmployeeId")
);
CREATE INDEX IF NOT EXISTS "IX_EmailDelivery_Due" ON "MeetingEmailDelivery"("NextAttemptOn","Id") WHERE "State"='Pending';
CREATE OR REPLACE FUNCTION csm_queue_notification_email() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "MeetingEmailDelivery" ("MeetingOccurrenceId","NotificationId")
  SELECT i."MeetingOccurrenceId",NEW."Id" FROM "MeetingInvitationRecipient" r JOIN "MeetingInvitation" i ON i."Id"=r."MeetingInvitationId" WHERE r."Id"=NEW."RecipientId"
  ON CONFLICT ("NotificationId") DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS csm_notification_email ON "MeetingNotification";
CREATE TRIGGER csm_notification_email AFTER INSERT ON "MeetingNotification" FOR EACH ROW EXECUTE FUNCTION csm_queue_notification_email();
COMMIT;
