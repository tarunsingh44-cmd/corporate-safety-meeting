namespace CorporateSafetyMeeting.API.DTOs.Responses
{
    public class AttendanceSummaryResponse
    {
        public int TotalParticipants { get; set; }

        public int Present { get; set; }

        public int Absent { get; set; }

        public int Late { get; set; }

        public int Excused { get; set; }

        public double AttendancePercentage { get; set; }
    }
}