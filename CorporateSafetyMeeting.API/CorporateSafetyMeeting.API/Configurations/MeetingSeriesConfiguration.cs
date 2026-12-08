using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingSeriesConfiguration : IEntityTypeConfiguration<MeetingSeries>
    {
        public void Configure(EntityTypeBuilder<MeetingSeries> builder)
        {
            builder.ToTable("MeetingSeries");

            builder.HasKey(x => x.MeetingSeriesId);

            builder.Property(x => x.MeetingCodePrefix)
                .HasMaxLength(20)
                .IsRequired();

            builder.Property(x => x.Title)
                .HasMaxLength(300)
                .IsRequired();

            builder.Property(x => x.Department)
                .HasMaxLength(100);

            builder.Property(x => x.IsRecurring)
                .HasDefaultValue('N');

            builder.Property(x => x.IsActive)
                .HasDefaultValue('Y');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
        }
    }
}