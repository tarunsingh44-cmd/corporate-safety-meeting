# Corporate Safety Meeting (SafetyMeet)

A meeting management system for EHS, Safety and Admin teams. It covers the whole life of a safety
meeting: planning a meeting series, scheduling occurrences, inviting employees and external guests,
holding the meeting online (WebRTC audio/video), physically or hybrid, and then recording attendance,
minutes, decisions and action items.

**Stack:** Angular 21 (NgModule-based) · ASP.NET Core 8 Web API · SignalR · PostgreSQL

## Repository layout

| Path | Contents |
|---|---|
| `CorporateSafetyMeeting.API/` | ASP.NET Core Web API (controllers, services, repositories, SignalR hubs, EF migrations, SQL scripts in `Database/`) |
| `CorporateSafetyMeeting.Web/` | Angular web application, documentation (`docs/`), deployment notes (`deployment/`) and verification scripts (`scripts/`) |
| `CSMDB.backup` | PostgreSQL backup of the `CorporateSafetyMeetingDB` database (taken 8 December 2026) |
| `Corporate_Safety_Conference_Project_Master_Prompt.md` | Project goals, scope and working notes |

Detailed feature notes and the illustrated help manual are in
[`CorporateSafetyMeeting.Web/README.md`](CorporateSafetyMeeting.Web/CorporateSafetyMeeting.Web/README.md).

## Restoring the database

`CSMDB.backup` is a PostgreSQL custom-format dump (`pg_dump -F c`), made with PostgreSQL 18.

```powershell
# create an empty database, then restore into it
createdb -U postgres CorporateSafetyMeetingDB
pg_restore -U postgres -d CorporateSafetyMeetingDB --no-owner CSMDB.backup
```

Or in pgAdmin: right-click the new database → **Restore…** → choose `CSMDB.backup`.

The API connects with a least-privileged `safetymeet_app` login. Create it with
`CorporateSafetyMeeting.API/CorporateSafetyMeeting.API/Database/app-role.sql`.

## Configuration

Connection strings are **not** stored in this repository. The API reads them from .NET user-secrets
or environment variables:

```powershell
cd CorporateSafetyMeeting.API/CorporateSafetyMeeting.API
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "Host=localhost;Port=5432;Database=CorporateSafetyMeetingDB;Username=safetymeet_app;Password=<password>"
dotnet user-secrets set "ConnectionStrings:AdminConnection"   "Host=localhost;Port=5432;Database=CorporateSafetyMeetingDB;Username=postgres;Password=<password>"
```

## Running locally

```powershell
# API
cd CorporateSafetyMeeting.API/CorporateSafetyMeeting.API
dotnet run

# Web
cd CorporateSafetyMeeting.Web/CorporateSafetyMeeting.Web
npm install
npm start
```
