-- Least-privileged login for the API: read/write application data only.
-- It cannot create, alter or drop tables, create databases, or read other databases.
-- Run as the database owner with:  psql -v app_password='...' -f app-role.sql
-- (scripts/setup-db-role.mjs does this and stores the connection in .NET user-secrets.)
-- Migrations (Database/0NN-*.sql) keep running as the owner; default privileges below cover new tables.
SELECT format('CREATE ROLE safetymeet_app LOGIN') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'safetymeet_app') \gexec
ALTER ROLE safetymeet_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 200 PASSWORD :'app_password';
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO safetymeet_app', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO safetymeet_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO safetymeet_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO safetymeet_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO safetymeet_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO safetymeet_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO safetymeet_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO safetymeet_app;
