using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Responses;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class MeetingEmailService(ApplicationDbContext db, MeetingAccess access, IConfiguration configuration, IWebHostEnvironment environment, IDataProtectionProvider protection)
{
    private IConfigurationSection Settings => configuration.GetSection("Email");
    public string Mode => Settings["Mode"] ?? (environment.IsDevelopment() ? "Pickup" : "Disabled");
    private string PickupRoot => Path.GetFullPath(Settings["PickupDirectory"] ?? Path.Combine(environment.ContentRootPath, ".local", "mail"));
    internal string AppUrl
    {
        get
        {
            var raw = Settings["AppUrl"] ?? "http://localhost:4200/CorporateSafetyMeeting.Web/";
            if (!Uri.TryCreate(raw, UriKind.Absolute, out var url) || url.Scheme != "https" && !(url.Scheme == "http" && url.IsLoopback) || !string.IsNullOrEmpty(url.UserInfo) || !string.IsNullOrEmpty(url.Query) || !string.IsNullOrEmpty(url.Fragment))
                throw new InvalidOperationException("Configure Email AppUrl with an HTTPS application URL.");
            return raw.TrimEnd('/') + "/";
        }
    }
    public async Task<object> Page(long id)
    {
        await access.RequireOccurrence(id, "manage");
        if (!await db.MeetingOccurrences.AnyAsync(m => m.MeetingOccurrenceId == id)) throw new MeetingAccessException(404);
        var items = await db.Database.SqlQuery<EmailStatus>($"""
            SELECT e."Id",e."MeetingOccurrenceId",e."State",e."Attempts",e."CreatedOn",e."ProcessedOn",e."Recipient",e."Subject",e."Result",
              COALESCE(n."Kind",CASE w."Kind" WHEN 'ActionAssigned' THEN 'Action assigned' WHEN 'ActionOverdue' THEN 'Action overdue' WHEN 'MinutesApproved' THEN 'Minutes approved' END,'Guest invitation') AS "Kind"
            FROM "MeetingEmailDelivery" e LEFT JOIN "MeetingNotification" n ON n."Id"=e."NotificationId" LEFT JOIN "WorkNotice" w ON w."Id"=e."WorkNoticeId"
            WHERE e."MeetingOccurrenceId"={id} ORDER BY e."Id" DESC LIMIT 100
            """).ToListAsync();
        return new { Mode, Items = items, Limit = 100, Message = Mode == "Pickup" ? "Local capture: messages are saved on this computer. No external email is sent." :
            Mode == "Smtp" ? "SMTP mode: Sent means the provider accepted the message, not that it reached the recipient's inbox." : "Email delivery is disabled. In-app notifications continue to work." };
    }
    public async Task<object> Preview(long id, long deliveryId)
    {
        await access.RequireOccurrence(id, "manage");
        return await db.Database.SqlQuery<EmailPreview>($"""SELECT "Recipient","Subject","TextBody","State" FROM "MeetingEmailDelivery" WHERE "Id"={deliveryId} AND "MeetingOccurrenceId"={id}""")
            .SingleOrDefaultAsync() ?? throw new MeetingAccessException(404);
    }
    public async Task Retry(long id, long deliveryId)
    {
        await access.RequireOccurrence(id, "manage");
        var count = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "MeetingEmailDelivery" SET "State"='Pending',"Attempts"=0,"NextAttemptOn"=timezone('UTC',now()),"Result"='Retry requested.',"RetriedBy"={access.EmployeeId}
            WHERE "Id"={deliveryId} AND "MeetingOccurrenceId"={id} AND "State"='Failed'
            """);
        if (count == 0) throw new RequestConflictException("Only failed deliveries can be retried. Refresh the delivery list.");
    }
    public async Task<bool> DispatchNext(CancellationToken cancellation)
    {
        if (Mode == "Disabled") return false;
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var row = (await db.Database.SqlQuery<EmailJob>($"""
            SELECT "Id","MeetingOccurrenceId","NotificationId","Attempts","GuestInvitationId","GuestVersion","ProtectedToken","WorkNoticeId" FROM "MeetingEmailDelivery"
            WHERE "State"='Pending' AND "NextAttemptOn" <= timezone('UTC',now()) ORDER BY "Id" LIMIT 1 FOR UPDATE SKIP LOCKED
            """).ToListAsync(cancellation)).SingleOrDefault();
        if (row is null) return false;
        EmailPayload? payload;
        try { payload = row.GuestInvitationId.HasValue ? await GuestPayload(row) : row.WorkNoticeId.HasValue ? await WorkNoticePayload(row) : await NotificationPayload(row); }
        catch (Exception e) when (e is InvalidOperationException or FormatException or JsonException or CryptographicException)
        {
            await SetResult(row.Id, row.Attempts >= 2 ? "Failed" : "Pending", "Message could not be prepared. Check the email configuration and invitation details.", row.Attempts + 1, cancellation);
            await transaction.CommitAsync(cancellation); return true;
        }
        if (payload is null)
        {
            await SetResult(row.Id, "Skipped", "Recipient access changed, address is unavailable, or this notice is no longer current.", row.Attempts, cancellation);
            await transaction.CommitAsync(cancellation); return true;
        }
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "MeetingEmailDelivery" SET "Recipient"={payload.To},"Subject"={payload.Subject},"TextBody"={payload.Body} WHERE "Id"={row.Id}
            """, cancellation);
        try
        {
            await Send(row.Id, payload, cancellation);
            await SetResult(row.Id, Mode == "Pickup" ? "Captured" : "Sent", Mode == "Pickup" ? "Captured locally; no email was sent." : "Accepted by SMTP server.", row.Attempts + 1, cancellation);
        }
        catch (Exception e) when (e is SmtpException or IOException or InvalidOperationException or FormatException or OperationCanceledException && !cancellation.IsCancellationRequested)
        {
            await SetResult(row.Id, row.Attempts >= 2 ? "Failed" : "Pending", "Delivery failed. Check the mail configuration and provider availability.", row.Attempts + 1, cancellation);
        }
        await transaction.CommitAsync(cancellation); return true;
    }
    private Task<int> SetResult(long id, string state, string result, int attempts, CancellationToken ct) => db.Database.ExecuteSqlInterpolatedAsync($"""
        UPDATE "MeetingEmailDelivery" SET "State"={state},"Result"={result},"Attempts"={attempts},"ProcessedOn"=timezone('UTC',now()),
          "NextAttemptOn"=timezone('UTC',now()) + interval '1 minute' * {Math.Min(10, Math.Pow(2, attempts))} WHERE "Id"={id}
        """, ct);
    private async Task<EmailPayload?> NotificationPayload(EmailJob job)
    {
        if (job.NotificationId is null) return null;
        var n = await db.Database.SqlQuery<EmailNotification>($"""
            SELECT n."Kind",n."Note",i."Snapshot"::text AS "SnapshotJson",i."Id" AS "InvitationId",e."Email",e."EmployeeName",d."Response",
              COALESCE(p."IsDeleted"='N' AND e."IsDeleted"='N' AND r."IsDeleted"='N' AND a."Enabled",false) AS "Eligible",
              NOT EXISTS(SELECT 1 FROM "MeetingInvitation" newer WHERE newer."MeetingOccurrenceId"=i."MeetingOccurrenceId" AND newer."Revision">i."Revision") AS "Latest"
            FROM "MeetingNotification" n JOIN "MeetingInvitationRecipient" d ON d."Id"=n."RecipientId"
            JOIN "MeetingInvitation" i ON i."Id"=d."MeetingInvitationId" JOIN "MeetingParticipant" p ON p."MeetingParticipantId"=d."MeetingParticipantId"
            JOIN "ParticipantRoleMaster" r ON r."ParticipantRoleId"=p."ParticipantRoleId" JOIN "Employees" e ON e."EmployeeId"=p."EmployeeId"
            LEFT JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId" WHERE n."Id"={job.NotificationId}
            """).SingleOrDefaultAsync();
        if (n is null || !n.Eligible || !ValidAddress(n.Email)) return null;
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(m => m.MeetingSeries).Include(m => m.MeetingStatus)
            .SingleAsync(m => m.MeetingOccurrenceId == job.MeetingOccurrenceId);
        var snapshot = JsonSerializer.Deserialize<InvitationSnapshot>(n.SnapshotJson, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        if (n.Kind is "Invitation" or "Reminder" && (!n.Latest || !MeetingInvitationService.Scheduled(meeting) ||
            !MeetingInvitationService.Matches(snapshot, meeting) || snapshot.StartUtc <= DateTime.UtcNow || n.Kind == "Reminder" && n.Response == "Declined")) return null;
        if (n.Kind == "Changed" && meeting.MeetingStatus!.StatusName == "Cancelled") return null;
        var title = meeting.MeetingSeries!.Title.Replace('\r', ' ').Replace('\n', ' ');
        var subject = $"SafetyMeet - {n.Kind}: {title}";
        var body = $"Hello {n.EmployeeName},\n\n{n.Kind} for {title} ({meeting.MeetingCode}).\n";
        if (n.Kind is "Invitation" or "Reminder")
            body += $"When: {snapshot.LocalStart:yyyy-MM-dd HH:mm} to {snapshot.LocalEnd:yyyy-MM-dd HH:mm} ({snapshot.TimeZone}).\nLocation: {snapshot.Location ?? "Online meeting"}\n{snapshot.Instructions}\n";
        else if (n.Kind == "Changed")
            body += $"The meeting details changed. Current schedule: {meeting.ScheduledStartDateTime:yyyy-MM-dd HH:mm} to {meeting.ScheduledEndDateTime:yyyy-MM-dd HH:mm} ({meeting.TimeZone}). Open the meeting and latest invitation for the full details.\n";
        else body += $"This meeting is cancelled. {n.Note}\n";
        body += $"\nOpen meeting: {AppUrl}meeting-details/{job.MeetingOccurrenceId}\nYour invitations and RSVP: {AppUrl}inbox\n\nSign in with your own account. Do not reply to this automated message.\n";
        return new(n.Email!, subject, body);
    }
    // Action assigned, action overdue, minutes approved. Skipped when the person no longer has an enabled account,
    // or when an action notice is out of date (the action was closed, removed or given to someone else).
    private async Task<EmailPayload?> WorkNoticePayload(EmailJob job)
    {
        var n = (await db.Database.SqlQuery<EmailWorkNotice>($"""
            SELECT w."Kind", w."Note", w."EmployeeId", e."Email", e."EmployeeName",
              COALESCE(e."IsDeleted"='N' AND acc."Enabled", false) AS "Eligible",
              a."TargetDate", a."ClosedOn", a."IsDeleted"::text AS "ActionDeleted", a."AssignedToEmployeeId"
            FROM "WorkNotice" w JOIN "Employees" e ON e."EmployeeId"=w."EmployeeId"
            LEFT JOIN "AppAccount" acc ON acc."EmployeeId"=e."EmployeeId"
            LEFT JOIN "MeetingActionItem" a ON a."MeetingActionItemId"=w."MeetingActionItemId"
            WHERE w."Id"={job.WorkNoticeId}
            """).ToListAsync()).SingleOrDefault();
        if (n is null || !n.Eligible || !ValidAddress(n.Email)) return null;
        if (n.Kind != "MinutesApproved" && (n.ActionDeleted != "N" || n.ClosedOn.HasValue || n.AssignedToEmployeeId != n.EmployeeId)) return null;
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(m => m.MeetingSeries).SingleAsync(m => m.MeetingOccurrenceId == job.MeetingOccurrenceId);
        var title = meeting.MeetingSeries!.Title.Replace('\r', ' ').Replace('\n', ' ');
        var held = $"{title} ({meeting.MeetingCode}, {meeting.ScheduledStartDateTime:yyyy-MM-dd})";
        var due = n.TargetDate is { } date ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "no due date";
        var (subject, text) = n.Kind switch
        {
            "ActionAssigned" => ($"SafetyMeet - Action assigned: {title}", $"You have a new action item from {held}:\n\n{n.Note}\n\nDue: {due}.\n"),
            "ActionOverdue" => ($"SafetyMeet - Action overdue: {title}", $"Your action item from {held} was due on {due} and is not complete:\n\n{n.Note}\n"),
            _ => ($"SafetyMeet - Minutes approved: {title}", $"The minutes of {held} are approved.\nRead them: {AppUrl}meeting-minutes/{job.MeetingOccurrenceId}\n")
        };
        var body = $"Hello {n.EmployeeName},\n\n{text}\nYour action items: {AppUrl}my-actions\n\nSign in with your own account. Do not reply to this automated message.\n";
        return new(n.Email!, subject, body);
    }
    private async Task<EmailPayload?> GuestPayload(EmailJob job)
    {
        var guest = await db.GuestInvitations.AsNoTracking().SingleOrDefaultAsync(g=>g.Id==job.GuestInvitationId);
        if(guest is null || guest.Version!=job.GuestVersion || guest.RevokedOn.HasValue || guest.TokenUsedOn.HasValue ||
           guest.ExpiresAt<=DateTime.UtcNow || !ValidAddress(guest.Email)) return null;
        var meeting = await db.MeetingOccurrences.AsNoTracking().Include(m=>m.MeetingSeries).Include(m=>m.MeetingStatus).SingleAsync(m=>m.MeetingOccurrenceId==guest.MeetingOccurrenceId);
        if(meeting.MeetingSeries!.IsActive!='Y' || meeting.MeetingStatus!.IsDeleted!='N' || meeting.MeetingStatus.StatusName is not ("Scheduled" or "Active"))return null;
        var token = protection.CreateProtector(MeetingGuestService.Protector).Unprotect(job.ProtectedToken ?? throw new InvalidOperationException("Guest link unavailable."));
        var title=meeting.MeetingSeries!.Title.Replace('\r',' ').Replace('\n',' ');
        return new(guest.Email, $"SafetyMeet guest invitation: {title}",
            $"Hello {guest.Name},\n\nYou are invited to {title} ({meeting.MeetingCode}).\nScheduled: {meeting.ScheduledStartDateTime:yyyy-MM-dd HH:mm} to {meeting.ScheduledEndDateTime:yyyy-MM-dd HH:mm} ({meeting.TimeZone}).\n\nYour single-use guest link:\n{AppUrl}guest#{token}\n\nUse before {guest.ExpiresAt:yyyy-MM-dd HH:mm} UTC. Keep this link private: anyone holding it can enter as the invited guest. Your guest session lasts up to eight hours and only opens this meeting room.\nNo employee account is needed.\n");
    }
    private static bool ValidAddress(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 320 || value.Contains('\r') || value.Contains('\n')) return false;
        return MailAddress.TryCreate(value, out var address) && address.Address == value;
    }
    private async Task Send(long id, EmailPayload payload, CancellationToken cancellation)
    {
        using var message = new MailMessage { From = new MailAddress(Settings["FromAddress"] ?? "safetymeet@example.invalid", "SafetyMeet"),
            Subject = payload.Subject, Body = payload.Body, IsBodyHtml = false, SubjectEncoding = Encoding.UTF8, BodyEncoding = Encoding.UTF8 };
        message.To.Add(new MailAddress(payload.To));
        message.Headers.Add("Message-ID", $"<safetymeet-{id}@{message.From.Host}>");
        using var smtp = new SmtpClient();
        if (Mode == "Pickup")
        {
            var directory = Path.Combine(PickupRoot, id.ToString(CultureInfo.InvariantCulture)); Directory.CreateDirectory(directory);
            // A committed capture is never replayed. After a crash, reuse the existing local capture.
            if (Directory.EnumerateFiles(directory, "*.eml").Any()) return;
            smtp.DeliveryMethod = SmtpDeliveryMethod.SpecifiedPickupDirectory; smtp.PickupDirectoryLocation = directory; smtp.EnableSsl = false;
        }
        else if (Mode == "Smtp")
        {
            smtp.Host = Settings["Host"] ?? throw new InvalidOperationException("Configure SMTP host.");
            smtp.Port = Settings.GetValue("Port", 587); smtp.EnableSsl = Settings.GetValue("EnableSsl", true);
            if (!smtp.EnableSsl && smtp.Host is not ("localhost" or "127.0.0.1" or "::1")) throw new InvalidOperationException("Remote SMTP requires STARTTLS.");
            if (string.IsNullOrWhiteSpace(Settings["FromAddress"])) throw new InvalidOperationException("Configure a verified From address.");
            if (!string.IsNullOrEmpty(Settings["Username"])) smtp.Credentials = new NetworkCredential(Settings["Username"], Settings["Password"]);
        }
        else throw new InvalidOperationException("Choose Disabled, Pickup or Smtp for Email Mode.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation); timeout.CancelAfter(TimeSpan.FromSeconds(15));
        await smtp.SendMailAsync(message, timeout.Token);
    }
}
public sealed record EmailPayload(string To, string Subject, string Body);
public sealed class EmailJob { public long Id { get; set; } public long MeetingOccurrenceId { get; set; } public long? NotificationId { get; set; } public int Attempts { get; set; }
    public long? GuestInvitationId { get; set; } public int? GuestVersion { get; set; } public string? ProtectedToken { get; set; } public long? WorkNoticeId { get; set; } }
public sealed class EmailWorkNotice
{
    public string Kind { get; set; } = ""; public string? Note { get; set; } public int EmployeeId { get; set; } public string? Email { get; set; }
    public string EmployeeName { get; set; } = ""; public bool Eligible { get; set; } public DateOnly? TargetDate { get; set; } public DateTime? ClosedOn { get; set; }
    public string? ActionDeleted { get; set; } public int? AssignedToEmployeeId { get; set; }
}
public sealed class EmailNotification
{
    public string Kind { get; set; } = ""; public string? Note { get; set; } public string SnapshotJson { get; set; } = "";
    public long InvitationId { get; set; } public string? Email { get; set; } public string EmployeeName { get; set; } = "";
    public string Response { get; set; } = ""; public bool Eligible { get; set; } public bool Latest { get; set; }
}
public sealed class EmailStatus
{
    public long Id { get; set; } public long MeetingOccurrenceId { get; set; } public string State { get; set; } = "";
    public int Attempts { get; set; } public DateTime CreatedOn { get; set; } public DateTime? ProcessedOn { get; set; }
    public string? Recipient { get; set; } public string? Subject { get; set; } public string? Result { get; set; } public string Kind { get; set; } = "";
}
public sealed class EmailPreview { public string? Recipient { get; set; } public string? Subject { get; set; } public string? TextBody { get; set; } public string State { get; set; } = ""; }
