BEGIN;
ALTER TABLE "FacilityChatMessage" ADD COLUMN IF NOT EXISTS "PurgedOn" timestamptz NULL;
CREATE TABLE IF NOT EXISTS "FacilityChatRetentionPolicy" (
 "SourceChannelId" bigint PRIMARY KEY REFERENCES "FacilityChatChannel"("Id"),
 "Enabled" boolean NOT NULL DEFAULT false, "Days" integer NOT NULL CHECK("Days" BETWEEN 1 AND 3650),
 "IncludePrivate" boolean NOT NULL DEFAULT false, "Version" integer NOT NULL DEFAULT 1,
 "ChangedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "ChangedOn" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "FacilityChatRetentionRun" (
 "Id" uuid PRIMARY KEY, "SourceChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"),
 "ActorId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "PolicyVersion" integer NOT NULL,
 "Days" integer NOT NULL, "IncludePrivate" boolean NOT NULL, "Cutoff" timestamptz NOT NULL, "CreatedOn" timestamptz NOT NULL,
 "Reason" varchar(500) NOT NULL, "Messages" integer NOT NULL, "Attachments" integer NOT NULL, "Bytes" bigint NOT NULL,
 "Revisions" integer NOT NULL, "Reactions" integer NOT NULL, "Notices" integer NOT NULL
);
CREATE TABLE IF NOT EXISTS "FacilityChatFileDeletion" (
 "Id" uuid PRIMARY KEY, "RunId" uuid NULL REFERENCES "FacilityChatRetentionRun"("Id"),
 "Kind" varchar(12) NOT NULL CHECK("Kind" IN ('Image','Document')), "Size" bigint NOT NULL,
 "QueuedOn" timestamptz NOT NULL, "CompletedOn" timestamptz NULL, "Attempts" integer NOT NULL DEFAULT 0,
 "LastAttemptOn" timestamptz NULL, "Error" varchar(40) NULL
);
CREATE INDEX IF NOT EXISTS "IX_ChatRetention_Age" ON "FacilityChatMessage"("ChannelId","CreatedOn","Id") WHERE "PurgedOn" IS NULL;
CREATE INDEX IF NOT EXISTS "IX_ChatRetention_Runs" ON "FacilityChatRetentionRun"("SourceChannelId","CreatedOn" DESC);
CREATE INDEX IF NOT EXISTS "IX_ChatFileDeletion_Pending" ON "FacilityChatFileDeletion"("QueuedOn") WHERE "CompletedOn" IS NULL;
COMMIT;
