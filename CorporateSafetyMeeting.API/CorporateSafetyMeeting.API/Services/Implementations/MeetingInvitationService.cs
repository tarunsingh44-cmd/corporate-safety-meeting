using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;

namespace CorporateSafetyMeeting.API.Services.Implementations;

// Publication writes the authenticated inbox; an additive database trigger queues email separately.
public sealed class MeetingInvitationService(ApplicationDbContext db, MeetingAccess access, AutomaticReminderService automaticReminders)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static string Hash(object value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(value, Json))));
    private IQueryable<InvitationRow> Invitations(long id) => db.Database.SqlQuery<InvitationRow>($"""
        SELECT "Id","Revision","Fingerprint","Snapshot"::text AS "SnapshotJson" FROM "MeetingInvitation" WHERE "MeetingOccurrenceId"={id}
        """);
    private Task<InvitationRow?> Latest(long id) => Invitations(id).OrderByDescending(x=>x.Revision).FirstOrDefaultAsync();
    private static InvitationSnapshot Snapshot(InvitationRow row) => JsonSerializer.Deserialize<InvitationSnapshot>(row.SnapshotJson,Json)!;
    private async Task<MeetingOccurrence> Meeting(long id) => await db.MeetingOccurrences.AsNoTracking().Include(x=>x.MeetingSeries).Include(x=>x.MeetingStatus)
        .SingleOrDefaultAsync(x=>x.MeetingOccurrenceId==id) ?? throw new MeetingAccessException(404);
    internal static bool Scheduled(MeetingOccurrence m) => m.MeetingStatus?.IsDeleted=='N' && m.MeetingStatus.StatusName=="Scheduled" &&
        m.MeetingSeries?.IsActive=='Y' && !m.ActualStartDateTime.HasValue && !m.ActualEndDateTime.HasValue &&
        !m.CancelledOn.HasValue && !m.CancelledBy.HasValue && string.IsNullOrEmpty(m.CancellationReason);
    internal static bool Matches(InvitationSnapshot s,MeetingOccurrence m) => s.Title==m.MeetingSeries!.Title && s.MeetingCode==m.MeetingCode &&
        s.ModeId==m.MeetingSeries.MeetingModeId && s.LocalStart==m.ScheduledStartDateTime && s.LocalEnd==m.ScheduledEndDateTime && s.TimeZone==m.TimeZone &&
        s.Location==m.PhysicalLocation && s.MeetingLink==m.MeetingLink;
    private async Task<MeetingOccurrence> Lock(long id)
    {
        await WriteLocks.Employees(db);
        var seriesId=await db.MeetingOccurrences.AsNoTracking().Where(x=>x.MeetingOccurrenceId==id).Select(x=>(long?)x.MeetingSeriesId).SingleOrDefaultAsync();
        if(!seriesId.HasValue)throw new MeetingAccessException(404);
        await MeetingSeriesLock.AcquireAsync(db,seriesId.Value);
        var meeting=await MeetingLifecycle.LockAsync(db,id); await access.RequireOccurrence(id,"manage");
        return meeting ?? throw new MeetingAccessException(404);
    }
    private IQueryable<InvitationPerson> People(long id,long invitationId) => db.Database.SqlQuery<InvitationPerson>($"""
        SELECT p."MeetingParticipantId" AS "ParticipantId",p."EmployeeId",e."EmployeeName",e."EmployeeCode",
          COALESCE(e."IsDeleted"='N' AND r."IsDeleted"='N' AND a."Enabled",false) AS "Eligible",
          p.xmin::text AS "ParticipantVersion",e.xmin::text AS "EmployeeVersion",COALESCE(a.xmin::text,'') AS "AccountVersion",
          d."Response",d."RespondedOn",n."CreatedOn" AS "PublishedOn",n."ReadOn"
        FROM "MeetingParticipant" p JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId"
        JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
        LEFT JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId"
        LEFT JOIN "MeetingInvitationRecipient" d ON d."MeetingParticipantId"=p."MeetingParticipantId" AND d."MeetingInvitationId"={invitationId}
        LEFT JOIN "MeetingNotification" n ON n."RecipientId"=d."Id" AND n."Kind"='Invitation'
        WHERE p."MeetingOccurrenceId"={id} AND p."IsDeleted"='N'
        """);
    public async Task<InvitationManagerPage> Page(long id)
    {
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);await access.RequireOccurrence(id,"manage");
        var m=await Meeting(id);var latest=await Latest(id);var snapshot=latest is null?null:Snapshot(latest);var current=snapshot is not null&&Matches(snapshot,m);
        var people=await People(id,latest?.Id??0).OrderBy(x=>x.EmployeeName).ToListAsync();
        var canPublish=Scheduled(m);var canRemind=canPublish&&current&&snapshot!.StartUtc>DateTime.UtcNow&&people.Any(x=>x.Eligible&&x.PublishedOn.HasValue&&x.Response!="Declined");
        var message=!canPublish?"Invitations are read-only. Publish only for an unstarted Scheduled meeting in an active series.":
            snapshot is not null&&!current?"Meeting details changed. Preview and publish a revised invitation before sending reminders or collecting responses.":
            "Preview the date, time zone and recipients, then publish to their app inboxes. No email is sent. Automatic reminders are optional.";
        var reminders=await automaticReminders.Recent(id);
        await tx.CommitAsync();return new(id,m.MeetingCode,m.MeetingSeries!.Title,m.MeetingStatus!.StatusName,canPublish,canRemind,message,latest?.Id,latest?.Revision,snapshot,current,people,reminders,m.TimeZone);
    }
    private async Task<InvitationSnapshot> Build(MeetingOccurrence m,InvitationPreviewRequest request)
    {
        if(!Scheduled(m))throw new RequestConflictException("Only an unstarted Scheduled meeting in an active series can receive invitations.");
        // The meeting stores its own zone; a zone typed at invitation time could disagree with the schedule.
        TimeZoneInfo zone;
        try {zone=TimeZoneInfo.FindSystemTimeZoneById(MeetingLifecycle.NormalizeTimeZone(m.TimeZone));}
        catch(RequestValidationException){throw new RequestValidationException("This meeting has an invalid time zone. Reschedule it or correct its schedule before inviting.");}
        var start=DateTime.SpecifyKind(m.ScheduledStartDateTime,DateTimeKind.Unspecified);var end=DateTime.SpecifyKind(m.ScheduledEndDateTime,DateTimeKind.Unspecified);
        if(start>=end||zone.IsInvalidTime(start)||zone.IsAmbiguousTime(start)||zone.IsInvalidTime(end)||zone.IsAmbiguousTime(end))
            throw new RequestValidationException("The meeting clock times are invalid or ambiguous in that time zone. Reschedule before inviting.");
        var utcStart=TimeZoneInfo.ConvertTimeToUtc(start,zone);var utcEnd=TimeZoneInfo.ConvertTimeToUtc(end,zone);
        if(utcStart<=DateTime.UtcNow)throw new RequestConflictException("The scheduled start has passed in this time zone. Reschedule before publishing.");
        var mode=await db.Set<MeetingModeMaster>().Where(x=>x.MeetingModeId==m.MeetingSeries!.MeetingModeId).Select(x=>x.MeetingModeName).SingleAsync();
        return new(m.MeetingOccurrenceId,m.MeetingCode,m.MeetingSeries!.Title,m.MeetingSeries.MeetingModeId,mode,start,end,m.TimeZone,utcStart,utcEnd,m.PhysicalLocation,m.MeetingLink,request.Instructions.Trim());
    }
    private async Task<InvitationPreview> Prepare(MeetingOccurrence m,InvitationPreviewRequest request)
    {
        if(request.ParticipantIds.Any(x=>x<=0)||request.ParticipantIds.Distinct().Count()!=request.ParticipantIds.Count)
            throw new RequestValidationException("Select distinct participants from this meeting.");
        var content=await Build(m,request);var latest=await Latest(m.MeetingOccurrenceId);
        var selected=await People(m.MeetingOccurrenceId,latest?.Id??0).Where(x=>request.ParticipantIds.Contains(x.ParticipantId)).OrderBy(x=>x.ParticipantId).ToListAsync();
        if(selected.Count!=request.ParticipantIds.Count||selected.Any(x=>!x.Eligible))throw new RequestValidationException("Every recipient must be an active participant with an enabled employee login.");
        var token=Hash(new {Content=content,LatestId=latest?.Id,People=selected.Select(x=>new{x.ParticipantId,x.ParticipantVersion,x.EmployeeVersion,x.AccountVersion})});
        return new(token,content,selected);
    }
    public async Task<InvitationPreview> Preview(long id,InvitationPreviewRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);await access.RequireOccurrence(id,"manage");
        var preview=await Prepare(await Meeting(id),request);await tx.CommitAsync();return preview;
    }
    private async Task<int> Status(string name)
    {
        var ids=await db.Database.SqlQuery<int>($"""SELECT "InvitationStatusId" AS "Value" FROM "InvitationStatusMaster" WHERE "StatusName"={name} AND "IsDeleted"='N'""").ToListAsync();
        if(ids.Count!=1)throw new RequestConflictException($"Exactly one active '{name}' invitation status must be configured.");return ids[0];
    }
    public async Task<PublishResult> Publish(long id,PublishInvitationRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync();var m=await Lock(id);var preview=await Prepare(m,request);
        if(preview.PreviewToken!=request.PreviewToken)throw new RequestConflictException("The preview changed. Review a fresh preview before publishing.");
        var latest=await Latest(id);var fingerprint=Hash(preview.Snapshot);var now=MeetingLifecycle.UtcNow();
        if(latest is null||latest.Fingerprint!=fingerprint){
            var revision=(latest?.Revision??0)+1;var json=JsonSerializer.Serialize(preview.Snapshot,Json);
            await db.Database.ExecuteSqlInterpolatedAsync($"""INSERT INTO "MeetingInvitation" ("MeetingOccurrenceId","Revision","Fingerprint","Snapshot","CreatedBy","CreatedOn") VALUES ({id},{revision},{fingerprint},CAST({json} AS jsonb),{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone))""");
            latest=(await Latest(id))!;
        }
        var pending=await Status("Pending");var published=0;
        foreach(var p in preview.Recipients){
            var rows=await db.Database.SqlQuery<long>($"""
                INSERT INTO "MeetingInvitationRecipient" ("MeetingInvitationId","MeetingParticipantId") VALUES ({latest.Id},{p.ParticipantId})
                ON CONFLICT ("MeetingInvitationId","MeetingParticipantId") DO NOTHING RETURNING "Id" AS "Value"
                """).ToListAsync();
            if(rows.Count==0)continue;
            await db.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "MeetingParticipant" SET "InvitationStatusId"={pending},"ModifiedBy"={access.EmployeeId},"ModifiedOn"=CAST({now.ToString("O")} AS timestamp without time zone) WHERE "MeetingParticipantId"={p.ParticipantId}""");
            await db.Database.ExecuteSqlInterpolatedAsync($"""INSERT INTO "MeetingNotification" ("RecipientId","Kind","MessageKey","CreatedBy","CreatedOn") VALUES ({rows[0]},'Invitation','Invitation',{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone))""");published++;
        }
        await tx.CommitAsync();return new(latest.Id,latest.Revision,published,preview.Recipients.Count-published);
    }
    public async Task<ReminderResult> Remind(long id,ReminderRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync();var m=await Lock(id);var latest=await Latest(id);
        if(latest is null||latest.Id!=request.InvitationId||!Scheduled(m)||!Matches(Snapshot(latest),m)||Snapshot(latest).StartUtc<=DateTime.UtcNow)
            throw new RequestConflictException("The invitation is no longer current or the meeting has started/passed. Refresh and publish revised details if needed.");
        var now=MeetingLifecycle.UtcNow();var key="Reminder:"+now.ToString("yyyy-MM-dd");
        var eligible=await People(id,latest.Id).Where(x=>x.Eligible&&x.PublishedOn!=null&&x.Response!="Declined").ToListAsync();var published=0;
        foreach(var p in eligible){
            published+=await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "MeetingNotification" ("RecipientId","Kind","MessageKey","CreatedBy","CreatedOn")
                SELECT "Id",'Reminder',{key},{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone) FROM "MeetingInvitationRecipient"
                WHERE "MeetingInvitationId"={latest.Id} AND "MeetingParticipantId"={p.ParticipantId}
                ON CONFLICT ("RecipientId","MessageKey") DO NOTHING
                """);
        }
        await tx.CommitAsync();return new(published,eligible.Count-published);
    }
    private IQueryable<InboxRow> InboxRows() => db.Database.SqlQuery<InboxRow>($"""
        SELECT n."Id",n."RecipientId",n."Kind",n."Note",n."CreatedOn",n."ReadOn",d."Response",d."RespondedOn",d.xmin::text AS "Version",
          i."Id" AS "InvitationId",i."Revision",i."Snapshot"::text AS "SnapshotJson",i."MeetingOccurrenceId",p."MeetingParticipantId"
        FROM "MeetingNotification" n JOIN "MeetingInvitationRecipient" d ON d."Id"=n."RecipientId"
        JOIN "MeetingInvitation" i ON i."Id"=d."MeetingInvitationId"
        JOIN "MeetingParticipant" p ON p."MeetingParticipantId"=d."MeetingParticipantId"
        JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
        WHERE p."EmployeeId"={access.EmployeeId} AND p."IsDeleted"='N' AND r."IsDeleted"='N'
        """);
    private async Task<InboxMessage> Message(InboxRow row)
    {
        var snapshot=JsonSerializer.Deserialize<InvitationSnapshot>(row.SnapshotJson,Json)!;var m=await Meeting(row.MeetingOccurrenceId);var latest=await Latest(row.MeetingOccurrenceId);
        var can=row.Kind is "Invitation" or "Reminder" && latest?.Id==row.InvitationId&&Scheduled(m)&&Matches(snapshot,m)&&snapshot.StartUtc>DateTime.UtcNow;
        var message=can?"Respond for this invitation. Your response does not remove your meeting assignment.":
            m.MeetingStatus!.StatusName=="Cancelled"?"This meeting was cancelled. No response is needed.":
            !Scheduled(m)||snapshot.StartUtc<=DateTime.UtcNow?"Responses are closed for this meeting.":
            "This message is a change notice or its invitation has been replaced. Open the latest current invitation, or wait for the organizer to publish one.";
        return new(row.Id,row.MeetingOccurrenceId,row.InvitationId,row.Revision,row.Kind,row.Note,row.CreatedOn,row.ReadOn,row.Response,row.RespondedOn,row.Version,snapshot,m.MeetingStatus!.StatusName,can,message);
    }
    public async Task<InboxPage> Inbox(long? beforeId)
    {
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
        var rows=await InboxRows().Where(x=>!beforeId.HasValue||x.Id<beforeId).OrderByDescending(x=>x.Id).Take(21).ToListAsync();var items=new List<InboxMessage>();
        foreach(var row in rows.Take(20))items.Add(await Message(row));
        await tx.CommitAsync();return new(items,rows.Count>20?rows[19].Id:null);
    }
    public async Task<InboxMessage?> GetMessage(long id)
    {
        await using var tx=await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);var row=await InboxRows().SingleOrDefaultAsync(x=>x.Id==id);
        var result=row is null?null:await Message(row);await tx.CommitAsync();return result;
    }
    public async Task<bool> MarkRead(long id)
    {
        // Read receipts are idempotent and independent of RSVP; update only the signed-in recipient's visible message.
        var now=MeetingLifecycle.UtcNow();
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "MeetingNotification" n SET "ReadOn"=COALESCE(n."ReadOn",CAST({now.ToString("O")} AS timestamp without time zone))
            FROM "MeetingInvitationRecipient" d JOIN "MeetingParticipant" p ON p."MeetingParticipantId"=d."MeetingParticipantId"
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId"
            WHERE n."Id"={id} AND n."RecipientId"=d."Id" AND p."EmployeeId"={access.EmployeeId} AND p."IsDeleted"='N' AND r."IsDeleted"='N'
            """)>0;
    }
    public async Task<InboxMessage?> Respond(long id,InvitationResponseRequest request)
    {
        await using var tx=await db.Database.BeginTransactionAsync();var original=await InboxRows().SingleOrDefaultAsync(x=>x.Id==id);if(original is null)return null;
        // Participant mutations and lifecycle changes use this same occurrence lock.
        var seriesId=await db.MeetingOccurrences.Where(x=>x.MeetingOccurrenceId==original.MeetingOccurrenceId).Select(x=>x.MeetingSeriesId).SingleAsync();
        await MeetingSeriesLock.AcquireAsync(db,seriesId);
        await MeetingLifecycle.LockAsync(db,original.MeetingOccurrenceId);
        var row=await InboxRows().SingleOrDefaultAsync(x=>x.Id==id);if(row is null)return null;
        var message=await Message(row);
        if(!message.CanRespond)throw new RequestConflictException(message.ResponseMessage);
        if(row.Version!=request.Version)throw new RequestConflictException("Your response changed in another window. Refresh this invitation.");
        var status=await Status(request.Response);var now=MeetingLifecycle.UtcNow();var before=JsonSerializer.Serialize(new{row.Response,row.RespondedOn},Json);
        await db.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "MeetingInvitationRecipient" SET "Response"={request.Response},"RespondedOn"=CAST({now.ToString("O")} AS timestamp without time zone) WHERE "Id"={row.RecipientId}""");
        await db.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "MeetingParticipant" SET "InvitationStatusId"={status},"ModifiedBy"={access.EmployeeId},"ModifiedOn"=CAST({now.ToString("O")} AS timestamp without time zone) WHERE "MeetingParticipantId"={row.MeetingParticipantId}""");
        var after=JsonSerializer.Serialize(new{Response=request.Response,RespondedOn=now},Json);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "MeetingAuditLog" ("MeetingOccurrenceId","EntityName","EntityId","ActionType","OldValue","NewValue","ChangedBy","ChangedOn")
            VALUES ({row.MeetingOccurrenceId},'MeetingInvitationRecipient',{row.RecipientId},'InvitationResponded',CAST({before} AS jsonb),CAST({after} AS jsonb),{access.EmployeeId},CAST({now.ToString("O")} AS timestamp without time zone))
            """);
        await tx.CommitAsync();return await GetMessage(id);
    }
}
public sealed class InvitationRow {
    public long Id{get;set;}public int Revision{get;set;}public string Fingerprint{get;set;}="";public string SnapshotJson{get;set;}="";
}
public sealed class InboxRow {
    public long Id{get;set;}public long RecipientId{get;set;}public string Kind{get;set;}="";public string? Note{get;set;}
    public DateTime CreatedOn{get;set;}public DateTime? ReadOn{get;set;}public string Response{get;set;}="";public DateTime? RespondedOn{get;set;}
    public string Version{get;set;}="";public long InvitationId{get;set;}public int Revision{get;set;}public string SnapshotJson{get;set;}="";
    public long MeetingOccurrenceId{get;set;}public long MeetingParticipantId{get;set;}
}
