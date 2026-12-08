using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

public class MeetingModeMasterConfiguration
    : IEntityTypeConfiguration<MeetingModeMaster>
{
    public void Configure(
        EntityTypeBuilder<MeetingModeMaster> builder)
    {
        builder.ToTable("MeetingModeMaster");

        builder.HasKey(x => x.MeetingModeId);

        builder.Property(x => x.MeetingModeId)
            .HasColumnName("MeetingModeId");

        builder.Property(x => x.MeetingModeName)
            .HasColumnName("MeetingModeName")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.Description)
            .HasColumnName("Description");

        builder.Property(x => x.IsDeleted)
            .HasColumnName("IsDeleted")
            .HasColumnType("char(1)")
            .IsRequired();

        builder.Property(x => x.CreatedOn)
            .HasColumnName("CreatedOn");

        builder.Property(x => x.ModifiedOn)
            .HasColumnName("ModifiedOn");
    }
}