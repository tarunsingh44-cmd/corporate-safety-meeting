using CorporateSafetyMeeting.API.Configurations;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Data
{
    public class ApplicationDbContext : DbContext
    {
        public ApplicationDbContext
        (
            DbContextOptions<ApplicationDbContext> options
        ) : base(options)
        {

        }

        // Master Tables

        public DbSet<MeetingType> MeetingTypes { get; set; }

        //public DbSet<MeetingTemplate> MeetingTemplates { get; set; }

        public DbSet<MeetingModeMaster> MeetingModesMasters { get; set; }

        public DbSet<MeetingStatusMaster> MeetingStatuses { get; set; }

        //public DbSet<ParticipantRoleMaster> ParticipantRoles { get; set; }

        //public DbSet<InvitationStatusMaster> InvitationStatuses { get; set; }

        public DbSet<AttendanceStatusMaster> AttendanceStatuses { get; set; }

        public DbSet<RecurrenceFrequencyMaster> RecurrenceFrequencies { get; set; }
        public DbSet<AgendaStatusMaster> AgendaStatuses { get; set; }
        public DbSet<PriorityMaster> Priorities { get; set; }
        public DbSet<ActionItemStatusMaster> ActionItemStatuses { get; set; }

        // Core Tables

        public DbSet<MeetingSeries> MeetingSeries { get; set; }
        public DbSet<MeetingSchedule> MeetingSchedules { get; set; }

        public DbSet<MeetingRecurrence> MeetingRecurrences { get; set; }

        public DbSet<MeetingOccurrence> MeetingOccurrences { get; set; }

        public DbSet<MeetingRoomPresence> RoomPresences => Set<MeetingRoomPresence>();
        public DbSet<GuestInvitation> GuestInvitations => Set<GuestInvitation>();
        public DbSet<GuestSession> GuestSessions => Set<GuestSession>();
        public DbSet<GuestRoomPresence> GuestRoomPresences => Set<GuestRoomPresence>();
        public DbSet<GuestRoomVisit> GuestRoomVisits => Set<GuestRoomVisit>();
        public DbSet<MeetingAttendanceInterval> AttendanceIntervals => Set<MeetingAttendanceInterval>();

        // Operational Tables

        public DbSet<MeetingParticipant> MeetingParticipants { get; set; }

        public DbSet<MeetingAgenda> MeetingAgendas { get; set; }

        //public DbSet<MeetingChecklist> MeetingChecklists { get; set; }

        public DbSet<MeetingAttendance> MeetingAttendances { get; set; }

        public DbSet<MeetingMinutes> MeetingMinutes { get; set; }

        public DbSet<MeetingActionItem> MeetingActionItems { get; set; }

        //public DbSet<MeetingExternalParticipant> MeetingExternalParticipants { get; set; }

        //public DbSet<MeetingAuditLog> MeetingAuditLogs { get; set; }



        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.ApplyConfiguration(new MeetingSeriesConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingScheduleConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingParticipantConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingRecurrenceConfiguration());
            modelBuilder.ApplyConfiguration(new RecurrenceFrequencyMasterConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingOccurrenceConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingStatusMasterConfiguration());
            modelBuilder.ApplyConfiguration(new AttendanceStatusMasterConfiguration());
            modelBuilder.ApplyConfiguration(new AgendaStatusMasterConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingAgendaConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingMinutesConfiguration());
            modelBuilder.ApplyConfiguration(new PriorityMasterConfiguration());
            modelBuilder.ApplyConfiguration(new ActionItemStatusMasterConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingActionItemConfiguration());
            modelBuilder.ApplyConfiguration(new MeetingModeMasterConfiguration());
            modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
        }

    }
}
