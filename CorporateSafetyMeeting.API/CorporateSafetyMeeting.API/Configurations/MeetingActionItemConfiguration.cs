using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingActionItemConfiguration : IEntityTypeConfiguration<MeetingActionItem>
    {
        public void Configure(EntityTypeBuilder<MeetingActionItem> builder)
        {
            builder.ToTable("MeetingActionItem");

            builder.HasKey(x => x.MeetingActionItemId);

            builder.Property(x => x.ActionDescription)
                .IsRequired();

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasColumnType("timestamp without time zone")
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
            builder.Property(x => x.ModifiedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.ClosedOn).HasColumnType("timestamp without time zone");

            builder.HasOne(x => x.MeetingOccurrence)
                .WithMany()
                .HasForeignKey(x => x.MeetingOccurrenceId);

            builder.HasOne(x => x.MeetingAgenda)
                .WithMany()
                .HasForeignKey(x => x.MeetingAgendaId);

            builder.HasOne(x => x.Priority)
                .WithMany()
                .HasForeignKey(x => x.PriorityId);

            builder.HasOne(x => x.ActionItemStatus)
                .WithMany()
                .HasForeignKey(x => x.ActionItemStatusId);
        }
    }
}
