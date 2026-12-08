using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingMinutesConfiguration : IEntityTypeConfiguration<MeetingMinutes>
    {
        public void Configure(EntityTypeBuilder<MeetingMinutes> builder)
        {
            builder.ToTable("MeetingMinutes");

            builder.HasKey(x => x.MeetingMinutesId);

            builder.Property(x => x.IsFinal)
                .HasDefaultValue('N');

            builder.Property(x => x.VersionNo)
                .HasDefaultValue(1);

            builder.Property(x => x.CreatedOn)
                .HasColumnType("timestamp without time zone")
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
            builder.Property(x => x.PreparedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ApprovedOn).HasColumnType("timestamp without time zone");

            builder.HasIndex(x => x.MeetingOccurrenceId)
                .IsUnique();

            builder.HasOne(x => x.MeetingOccurrence)
                .WithMany()
                .HasForeignKey(x => x.MeetingOccurrenceId);
        }
    }
}
