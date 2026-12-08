using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingRecurrenceConfiguration : IEntityTypeConfiguration<MeetingRecurrence>
    {
        public void Configure(EntityTypeBuilder<MeetingRecurrence> builder)
        {
            builder.ToTable("MeetingRecurrence");

            builder.HasKey(x => x.MeetingRecurrenceId);

            builder.Property(x => x.RepeatInterval)
                .HasDefaultValue(1);

            builder.Property(x => x.DaysOfWeek)
                .HasMaxLength(100);

            builder.Property(x => x.RecurrenceEndType)
                .HasMaxLength(20);

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd();

            builder.HasOne(x => x.MeetingSeries)
                .WithMany()
                .HasForeignKey(x => x.MeetingSeriesId)
                .OnDelete(DeleteBehavior.Restrict);

            builder.HasOne(x => x.RecurrenceFrequency)
                .WithMany()
                .HasForeignKey(x => x.RecurrenceFrequencyId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}