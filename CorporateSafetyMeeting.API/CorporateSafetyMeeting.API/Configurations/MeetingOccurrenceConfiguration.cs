using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingOccurrenceConfiguration : IEntityTypeConfiguration<MeetingOccurrence>
    {
        public void Configure(EntityTypeBuilder<MeetingOccurrence> builder)
        {
            builder.ToTable("MeetingOccurrence");

            builder.HasKey(x => x.MeetingOccurrenceId);

            // These columns store local schedule clocks, as confirmed in the existing PostgreSQL schema.
            builder.Property(x => x.ScheduledStartDateTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ScheduledEndDateTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ActualStartDateTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ActualEndDateTime).HasColumnType("timestamp without time zone");
            builder.Property(x => x.CreatedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ModifiedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.CancelledOn).HasColumnType("timestamp without time zone");

            builder.Property(x => x.MeetingCode)
                .HasMaxLength(30)
                .IsRequired();

            builder.HasIndex(x => x.MeetingCode)
                .IsUnique();

            builder.Property(x => x.TimeZone).HasMaxLength(100).IsRequired();

            builder.Property(x => x.PhysicalLocation)
                .HasMaxLength(300);

            builder.Property(x => x.MeetingLink)
                .HasMaxLength(1000);

            builder.Property(x => x.CancellationReason)
                .HasMaxLength(500);

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd();

            builder.HasOne(x => x.MeetingSeries)
                .WithMany()
                .HasForeignKey(x => x.MeetingSeriesId);

            builder.HasOne(x => x.MeetingStatus)
                .WithMany()
                .HasForeignKey(x => x.MeetingStatusId);
        }
    }
}
