using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

public class MeetingTypeConfiguration
    : IEntityTypeConfiguration<MeetingType>
{
    public void Configure(
        EntityTypeBuilder<MeetingType> builder)
    {
        builder.ToTable("MeetingType");

        builder.HasKey(x => x.MeetingTypeId);

        builder.Property(x => x.MeetingTypeId)
            .HasColumnName("MeetingTypeId");

        builder.Property(x => x.MeetingTypeName)
            .HasColumnName("MeetingTypeName")
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.Description)
            .HasColumnName("Description");

        builder.Property(x => x.IsRecurringAllowed)
            .HasColumnName("IsRecurringAllowed")
            .HasColumnType("char(1)")
            .IsRequired();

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