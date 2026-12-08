using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;
internal static class MeetingNotificationWriter
{
    // Called inside the lifecycle transaction while its occurrence lock is held.
    public static Task NotifyChange(ApplicationDbContext db,long id,string kind,int actor,string? note=null) => db.Database.ExecuteSqlInterpolatedAsync($"""
        INSERT INTO "MeetingNotification" ("RecipientId","Kind","MessageKey","Note","CreatedBy","CreatedOn")
        SELECT selected."Id",{kind},{kind}||':'||o.xmin::text,{note},{actor},timezone('UTC',now())
        FROM (
          SELECT DISTINCT ON (d."MeetingParticipantId") d."Id",i."MeetingOccurrenceId"
          FROM "MeetingInvitationRecipient" d JOIN "MeetingInvitation" i ON i."Id"=d."MeetingInvitationId"
          JOIN "MeetingParticipant" p ON p."MeetingParticipantId"=d."MeetingParticipantId"
          JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
          JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId"
          JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId"
          WHERE i."MeetingOccurrenceId"={id} AND p."IsDeleted"='N' AND r."IsDeleted"='N' AND e."IsDeleted"='N' AND a."Enabled"
          ORDER BY d."MeetingParticipantId",i."Revision" DESC
        ) selected JOIN "MeetingOccurrence" o ON o."MeetingOccurrenceId"=selected."MeetingOccurrenceId"
        ON CONFLICT ("RecipientId","MessageKey") DO NOTHING
        """);
}
