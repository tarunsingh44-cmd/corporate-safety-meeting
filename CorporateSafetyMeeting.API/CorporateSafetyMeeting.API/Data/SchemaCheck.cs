using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Data;

// `npm run db:update` records every database update it applies in "SchemaMigration". The update files are embedded
// in this build (see the .csproj), so the API can tell at startup whether the database has all of them and refuse
// to start with a clear message, instead of failing later with errors on individual pages.
public static partial class SchemaCheck
{
    public const string ReferenceData = "000-reference-data.sql"; // Optional starter values, not a schema change.

    public static IReadOnlyList<string> Required { get; } = typeof(SchemaCheck).Assembly.GetManifestResourceNames()
        .Where(name => name.StartsWith("Database/", StringComparison.Ordinal))
        .Select(name => name["Database/".Length..])
        .Where(name => UpdateName().IsMatch(name) && name != ReferenceData)
        .Order(StringComparer.Ordinal).ToArray();

    public static async Task<string[]> MissingAsync(DbContext db, CancellationToken cancellationToken = default)
    {
        var recorded = await db.Database.SqlQuery<bool>($"""
            SELECT to_regclass('public."SchemaMigration"') IS NOT NULL AS "Value"
            """).SingleAsync(cancellationToken);
        if (!recorded) return [.. Required];
        var applied = await db.Database.SqlQuery<string>($"""SELECT "Name" AS "Value" FROM "SchemaMigration" """).ToListAsync(cancellationToken);
        return Required.Except(applied, StringComparer.Ordinal).ToArray();
    }

    public static string Message(IReadOnlyCollection<string> missing) =>
        $"The database is missing {missing.Count} update(s): {string.Join(", ", missing)}. " +
        "Run \"npm run db:update\" in CorporateSafetyMeeting.Web (\"npm run db:status\" lists them), then start the API again.";

    [GeneratedRegex(@"^\d{3}-[a-z0-9-]+\.sql$")]
    private static partial Regex UpdateName();
}
