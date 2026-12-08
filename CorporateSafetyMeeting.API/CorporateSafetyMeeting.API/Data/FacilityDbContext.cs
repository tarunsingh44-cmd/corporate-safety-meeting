using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Data;
public sealed partial class FacilityDbContext(DbContextOptions<FacilityDbContext> options):DbContext(options)
{
 public DbSet<Facility> Facilities=>Set<Facility>();
 public DbSet<FacilityType> Types=>Set<FacilityType>();
 public DbSet<FacilityState> State=>Set<FacilityState>();
 public DbSet<EmployeeFacilityAssignment> Assignments=>Set<EmployeeFacilityAssignment>();
 public DbSet<FacilityChatRole> Roles=>Set<FacilityChatRole>();
 public DbSet<FacilityChatGrant> Grants=>Set<FacilityChatGrant>();
 public DbSet<FacilityAudit> Audits=>Set<FacilityAudit>();
 protected override void OnModelCreating(ModelBuilder m)
 {
  m.Entity<Facility>().ToTable("Facility");m.Entity<FacilityType>().ToTable("FacilityType");
  m.Entity<FacilityState>().ToTable("FacilityState");m.Entity<FacilityState>().Property(x=>x.Id).ValueGeneratedNever();
  m.Entity<EmployeeFacilityAssignment>().ToTable("EmployeeFacilityAssignment");
  m.Entity<FacilityChatRole>().ToTable("FacilityChatRole");m.Entity<FacilityChatGrant>().ToTable("FacilityChatGrant");
  m.Entity<FacilityAudit>().ToTable("FacilityAudit");m.Entity<FacilityAudit>().Property(x=>x.Details).HasColumnType("jsonb");
  ConfigureChat(m);
 }
 partial void ConfigureChat(ModelBuilder m);
}
