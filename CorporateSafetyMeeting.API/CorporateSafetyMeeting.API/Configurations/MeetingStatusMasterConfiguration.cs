using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingStatusMasterConfiguration : IEntityTypeConfiguration<MeetingStatusMaster>
    {
        public void Configure(EntityTypeBuilder<MeetingStatusMaster> builder)
        {
            builder.ToTable("MeetingStatusMaster");

            builder.HasKey(x => x.MeetingStatusId);

            builder.Property(x => x.StatusName)
                .HasMaxLength(50)
                .IsRequired();

            builder.Property(x => x.Description)
                .HasMaxLength(250);

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasDefaultValueSql("CURRENT_TIMESTAMP")
                .ValueGeneratedOnAdd();
        }
    }
}