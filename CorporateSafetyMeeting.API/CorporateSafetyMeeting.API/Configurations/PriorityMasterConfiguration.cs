using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class PriorityMasterConfiguration : IEntityTypeConfiguration<PriorityMaster>
    {
        public void Configure(EntityTypeBuilder<PriorityMaster> builder)
        {
            builder.ToTable("PriorityMaster");

            builder.HasKey(x => x.PriorityId);

            builder.Property(x => x.PriorityName)
                .HasMaxLength(50)
                .IsRequired();

            builder.Property(x => x.Description)
                .HasMaxLength(250);

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
        }
    }
}