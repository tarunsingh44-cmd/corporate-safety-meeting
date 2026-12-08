using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace CorporateSafetyMeeting.API.Common;

// Lets a service method run in its own transaction when called on its own, or join the caller's transaction
// when it is one step of a larger operation (the one-page meeting planner creates a series, schedule,
// recurrence, meetings and participants together, and any failure undoes all of them).
// Only the owner commits; a joined step leaves commit or rollback to the caller.
public sealed class AmbientTransaction : IAsyncDisposable
{
    private readonly IDbContextTransaction? owned;
    private AmbientTransaction(IDbContextTransaction? owned) => this.owned = owned;

    public static async Task<AmbientTransaction> BeginAsync(DbContext context, IsolationLevel? isolation = null)
    {
        if (context.Database.CurrentTransaction is not null) return new AmbientTransaction(null);
        return new AmbientTransaction(isolation is { } level
            ? await context.Database.BeginTransactionAsync(level)
            : await context.Database.BeginTransactionAsync());
    }

    public Task CommitAsync() => owned?.CommitAsync() ?? Task.CompletedTask;
    public ValueTask DisposeAsync() => owned?.DisposeAsync() ?? ValueTask.CompletedTask;
}
