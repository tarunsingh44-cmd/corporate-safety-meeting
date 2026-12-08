using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingAttendanceConfiguration
        : IEntityTypeConfiguration<MeetingAttendance>
    {
        public void Configure(EntityTypeBuilder<MeetingAttendance> builder)
        {
            builder.ToTable("MeetingAttendance");

            builder.HasKey(x => x.MeetingAttendanceId);
            builder.Property(x => x.JoinTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.LeaveTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ApprovedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.CreatedOn).HasColumnType("timestamp without time zone");

            builder.Property(x => x.Remarks)
                .HasMaxLength(500);

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd();

            builder.HasOne(x => x.MeetingOccurrence)
                .WithMany()
                .HasForeignKey(x => x.MeetingOccurrenceId);

            builder.HasOne(x => x.AttendanceStatus)
                .WithMany()
                .HasForeignKey(x => x.AttendanceStatusId);
        }
    }
}
