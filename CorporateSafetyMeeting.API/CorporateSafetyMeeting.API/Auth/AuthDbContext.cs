using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Auth;

public sealed class AuthDbContext(DbContextOptions<AuthDbContext> options) : DbContext(options)
{
    public DbSet<AppAccount> Accounts => Set<AppAccount>();
    public DbSet<AppSession> Sessions => Set<AppSession>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<AppAccount>().ToTable("AppAccount").HasKey(x => x.Id);
        model.Entity<AppAccount>().Property(x => x.Id).ValueGeneratedOnAdd();
        model.Entity<AppSession>().ToTable("AppSession").HasKey(x => x.Id);
        model.Entity<AppSession>().HasOne<AppAccount>().WithMany().HasForeignKey(x => x.AccountId);
    }
}

public sealed class AppAccount
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string Username { get; set; } = "";
    public string NormalizedUsername { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public bool Enabled { get; set; } = true;
    public string Role { get; set; } = "Employee";
    public bool MustChangePassword { get; set; }
    public int FailedAttempts { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class AppSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public int AccountId { get; set; }
    public DateTime ExpiresAt { get; set; } = DateTime.UtcNow.AddHours(8);
}

public sealed class AuthEmployee
{
    public int EmployeeId { get; set; }
    public string EmployeeName { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
}
