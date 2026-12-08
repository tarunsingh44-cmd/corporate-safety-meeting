using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class AgendaStatusMasterConfiguration : IEntityTypeConfiguration<AgendaStatusMaster>
    {
        public void Configure(EntityTypeBuilder<AgendaStatusMaster> builder)
        {
            builder.ToTable("AgendaStatusMaster");

            builder.HasKey(x => x.AgendaStatusId);

            builder.Property(x => x.StatusName)
                .HasMaxLength(100)
                .IsRequired();

            builder.Property(x => x.Description)
                .HasMaxLength(300);

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
        }
    }
}