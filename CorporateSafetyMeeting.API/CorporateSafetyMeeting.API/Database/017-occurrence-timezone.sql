-- Each meeting occurrence stores the IANA time zone its local scheduled clock times belong to.
-- Invitations, reminders and the start window use it instead of a zone typed at invitation time.
-- Backfill (only rows still NULL, so the script is repeatable): latest published invitation's zone,
-- else the series' single active schedule zone, else the application default.
BEGIN;
ALTER TABLE "MeetingOccurrence" ADD COLUMN IF NOT EXISTS "TimeZone" varchar(100) NULL;
UPDATE "MeetingOccurrence" o SET "TimeZone" = COALESCE(
  (SELECT NULLIF(i."Snapshot"->>'timeZone', '') FROM "MeetingInvitation" i
    WHERE i."MeetingOccurrenceId" = o."MeetingOccurrenceId" ORDER BY i."Revision" DESC LIMIT 1),
  (SELECT min(s."TimeZone") FROM "MeetingSchedule" s
    WHERE s."MeetingSeriesId" = o."MeetingSeriesId" AND s."IsActive" = 'Y' AND s."TimeZone" IS NOT NULL
    HAVING count(DISTINCT s."TimeZone") = 1),
  'Asia/Kolkata')
WHERE o."TimeZone" IS NULL;
ALTER TABLE "MeetingOccurrence" ALTER COLUMN "TimeZone" SET DEFAULT 'Asia/Kolkata';
ALTER TABLE "MeetingOccurrence" ALTER COLUMN "TimeZone" SET NOT NULL;
COMMIT;
