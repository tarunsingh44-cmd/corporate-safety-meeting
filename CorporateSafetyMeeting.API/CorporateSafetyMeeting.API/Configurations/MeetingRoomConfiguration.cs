using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations;

public sealed class MeetingRoomConfiguration : IEntityTypeConfiguration<MeetingRoomPresence>
{
    public void Configure(EntityTypeBuilder<MeetingRoomPresence> builder)
    {
        builder.ToTable("MeetingRoomPresence").HasKey(x => x.ConnectionId);
        builder.Property(x => x.ConnectionId).HasMaxLength(128);
        builder.Property(x => x.LastSeenOn).HasColumnType("timestamp without time zone");
    }
}
public sealed class AttendanceIntervalConfiguration : IEntityTypeConfiguration<MeetingAttendanceInterval>
{
    public void Configure(EntityTypeBuilder<MeetingAttendanceInterval> builder)
    {
        builder.ToTable("MeetingAttendanceInterval").HasKey(x => x.Id);
        builder.Property(x => x.JoinedOn).HasColumnType("timestamp without time zone");
        builder.Property(x => x.LeftOn).HasColumnType("timestamp without time zone");
        builder.Property(x => x.LastSeenOn).HasColumnType("timestamp without time zone");
        builder.Property(x => x.CloseReason).HasMaxLength(40);
    }
}
