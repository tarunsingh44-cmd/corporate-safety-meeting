using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CorporateSafetyMeeting.API.Configurations
{
    public class MeetingParticipantConfiguration
        : IEntityTypeConfiguration<MeetingParticipant>
    {
        public void Configure(
            EntityTypeBuilder<MeetingParticipant> builder)
        {
            builder.ToTable("MeetingParticipant");

            builder.HasKey(x => x.MeetingParticipantId);

            builder.Property(x => x.MeetingParticipantId)
                .HasColumnName("MeetingParticipantId");

            builder.Property(x => x.MeetingOccurrenceId)
                .HasColumnName("MeetingOccurrenceId");

            builder.Property(x => x.EmployeeId)
                .HasColumnName("EmployeeId");

            builder.Property(x => x.ParticipantRoleId)
                .HasColumnName("ParticipantRoleId");

            builder.Property(x => x.InvitationStatusId)
                .HasColumnName("InvitationStatusId");

            builder.Property(x => x.AttendanceStatusId)
                .HasColumnName("AttendanceStatusId");

            builder.Property(x => x.IsRequired)
                .HasColumnName("IsRequired")
                .HasDefaultValue('Y');

            builder.Property(x => x.IsDeleted)
                .HasColumnName("IsDeleted")
                .HasDefaultValue('N');

            builder.Property(x => x.Remarks)
                .HasMaxLength(500);

            builder.Property(x => x.DeleteReason)
                .HasMaxLength(500);

            builder.Property(x => x.CreatedOn)
                .HasColumnType("timestamp without time zone")
                .HasDefaultValueSql("CURRENT_TIMESTAMP");

            builder.Property(x => x.ModifiedOn).HasColumnType("timestamp without time zone");
            builder.Property(x => x.DeletedOn).HasColumnType("timestamp without time zone");


            // Meeting Occurrence relationship
            builder.HasOne(x => x.MeetingOccurrence)
                .WithMany()
                .HasForeignKey(x => x.MeetingOccurrenceId)
                .OnDelete(DeleteBehavior.Restrict);
        }
    }
}
