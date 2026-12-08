BEGIN;
CREATE TABLE IF NOT EXISTS "FacilityChatChannel" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "FacilityId" bigint NOT NULL REFERENCES "Facility"("Id"),
 "Name" varchar(120) NOT NULL, "Kind" varchar(20) NOT NULL CHECK("Kind" IN ('Discussion','Announcements','Direct')),
 "IncludeDescendants" boolean NOT NULL DEFAULT false, "MemberRoleId" bigint NULL REFERENCES "FacilityChatRole"("Id"),
 "Active" boolean NOT NULL DEFAULT true, "Version" integer NOT NULL DEFAULT 1,
 "SourceChannelId" bigint NULL REFERENCES "FacilityChatChannel"("Id"),
 "DirectEmployeeA" integer NULL REFERENCES "Employees"("EmployeeId"), "DirectEmployeeB" integer NULL REFERENCES "Employees"("EmployeeId"),
 CHECK(("Kind"='Direct' AND "SourceChannelId" IS NOT NULL AND "DirectEmployeeA" IS NOT NULL AND "DirectEmployeeB" IS NOT NULL AND "DirectEmployeeA"<"DirectEmployeeB")
  OR ("Kind"<>'Direct' AND "SourceChannelId" IS NULL AND "DirectEmployeeA" IS NULL AND "DirectEmployeeB" IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_FacilityChat_Direct" ON "FacilityChatChannel"("SourceChannelId","DirectEmployeeA","DirectEmployeeB") WHERE "Kind"='Direct';
CREATE TABLE IF NOT EXISTS "FacilityChatMessage" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"),
 "SenderId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "ClientId" uuid NOT NULL,
 "Body" varchar(4000) NOT NULL, "ReplyToId" bigint NULL, "MentionIds" integer[] NOT NULL DEFAULT '{}',
 "MentionEveryone" boolean NOT NULL DEFAULT false, "RequiresAcknowledgement" boolean NOT NULL DEFAULT false,
 "Pinned" boolean NOT NULL DEFAULT false, "Deleted" boolean NOT NULL DEFAULT false, "Version" integer NOT NULL DEFAULT 1,
 "CreatedOn" timestamptz NOT NULL, "EditedOn" timestamptz NULL,
 UNIQUE("Id","ChannelId"), UNIQUE("SenderId","ClientId"),
 FOREIGN KEY("ReplyToId","ChannelId") REFERENCES "FacilityChatMessage"("Id","ChannelId")
);
CREATE INDEX IF NOT EXISTS "IX_FacilityChatMessage_Channel" ON "FacilityChatMessage"("ChannelId","Id" DESC);
CREATE TABLE IF NOT EXISTS "FacilityChatRevision" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "MessageId" bigint NOT NULL REFERENCES "FacilityChatMessage"("Id"),
 "ActorId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "OldBody" text NOT NULL,
 "Reason" varchar(500) NOT NULL, "CreatedOn" timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS "FacilityChatAttachment" (
 "Id" uuid PRIMARY KEY, "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"),
 "OwnerId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "MessageId" bigint NULL,
 "Name" varchar(200) NOT NULL, "Size" bigint NOT NULL, "Width" integer NOT NULL, "Height" integer NOT NULL, "CreatedOn" timestamptz NOT NULL,
 FOREIGN KEY("MessageId","ChannelId") REFERENCES "FacilityChatMessage"("Id","ChannelId")
);
CREATE TABLE IF NOT EXISTS "FacilityChatReaction" (
 "MessageId" bigint NOT NULL REFERENCES "FacilityChatMessage"("Id"), "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "Emoji" varchar(16) NOT NULL, PRIMARY KEY("MessageId","EmployeeId","Emoji")
);
CREATE TABLE IF NOT EXISTS "FacilityChatRead" (
 "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"), "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "LastMessageId" bigint NOT NULL DEFAULT 0, PRIMARY KEY("ChannelId","EmployeeId")
);
CREATE TABLE IF NOT EXISTS "FacilityChatNotice" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "MessageId" bigint NOT NULL REFERENCES "FacilityChatMessage"("Id"),
 "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "Kind" varchar(20) NOT NULL,
 "SeenOn" timestamptz NULL, "AcknowledgedOn" timestamptz NULL, UNIQUE("MessageId","EmployeeId")
);
CREATE TABLE IF NOT EXISTS "FacilityChatRestriction" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "FacilityId" bigint NULL REFERENCES "Facility"("Id"), "ChannelId" bigint NULL REFERENCES "FacilityChatChannel"("Id"),
 "Kind" varchar(20) NOT NULL CHECK("Kind" IN ('ReadOnly','Suspended')), "Reason" varchar(500) NOT NULL,
 "ExpiresAt" timestamptz NULL, "Active" boolean NOT NULL DEFAULT true, "CreatedBy" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "CreatedOn" timestamptz NOT NULL, "Version" integer NOT NULL DEFAULT 1,
 CHECK("FacilityId" IS NULL OR "ChannelId" IS NULL)
);
CREATE INDEX IF NOT EXISTS "IX_FacilityChatRestriction_Employee" ON "FacilityChatRestriction"("EmployeeId") WHERE "Active";
CREATE TABLE IF NOT EXISTS "FacilityChatReport" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "MessageId" bigint NOT NULL REFERENCES "FacilityChatMessage"("Id"),
 "ReporterId" integer NOT NULL REFERENCES "Employees"("EmployeeId"), "Reason" varchar(500) NOT NULL, "SnapshotBody" text NOT NULL,
 "CreatedOn" timestamptz NOT NULL, "ResolvedOn" timestamptz NULL, "ResolvedBy" integer NULL REFERENCES "Employees"("EmployeeId"),
 "Resolution" varchar(500) NULL, "Version" integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS "FacilityChatEvent" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"), "CreatedOn" timestamptz NOT NULL,
 "ProcessedOn" timestamptz NULL
);
CREATE INDEX IF NOT EXISTS "IX_FacilityChatEvent_Pending" ON "FacilityChatEvent"("Id") WHERE "ProcessedOn" IS NULL;
COMMIT;
