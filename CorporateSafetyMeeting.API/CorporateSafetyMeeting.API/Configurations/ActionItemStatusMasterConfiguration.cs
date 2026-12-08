using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class ActionItemStatusMasterConfiguration : IEntityTypeConfiguration<ActionItemStatusMaster>
    {
        public void Configure(EntityTypeBuilder<ActionItemStatusMaster> builder)
        {
            builder.ToTable("ActionItemStatusMaster");

            builder.HasKey(x => x.ActionItemStatusId);

            builder.Property(x => x.StatusName)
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