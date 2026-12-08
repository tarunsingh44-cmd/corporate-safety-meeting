BEGIN;
ALTER TABLE "FacilityChatChannel" DROP CONSTRAINT IF EXISTS "FacilityChatChannel_Kind_check";
ALTER TABLE "FacilityChatChannel" ADD CONSTRAINT "FacilityChatChannel_Kind_check" CHECK("Kind" IN ('Discussion','Announcements','Direct','Group'));
ALTER TABLE "FacilityChatChannel" DROP CONSTRAINT IF EXISTS "FacilityChatChannel_check";
ALTER TABLE "FacilityChatChannel" ADD CONSTRAINT "FacilityChatChannel_check" CHECK(
 ("Kind"='Direct' AND "SourceChannelId" IS NOT NULL AND "DirectEmployeeA" IS NOT NULL AND "DirectEmployeeB" IS NOT NULL AND "DirectEmployeeA"<"DirectEmployeeB") OR
 ("Kind"='Group' AND "SourceChannelId" IS NOT NULL AND "DirectEmployeeA" IS NULL AND "DirectEmployeeB" IS NULL AND "MemberRoleId" IS NULL AND NOT "IncludeDescendants") OR
 ("Kind" IN ('Discussion','Announcements') AND "SourceChannelId" IS NULL AND "DirectEmployeeA" IS NULL AND "DirectEmployeeB" IS NULL));
CREATE TABLE IF NOT EXISTS "FacilityChatGroupMember" (
 "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"),
 "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "Role" varchar(12) NOT NULL CHECK("Role" IN ('Owner','Manager','Member')),
 "Active" boolean NOT NULL DEFAULT true, "JoinedOn" timestamptz NOT NULL, "UpdatedOn" timestamptz NOT NULL,
 PRIMARY KEY("ChannelId","EmployeeId")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_FacilityChatGroup_Owner" ON "FacilityChatGroupMember"("ChannelId") WHERE "Active" AND "Role"='Owner';
CREATE INDEX IF NOT EXISTS "IX_FacilityChatGroup_Employee" ON "FacilityChatGroupMember"("EmployeeId","ChannelId") WHERE "Active";
COMMIT;
