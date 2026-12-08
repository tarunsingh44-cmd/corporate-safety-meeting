using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingScheduleConfiguration : IEntityTypeConfiguration<MeetingSchedule>
    {
        public void Configure(EntityTypeBuilder<MeetingSchedule> builder)
        {
            // Table
            builder.ToTable("MeetingSchedule");

            // Primary Key
            builder.HasKey(x => x.MeetingScheduleId);

            // Properties
            builder.Property(x => x.TimeZone)
                .HasMaxLength(100)
                .HasDefaultValue("Asia/Kolkata");

            builder.Property(x => x.PhysicalLocation)
                .HasMaxLength(250);

            builder.Property(x => x.OnlineMeetingEnabled)
                .HasDefaultValue('N');

            builder.Property(x => x.IsActive)
                .HasDefaultValue('Y');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd(); ;

            // Relationship
            builder.HasOne(x => x.MeetingSeries)
                .WithMany()
                .HasForeignKey(x => x.MeetingSeriesId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}