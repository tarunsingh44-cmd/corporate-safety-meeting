using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Common;

// Company-wide transaction locks (PostgreSQL advisory locks, released at commit or rollback).
//
// Ordinary saves take the SHARED mode, so any number of them run side by side; same-record conflicts are handled by
// row locks (series → meeting → item) and version checks. The rare structural changes take the EXCLUSIVE mode, which
// waits for running saves and holds new ones back until it commits:
//   * employees  – creating, editing, archiving or restoring an employee; creating or changing sign-in accounts
//   * facilities – changing the facility structure or mapping meetings to facilities
// Chat writes are serialized among themselves by their own lock, so they no longer hold up meeting saves.
//
// Always take them in this order inside a transaction: employees, facilities, chat; then row locks.
public static class WriteLocks
{
    public const long EmployeesKey = 78361043, FacilitiesKey = 78361044, ChatKey = 78361045;

    // A save that needs its employees to stay active and its facility snapshot to stay valid until it commits.
    public static async Task SharedAsync(DbContext db)
    {
        await Employees(db);
        await Facilities(db);
    }

    public static Task Employees(DbContext db, bool exclusive = false) => Take(db, EmployeesKey, exclusive);
    public static Task Facilities(DbContext db, bool exclusive = false) => Take(db, FacilitiesKey, exclusive);
    public static Task Chat(DbContext db) => Take(db, ChatKey, exclusive: true);

    private static Task Take(DbContext db, long key, bool exclusive) =>
        db.Database.ExecuteSqlRawAsync((exclusive ? "SELECT pg_advisory_xact_lock(" : "SELECT pg_advisory_xact_lock_shared(") + key + ")");
}
