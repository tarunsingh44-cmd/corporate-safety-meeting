using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingAgendaConfiguration : IEntityTypeConfiguration<MeetingAgenda>
    {
        public void Configure(EntityTypeBuilder<MeetingAgenda> builder)
        {
            builder.ToTable("MeetingAgenda");

            builder.HasKey(x => x.MeetingAgendaId);

            builder.Property(x => x.AgendaTitle)
                .HasMaxLength(300)
                .IsRequired();

            builder.Property(x => x.Remarks)
                .HasMaxLength(500);

            builder.Property(x => x.DeleteReason)
                .HasMaxLength(500);

            builder.Property(x => x.IsDeleted)
                .HasDefaultValue('N');

            builder.Property(x => x.CreatedOn)
                .HasColumnType("timestamp without time zone")
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
            builder.Property(x => x.ModifiedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.DeletedOn).HasColumnType("timestamp without time zone");

            builder.HasOne(x => x.MeetingOccurrence)
                .WithMany()
                .HasForeignKey(x => x.MeetingOccurrenceId);

            builder.HasOne(x => x.AgendaStatus)
                .WithMany()
                .HasForeignKey(x => x.AgendaStatusId);
        }
    }
}
