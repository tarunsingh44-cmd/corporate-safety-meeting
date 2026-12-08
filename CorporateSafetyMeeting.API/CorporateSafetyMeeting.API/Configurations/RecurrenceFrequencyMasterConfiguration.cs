using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class RecurrenceFrequencyMasterConfiguration : IEntityTypeConfiguration<RecurrenceFrequencyMaster>
    {
        public void Configure(EntityTypeBuilder<RecurrenceFrequencyMaster> builder)
        {
            builder.ToTable("RecurrenceFrequencyMaster");

            builder.HasKey(x => x.RecurrenceFrequencyId);

            builder.Property(x => x.FrequencyName)
                .HasMaxLength(100)
                .IsRequired();

            builder.Property(x => x.Description)
                .HasMaxLength(300);

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd();
        }
    }
}