-- Repeatable extension of local authentication; preserves the original owner and all meeting data.
BEGIN;
SELECT pg_advisory_xact_lock(78361042);
ALTER TABLE "AppAccount" DROP CONSTRAINT IF EXISTS "AppAccount_Id_check";
CREATE SEQUENCE IF NOT EXISTS "AppAccount_Id_seq";
ALTER SEQUENCE "AppAccount_Id_seq" OWNED BY "AppAccount"."Id";
ALTER TABLE "AppAccount" ALTER COLUMN "Id" SET DEFAULT nextval('"AppAccount_Id_seq"');
SELECT setval('"AppAccount_Id_seq"', GREATEST(1, COALESCE((SELECT MAX("Id") FROM "AppAccount"), 1), (SELECT last_value FROM "AppAccount_Id_seq")));
ALTER TABLE "AppAccount" ADD COLUMN IF NOT EXISTS "Role" varchar(20) NOT NULL DEFAULT 'Employee';
ALTER TABLE "AppAccount" ADD COLUMN IF NOT EXISTS "MustChangePassword" boolean NOT NULL DEFAULT false;
UPDATE "AppAccount" SET "Role" = 'Administrator' WHERE "Id" = 1 AND "Role" <> 'Administrator';
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"AppAccount"'::regclass AND conname = 'CK_AppAccount_Role') THEN
    ALTER TABLE "AppAccount" ADD CONSTRAINT "CK_AppAccount_Role" CHECK
      (("Id" = 1 AND "Role" = 'Administrator') OR ("Id" > 1 AND "Role" IN ('Organizer', 'Employee')));
  END IF;
END $$;
COMMIT;
