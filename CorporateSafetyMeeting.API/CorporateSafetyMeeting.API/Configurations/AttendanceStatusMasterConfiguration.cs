using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class AttendanceStatusMasterConfiguration
        : IEntityTypeConfiguration<AttendanceStatusMaster>
    {
        public void Configure(EntityTypeBuilder<AttendanceStatusMaster> builder)
        {
            builder.ToTable("AttendanceStatusMaster");

            builder.HasKey(x => x.AttendanceStatusId);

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