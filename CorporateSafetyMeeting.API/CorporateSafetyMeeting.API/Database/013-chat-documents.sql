BEGIN;
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "Kind" varchar(12) NOT NULL DEFAULT 'Image';
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "ContentType" varchar(120) NOT NULL DEFAULT 'image/webp';
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "Sha256" varchar(64) NULL;
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "ScanStatus" varchar(20) NOT NULL DEFAULT 'NotScanned';
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "ScanEngine" varchar(40) NULL;
ALTER TABLE "FacilityChatAttachment" ADD COLUMN IF NOT EXISTS "ScannedOn" timestamptz NULL;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='CK_FacilityChatAttachment_Document' AND conrelid='"FacilityChatAttachment"'::regclass) THEN
  ALTER TABLE "FacilityChatAttachment" ADD CONSTRAINT "CK_FacilityChatAttachment_Document"
   CHECK ("Kind" IN ('Image','Document') AND ("Kind" <> 'Document' OR
    ("ScanStatus"='Passed' AND "Sha256" IS NOT NULL AND length("Sha256")=64 AND "ScannedOn" IS NOT NULL AND "ScanEngine" IS NOT NULL)));
 END IF;
END $$;
COMMIT;
