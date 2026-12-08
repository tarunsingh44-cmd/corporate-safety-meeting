using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CorporateSafetyMeeting.API.Configurations;
public sealed class GuestInvitationConfiguration : IEntityTypeConfiguration<GuestInvitation>
{
 public void Configure(EntityTypeBuilder<GuestInvitation> b) { b.ToTable("GuestInvitation");b.HasKey(x=>x.Id);b.Property(x=>x.Name).HasMaxLength(200);b.Property(x=>x.Email).HasMaxLength(320);b.Property(x=>x.TokenHash).HasMaxLength(64); }
}
public sealed class GuestSessionConfiguration : IEntityTypeConfiguration<GuestSession>
{
 public void Configure(EntityTypeBuilder<GuestSession> b) { b.ToTable("GuestSession");b.HasKey(x=>x.Id); }
}
public sealed class GuestPresenceConfiguration : IEntityTypeConfiguration<GuestRoomPresence>
{
 public void Configure(EntityTypeBuilder<GuestRoomPresence> b) { b.ToTable("GuestRoomPresence");b.HasKey(x=>x.ConnectionId);b.Property(x=>x.LastSeenOn).HasColumnType("timestamp without time zone"); }
}
public sealed class GuestVisitConfiguration : IEntityTypeConfiguration<GuestRoomVisit>
{
 public void Configure(EntityTypeBuilder<GuestRoomVisit> b) { b.ToTable("GuestRoomVisit");b.HasKey(x=>x.Id);b.Property(x=>x.JoinedOn).HasColumnType("timestamp without time zone");b.Property(x=>x.LeftOn).HasColumnType("timestamp without time zone");b.Property(x=>x.LastSeenOn).HasColumnType("timestamp without time zone"); }
}
