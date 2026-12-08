BEGIN;
CREATE TABLE IF NOT EXISTS "FacilityState" ("Id" integer PRIMARY KEY CHECK("Id"=1), "Version" bigint NOT NULL DEFAULT 1);
INSERT INTO "FacilityState" ("Id") VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS "FacilityType" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "Code" varchar(40) NOT NULL,
 "Name" varchar(100) NOT NULL, "Active" boolean NOT NULL DEFAULT true, "Version" integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_FacilityType_Code" ON "FacilityType"(lower("Code"));
CREATE TABLE IF NOT EXISTS "Facility" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "TypeId" bigint NOT NULL REFERENCES "FacilityType"("Id"),
 "ParentId" bigint NULL REFERENCES "Facility"("Id"), "Code" varchar(60) NOT NULL, "Name" varchar(160) NOT NULL,
 "Active" boolean NOT NULL DEFAULT true, "Version" integer NOT NULL DEFAULT 1,
 CHECK("ParentId" IS NULL OR "ParentId"<>"Id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_Facility_Code" ON "Facility"(lower("Code"));
CREATE INDEX IF NOT EXISTS "IX_Facility_Parent" ON "Facility"("ParentId");
CREATE TABLE IF NOT EXISTS "EmployeeFacilityAssignment" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "FacilityId" bigint NOT NULL REFERENCES "Facility"("Id"), "IsPrimary" boolean NOT NULL DEFAULT false,
 "Active" boolean NOT NULL DEFAULT true, "StartedOn" timestamptz NOT NULL, "EndedOn" timestamptz NULL,
 "Version" integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_EmployeeFacility_Active" ON "EmployeeFacilityAssignment"("EmployeeId","FacilityId") WHERE "Active";
CREATE UNIQUE INDEX IF NOT EXISTS "UX_EmployeeFacility_Primary" ON "EmployeeFacilityAssignment"("EmployeeId") WHERE "Active" AND "IsPrimary";
CREATE INDEX IF NOT EXISTS "IX_EmployeeFacility_Facility" ON "EmployeeFacilityAssignment"("FacilityId");
CREATE TABLE IF NOT EXISTS "FacilityChatRole" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "Name" varchar(100) NOT NULL,
 "Permissions" text[] NOT NULL DEFAULT '{}', "Rank" integer NOT NULL DEFAULT 0 CHECK("Rank" BETWEEN 0 AND 100),
 "Active" boolean NOT NULL DEFAULT true, "Version" integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_FacilityChatRole_Name" ON "FacilityChatRole"(lower("Name"));
CREATE TABLE IF NOT EXISTS "FacilityChatGrant" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "EmployeeId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "FacilityId" bigint NOT NULL REFERENCES "Facility"("Id"), "RoleId" bigint NOT NULL REFERENCES "FacilityChatRole"("Id"),
 "IncludeDescendants" boolean NOT NULL DEFAULT false, "Active" boolean NOT NULL DEFAULT true,
 "ExpiresAt" timestamptz NULL, "Version" integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX IF NOT EXISTS "UX_FacilityChatGrant_Active" ON "FacilityChatGrant"("EmployeeId","FacilityId","RoleId") WHERE "Active";
CREATE TABLE IF NOT EXISTS "FacilityAudit" (
 "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, "ActorId" integer NOT NULL REFERENCES "Employees"("EmployeeId"),
 "Action" varchar(100) NOT NULL, "Entity" varchar(60) NOT NULL, "EntityId" bigint NOT NULL,
 "Details" jsonb NOT NULL, "CreatedOn" timestamptz NOT NULL
);
COMMIT;
