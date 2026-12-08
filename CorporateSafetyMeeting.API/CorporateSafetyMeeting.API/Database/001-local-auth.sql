-- Additive, repeatable migration. Does not alter existing meeting/employee records.
BEGIN;
CREATE TABLE IF NOT EXISTS "AppAccount" (
    "Id" integer PRIMARY KEY CHECK ("Id" = 1),
    "EmployeeId" integer NOT NULL UNIQUE REFERENCES "Employees" ("EmployeeId"),
    "Username" varchar(64) NOT NULL,
    "NormalizedUsername" varchar(64) NOT NULL UNIQUE,
    "PasswordHash" text NOT NULL,
    "Enabled" boolean NOT NULL DEFAULT true,
    "FailedAttempts" integer NOT NULL DEFAULT 0,
    "LockedUntil" timestamptz NULL,
    "CreatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS "AppSession" (
    "Id" uuid PRIMARY KEY,
    "AccountId" integer NOT NULL REFERENCES "AppAccount" ("Id") ON DELETE CASCADE,
    "ExpiresAt" timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS "IX_AppSession_AccountId" ON "AppSession" ("AccountId");
COMMIT;
