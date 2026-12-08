BEGIN;
CREATE TABLE IF NOT EXISTS "FacilityChatPreference" (
 "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "ChannelId" bigint NOT NULL REFERENCES "FacilityChatChannel"("Id"),
 "Mode" varchar(12) NOT NULL CHECK ("Mode" IN ('All','Mentions','Muted')),
 "Version" integer NOT NULL DEFAULT 1 CHECK ("Version">0),
 PRIMARY KEY ("EmployeeId","ChannelId")
);
COMMIT;
