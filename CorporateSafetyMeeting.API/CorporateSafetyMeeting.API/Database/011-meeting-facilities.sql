BEGIN;
ALTER TABLE "MeetingSeries" ADD COLUMN IF NOT EXISTS "FacilityId" bigint NULL REFERENCES "Facility"("Id");
ALTER TABLE "MeetingOccurrence" ADD COLUMN IF NOT EXISTS "FacilityId" bigint NULL REFERENCES "Facility"("Id");
ALTER TABLE "MeetingOccurrence" ADD COLUMN IF NOT EXISTS "FacilityPath" text NULL;
ALTER TABLE "MeetingOccurrence" ADD COLUMN IF NOT EXISTS "FacilityAncestorIds" bigint[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS "IX_MeetingSeries_Facility" ON "MeetingSeries"("FacilityId");
CREATE INDEX IF NOT EXISTS "IX_MeetingOccurrence_Facility" ON "MeetingOccurrence"("FacilityId");
CREATE INDEX IF NOT EXISTS "IX_MeetingOccurrence_FacilityAncestors" ON "MeetingOccurrence" USING gin("FacilityAncestorIds");
COMMIT;
