using System.ComponentModel.DataAnnotations;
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

public sealed class FacilityIntegrationService(ApplicationDbContext db, MeetingAccess actor, FacilityService authorization)
{
    internal static Task<long> Version(DbContext context) => context.Database.SqlQuery<long>($"""SELECT "Version" AS "Value" FROM "FacilityState" WHERE "Id"=1""").SingleAsync();
    internal static Task<List<Facility>> Tree(DbContext context) => context.Database.SqlQueryRaw<Facility>("SELECT * FROM \"Facility\"").ToListAsync();
    public async Task<FacilityChoices> Options()
    {
        await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
        var result=await Options(db);await tx.CommitAsync();return result;
    }
    internal static async Task<FacilityChoices> Options(DbContext context)
    {
        var all=await Tree(context);
        var types=await context.Database.SqlQueryRaw<FacilityType>("SELECT * FROM \"FacilityType\"").ToDictionaryAsync(t=>t.Id,t=>t.Name);
        return new(await Version(context),all.Select(f=>new FacilityChoice(f.Id,f.Name,FacilityService.Path(all,f.Id),
            FacilityService.ActivePath(all,f.Id),FacilityService.Ancestors(all,f.Id).Select(a=>a.Id).ToArray(),types.GetValueOrDefault(f.TypeId,""))).OrderBy(f=>f.Path).ToList());
    }
    internal static async Task RequireVersion(DbContext context,long? expected)
    {
        if(!expected.HasValue||expected!=await Version(context))throw new RequestConflictException("Facility settings changed. Refresh and review your selection before saving.");
    }
    internal static async Task<FacilitySnapshot> Snapshot(DbContext context,long? id)
    {
        if(!id.HasValue)return new(null,null,[]);
        var all=await Tree(context);
        if(!FacilityService.ActivePath(all,id.Value))throw new RequestValidationException("Choose a facility in an active branch.");
        return new(id,FacilityService.Path(all,id.Value),FacilityService.Ancestors(all,id.Value).Select(f=>f.Id).ToArray());
    }
    internal Task Audit(DbContext context,string action,string entity,long id,object details)
    {
        var json=JsonSerializer.Serialize(details);
        return context.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "FacilityAudit" ("ActorId","Action","Entity","EntityId","Details","CreatedOn")
            VALUES ({actor.EmployeeId},{action},{entity},{id},CAST({json} AS jsonb),{DateTime.UtcNow})
            """);
    }
    internal async Task SavePrimary(DbContext context,int employeeId,SaveEmployeeRequest request)
    {
        if(!request.PrimaryFacilityIdSpecified)return;
        var old=await context.Database.SqlQuery<long>($"""
            SELECT "FacilityId" AS "Value" FROM "EmployeeFacilityAssignment" WHERE "EmployeeId"={employeeId} AND "Active" AND "IsPrimary"
            """).Select(id=>(long?)id).SingleOrDefaultAsync();
        if(old==request.PrimaryFacilityId)return;
        await RequireVersion(context,request.FacilityVersion);
        await Snapshot(context,request.PrimaryFacilityId);
        if(old.HasValue)
        {
            if(request.KeepPreviousFacility)
                await context.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "EmployeeFacilityAssignment" SET "IsPrimary"=false,"Version"="Version"+1 WHERE "EmployeeId"={employeeId} AND "Active" AND "IsPrimary" """);
            else
                await context.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "EmployeeFacilityAssignment" SET "Active"=false,"IsPrimary"=false,"EndedOn"={DateTime.UtcNow},"Version"="Version"+1 WHERE "EmployeeId"={employeeId} AND "Active" AND "IsPrimary" """);
        }
        if(request.PrimaryFacilityId.HasValue)
        {
            var changed=await context.Database.ExecuteSqlInterpolatedAsync($"""UPDATE "EmployeeFacilityAssignment" SET "IsPrimary"=true,"Version"="Version"+1 WHERE "EmployeeId"={employeeId} AND "FacilityId"={request.PrimaryFacilityId} AND "Active" """);
            if(changed==0)await context.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "EmployeeFacilityAssignment" ("EmployeeId","FacilityId","IsPrimary","Active","StartedOn","Version")
                VALUES ({employeeId},{request.PrimaryFacilityId},true,true,{DateTime.UtcNow},1)
                """);
        }
        await context.Database.ExecuteSqlRawAsync("""UPDATE "FacilityState" SET "Version"="Version"+1 WHERE "Id"=1""");
        await Audit(context,"EmployeePrimaryFacilityChanged","Employee",employeeId,new{Previous=old,Current=request.PrimaryFacilityId,request.KeepPreviousFacility});
    }
    internal static async Task EnrichEmployees(DbContext context,IEnumerable<EmployeeResponse> employees)
    {
        var choices=await Options(context);
        foreach(var e in employees)e.PrimaryFacilityPath=choices.Facilities.FirstOrDefault(f=>f.Id==e.PrimaryFacilityId)?.Path;
    }
    internal static async Task EnrichSeries(DbContext context,List<MeetingSeriesResponse> rows)
    {
        var choices=await Options(context);var ids=rows.Select(r=>r.MeetingSeriesId).ToArray();
        var versions=await context.Database.SqlQuery<SeriesVersion>($"""SELECT "MeetingSeriesId",xmin::text AS "Version" FROM "MeetingSeries" WHERE "MeetingSeriesId"=ANY({ids})""").ToDictionaryAsync(r=>r.MeetingSeriesId,r=>r.Version);
        foreach(var row in rows)
        {
            var choice=choices.Facilities.FirstOrDefault(f=>f.Id==row.FacilityId);
            row.FacilityPath=choice?.Path;row.FacilityActive=choice?.Active??false;row.FacilityVersion=choices.StructureVersion;row.Version=versions[row.MeetingSeriesId];
        }
    }
    internal async Task SetSeriesFacility(MeetingSeries row,CreateMeetingSeriesRequest request,bool creating)
    {
        if(!creating&&request.Version is not null)
        {
            var actual=await db.Database.SqlQuery<string>($"""SELECT xmin::text AS "Value" FROM "MeetingSeries" WHERE "MeetingSeriesId"={row.MeetingSeriesId}""").SingleAsync();
            if(actual!=request.Version)throw new RequestConflictException("This meeting series changed. Refresh before saving.");
        }
        if(!request.FacilityIdSpecified||row.FacilityId==request.FacilityId)return;
        if(!creating&&request.Version is null)throw new RequestConflictException("Refresh this series before changing its facility.");
        await RequireVersion(db,request.FacilityVersion);await Snapshot(db,request.FacilityId);
        var old=row.FacilityId;row.FacilityId=request.FacilityId;
        if(!creating)await Audit(db,"SeriesFacilityChanged","MeetingSeries",row.MeetingSeriesId,new{Previous=old,Current=row.FacilityId,ExistingOccurrencesUnchanged=true});
    }
    public async Task<object> MappingPreview()
    {
        await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
        var choices=await Options(db);var series=await MappingSeries();var occurrences=await MappingOccurrences(series.Select(s=>s.MeetingSeriesId).ToArray());
        var rows=series.Where(s=>s.FacilityId==null||occurrences.Any(m=>m.MeetingSeriesId==s.MeetingSeriesId)).Select(s=>new {
            s.MeetingSeriesId,s.Title,s.Department,s.FacilityId,s.Active,s.Version,
            UnmappedMeetings=occurrences.Count(m=>m.MeetingSeriesId==s.MeetingSeriesId),
            Matches=choices.Facilities.Where(f=>f.Active&&!string.IsNullOrWhiteSpace(s.Department)&&string.Equals(f.Name.Trim(),s.Department.Trim(),StringComparison.OrdinalIgnoreCase)).ToList(),
            Token=Token(s,occurrences.Where(m=>m.MeetingSeriesId==s.MeetingSeriesId))
        }).ToList();
        await tx.CommitAsync();return new{choices.StructureVersion,Rows=rows};
    }
    private Task<List<MappingSeriesRow>> MappingSeries()=>db.Database.SqlQueryRaw<MappingSeriesRow>("""
        SELECT "MeetingSeriesId","Title","Department","FacilityId","IsActive"='Y' AS "Active",xmin::text AS "Version" FROM "MeetingSeries" ORDER BY "MeetingSeriesId"
        """).ToListAsync();
    private Task<List<MappingOccurrenceRow>> MappingOccurrences(long[] ids)=>db.Database.SqlQuery<MappingOccurrenceRow>($"""
        SELECT "MeetingOccurrenceId","MeetingSeriesId",xmin::text AS "Version" FROM "MeetingOccurrence"
        WHERE "MeetingSeriesId"=ANY({ids}) AND "FacilityId" IS NULL ORDER BY "MeetingOccurrenceId"
        """).ToListAsync();
    private static string Token(MappingSeriesRow s,IEnumerable<MappingOccurrenceRow> meetings)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
        s.MeetingSeriesId+":"+s.Version+":"+string.Join(",",meetings.OrderBy(m=>m.MeetingOccurrenceId).Select(m=>m.MeetingOccurrenceId+":"+m.Version)))));
    public async Task<object> ApplyMapping(MeetingFacilityMappingRequest request)
    {
        if(request.Rows.Length==0||request.Rows.Length>500||request.Rows.Select(r=>r.MeetingSeriesId).Distinct().Count()!=request.Rows.Length)
            throw new RequestValidationException("Select between 1 and 500 distinct series.");
        await using var tx=await db.Database.BeginTransactionAsync();await WriteLocks.Employees(db);await WriteLocks.Facilities(db,exclusive:true);await RequireVersion(db,request.StructureVersion);
        await authorization.EnsureAdministrator();
        var ids=request.Rows.Select(r=>r.MeetingSeriesId).Order().ToArray();
        var series=await db.MeetingSeries.FromSqlInterpolated($"""SELECT * FROM "MeetingSeries" WHERE "MeetingSeriesId"=ANY({ids}) ORDER BY "MeetingSeriesId" FOR UPDATE""").ToListAsync();
        var meetings=await db.MeetingOccurrences.FromSqlInterpolated($"""SELECT * FROM "MeetingOccurrence" WHERE "MeetingSeriesId"=ANY({ids}) AND "FacilityId" IS NULL ORDER BY "MeetingOccurrenceId" FOR UPDATE""").ToListAsync();
        var sources=await MappingSeries();var occurrences=await MappingOccurrences(ids);var count=0;
        foreach(var r in request.Rows)
        {
            var row=series.SingleOrDefault(s=>s.MeetingSeriesId==r.MeetingSeriesId)??throw new RequestConflictException("A selected series is unavailable.");
            var source=sources.Single(s=>s.MeetingSeriesId==row.MeetingSeriesId);
            if(r.Token!=Token(source,occurrences.Where(m=>m.MeetingSeriesId==row.MeetingSeriesId)))throw new RequestConflictException("Meeting data changed. Preview the mapping again.");
            if(row.FacilityId.HasValue&&row.FacilityId!=r.FacilityId)throw new RequestConflictException("This series already has a different facility. Edit the series to change future meetings.");
            var snapshot=await Snapshot(db,r.FacilityId);
            row.FacilityId=r.FacilityId;row.ModifiedBy=actor.EmployeeId;row.ModifiedOn=DateTime.UtcNow;
            var linked=0;
            if(r.IncludeExistingMeetings)foreach(var m in meetings.Where(m=>m.MeetingSeriesId==row.MeetingSeriesId)){Apply(m,snapshot);linked++;}
            await Audit(db,"ReviewedMeetingFacilityMapping","MeetingSeries",row.MeetingSeriesId,new{r.FacilityId,r.IncludeExistingMeetings,LinkedMeetings=linked});count+=linked;
        }
        await db.SaveChangesAsync();await tx.CommitAsync();return new{Series=request.Rows.Length,Meetings=count};
    }
    internal static void Apply(MeetingOccurrence meeting,FacilitySnapshot snapshot)
    {meeting.FacilityId=snapshot.Id;meeting.FacilityPath=snapshot.Path;meeting.FacilityAncestorIds=snapshot.AncestorIds.ToArray();}
}
public sealed record FacilityChoice(long Id,string Name,string Path,bool Active,long[] AncestorIds,string TypeName);
public sealed record FacilityChoices(long StructureVersion,List<FacilityChoice> Facilities);
public sealed record FacilitySnapshot(long? Id,string? Path,long[] AncestorIds);
public sealed class SeriesVersion { public long MeetingSeriesId {get;set;} public string Version {get;set;}=""; }
public sealed class MappingSeriesRow {public long MeetingSeriesId {get;set;}public string Title {get;set;}="";public string? Department {get;set;}public long? FacilityId {get;set;}public bool Active {get;set;}public string Version {get;set;}="";}
public sealed class MappingOccurrenceRow {public long MeetingOccurrenceId {get;set;}public long MeetingSeriesId {get;set;}public string Version {get;set;}="";}
public sealed class MeetingFacilityMappingRequest {
    [Range(1,long.MaxValue)]public long StructureVersion {get;set;}
    [Required,MinLength(1),MaxLength(500)]public MeetingFacilityMappingRow[] Rows {get;set;}=[];
}
public sealed class MeetingFacilityMappingRow {
    [Range(1,long.MaxValue)]public long MeetingSeriesId {get;set;}
    [Range(1,long.MaxValue)]public long FacilityId {get;set;}
    [Required,StringLength(64,MinimumLength=64)]public string Token {get;set;}="";
    public bool IncludeExistingMeetings {get;set;}
}
