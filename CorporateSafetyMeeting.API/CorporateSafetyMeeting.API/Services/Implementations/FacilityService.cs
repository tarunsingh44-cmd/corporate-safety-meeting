using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Security.Cryptography;
using System.Text;
using System.Security.Claims;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;
namespace CorporateSafetyMeeting.API.Services.Implementations;

public sealed class FacilityService(FacilityDbContext db,MeetingAccess access,IHttpContextAccessor http)
{
 public static readonly string[] Permissions=["read","send","reply","upload","mention","mentionAll","react","editOwn","deleteOwn","pin","moderate","restrict","publish","acknowledge","directMessage"];
 internal async Task<T> Write<T>(Func<Task<T>> operation)
 {
  await using var tx=await db.Database.BeginTransactionAsync();
  await WriteLocks.Employees(db);await WriteLocks.Facilities(db,exclusive:true); // Facility structure changes run alone.
  await EnsureAdministrator();
  var result=await operation();await db.SaveChangesAsync();
  var state=await db.State.SingleAsync();state.Version++;await db.SaveChangesAsync();await tx.CommitAsync();return result;
 }
 internal Task Audit(string action,string entity,long id,object details)
 {
  db.Audits.Add(new(){ActorId=access.EmployeeId,Action=action,Entity=entity,EntityId=id,Details=JsonSerializer.Serialize(details),CreatedOn=DateTime.UtcNow});
  return Task.CompletedTask;
 }
 internal async Task EnsureAdministrator(){
  if(!Guid.TryParse(http.HttpContext?.User.FindFirstValue("session"),out var session)||!await db.Database.SqlQuery<int>($"""SELECT a."Id" AS "Value" FROM "AppSession" s JOIN "AppAccount" a ON a."Id"=s."AccountId" JOIN "Employees" e ON e."EmployeeId"=a."EmployeeId" WHERE s."Id"={session} AND s."ExpiresAt">now() AND a."Enabled" AND NOT a."MustChangePassword" AND a."Role"='Administrator' AND e."IsDeleted"='N'""").AnyAsync())throw new MeetingAccessException(403,"Administrator access is required.");
 }
 public async Task<List<FacilityEmployee>> Employees()=>await db.Database.SqlQuery<FacilityEmployee>($"""
  SELECT e."EmployeeId",e."EmployeeName",e."EmployeeCode",e."Plant",e."Department",e.xmin::text AS "SourceVersion",
   e."IsDeleted"='N' AS "Active",COALESCE(a."Enabled" AND NOT a."MustChangePassword",false) AS "CanSignIn"
  FROM "Employees" e LEFT JOIN "AppAccount" a ON a."EmployeeId"=e."EmployeeId" ORDER BY e."EmployeeName"
  """).ToListAsync();
 public async Task<object> Page()
 {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
  var result=new{StructureVersion=(await db.State.AsNoTracking().SingleAsync()).Version,
   Types=await db.Types.AsNoTracking().OrderBy(x=>x.Name).ToListAsync(),Facilities=await db.Facilities.AsNoTracking().OrderBy(x=>x.Name).ToListAsync(),
   Employees=await Employees(),Assignments=await db.Assignments.AsNoTracking().Where(x=>x.Active).ToListAsync(),
   Roles=await db.Roles.AsNoTracking().OrderBy(x=>x.Name).ToListAsync(),Grants=await db.Grants.AsNoTracking().Where(x=>x.Active).ToListAsync(),Permissions};
  await tx.CommitAsync();return result;
 }
 private static string Text(string value,int max,string field)
 {
  value=value.Trim();if(value.Length==0||value.Length>max||value.Any(char.IsControl))throw new RequestValidationException($"Enter a valid {field} on one line.");return value;
 }
 private static string Code(string value,int max)
 {
  value=Text(value,max,"code").ToUpperInvariant();if(value.Any(c=>!char.IsAsciiLetterOrDigit(c)&&c!='-'&&c!='_'&&c!='.'))throw new RequestValidationException("Codes use letters, numbers, dots, underscores and hyphens.");return value;
 }
 internal static void Version(int actual,int expected){if(actual!=expected||actual==int.MaxValue)throw new RequestConflictException("This record changed. Refresh before continuing.");}
 private async Task Structure(long expected){if((await db.State.SingleAsync()).Version!=expected)throw new RequestConflictException("The facility structure or assignments changed. Refresh and review the impact again.");}
 public Task<FacilityType> SaveType(long? id,FacilityTypeRequest r)=>Write(async()=>{
  var row=id.HasValue?await db.Types.SingleOrDefaultAsync(x=>x.Id==id)??throw new MeetingAccessException(404):new FacilityType();
  if(id.HasValue)Version(row.Version,r.Version);
  if(!r.Active&&await db.Facilities.AnyAsync(f=>f.TypeId==id&&f.Active))throw new RequestConflictException("Archive facilities using this type before archiving the type.");
  row.Code=Code(r.Code,40);row.Name=Text(r.Name,100,"type name");row.Active=r.Active;
  if(id.HasValue)row.Version++;else db.Types.Add(row);await db.SaveChangesAsync();await Audit(id.HasValue?"TypeUpdated":"TypeCreated","FacilityType",row.Id,new{row.Name,row.Code,row.Active});return row;
 });
 internal static HashSet<long> Descendants(List<Facility> all,long id)
 {
  var result=new HashSet<long>{id};var queue=new Queue<long>();queue.Enqueue(id);
  while(queue.TryDequeue(out var parent))foreach(var child in all.Where(f=>f.ParentId==parent))if(result.Add(child.Id))queue.Enqueue(child.Id);
  return result;
 }
 internal static bool ActivePath(List<Facility> all,long id)
 {
  var seen=new HashSet<long>();var row=all.FirstOrDefault(f=>f.Id==id);
  while(row is not null){if(!row.Active||!seen.Add(row.Id))return false;if(!row.ParentId.HasValue)return true;row=all.FirstOrDefault(f=>f.Id==row.ParentId);}return false;
 }
 internal static string Path(List<Facility> all,long id)
 {
  var parts=new List<string>();var seen=new HashSet<long>();var row=all.FirstOrDefault(f=>f.Id==id);
  while(row is not null&&seen.Add(row.Id)){parts.Add(row.Name);row=all.FirstOrDefault(f=>f.Id==row.ParentId);}parts.Reverse();return string.Join(" / ",parts);
 }
 public async Task<object> Impact(long id)
 {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
  var all=await db.Facilities.AsNoTracking().ToListAsync();if(!all.Any(f=>f.Id==id))throw new MeetingAccessException(404);
  var ids=Descendants(all,id).ToArray();
  var result=new{StructureVersion=(await db.State.AsNoTracking().SingleAsync()).Version,Facilities=all.Where(f=>ids.Contains(f.Id)).Select(f=>new{f.Id,f.Name,f.Active}),
   Employees=await db.Assignments.AsNoTracking().Where(a=>a.Active&&ids.Contains(a.FacilityId)).Select(a=>a.EmployeeId).Distinct().CountAsync(),
   RoleGrants=await db.Grants.AsNoTracking().CountAsync(g=>g.Active&&ids.Contains(g.FacilityId)),
   Channels=await db.Channels.AsNoTracking().CountAsync(c=>c.Active&&ids.Contains(c.FacilityId)&&(c.Kind=="Discussion"||c.Kind=="Announcements"))};
  await tx.CommitAsync();return result;
 }
 public Task<Facility> SaveFacility(long? id,FacilityRequest r)=>Write(async()=>{
  await Structure(r.StructureVersion);var all=await db.Facilities.ToListAsync();
  var row=id.HasValue?all.SingleOrDefault(f=>f.Id==id)??throw new MeetingAccessException(404):new Facility();
  if(id.HasValue)Version(row.Version,r.Version);
  if(!await db.Types.AnyAsync(t=>t.Id==r.TypeId&&t.Active))throw new RequestValidationException("Choose an active facility type.");
  if(r.ParentId.HasValue&&(!ActivePath(all,r.ParentId.Value)||id.HasValue&&Descendants(all,id.Value).Contains(r.ParentId.Value)))throw new RequestValidationException("Choose an active parent outside this facility's own branch.");
  if(!row.Active&&id.HasValue)throw new RequestConflictException("Restore this facility before editing it.");
  var before=new{row.Name,row.Code,row.ParentId,row.TypeId};
  row.Code=Code(r.Code,60);row.Name=Text(r.Name,160,"facility name");row.TypeId=r.TypeId;row.ParentId=r.ParentId;
  if(id.HasValue)row.Version++;else db.Facilities.Add(row);
  await db.SaveChangesAsync();await Audit(id.HasValue?"FacilityUpdated":"FacilityCreated","Facility",row.Id,new{Before=before,After=new{row.Name,row.Code,row.ParentId,row.TypeId}});return row;
 });
 public Task<bool> ChangeFacility(long id,FacilityStatusRequest r)=>Write(async()=>{
  await Structure(r.StructureVersion);var all=await db.Facilities.ToListAsync();var row=all.SingleOrDefault(f=>f.Id==id)??throw new MeetingAccessException(404);Version(row.Version,r.Version);
  if(r.Active){if(row.ParentId.HasValue&&!ActivePath(all,row.ParentId.Value))throw new RequestConflictException("Restore the parent branch first.");if(!await db.Types.AnyAsync(t=>t.Id==row.TypeId&&t.Active))throw new RequestConflictException("Restore this facility type first.");row.Active=true;row.Version++;}
  else{var ids=Descendants(all,id);foreach(var f in all.Where(f=>ids.Contains(f.Id)&&f.Active)){f.Active=false;f.Version++;}}
  await Audit(r.Active?"FacilityRestored":"BranchArchived","Facility",id,new{r.Active});return true;
 });
 public Task<EmployeeFacilityAssignment> Assign(AssignmentRequest r)=>Write(async()=>{
  await Structure(r.StructureVersion);await ActiveEmployee(r.EmployeeId);var all=await db.Facilities.AsNoTracking().ToListAsync();
  if(!ActivePath(all,r.FacilityId))throw new RequestValidationException("Choose a facility in an active branch.");
  if(await db.Assignments.AnyAsync(a=>a.EmployeeId==r.EmployeeId&&a.FacilityId==r.FacilityId&&a.Active))throw new RequestConflictException("This employee is already assigned here.");
  if(r.IsPrimary){foreach(var old in await db.Assignments.Where(a=>a.EmployeeId==r.EmployeeId&&a.Active&&a.IsPrimary).ToListAsync()){old.IsPrimary=false;old.Version++;}await db.SaveChangesAsync();}
  var row=new EmployeeFacilityAssignment{EmployeeId=r.EmployeeId,FacilityId=r.FacilityId,IsPrimary=r.IsPrimary,StartedOn=DateTime.UtcNow};db.Assignments.Add(row);await db.SaveChangesAsync();await Audit("EmployeeAssigned","Assignment",row.Id,new{r.EmployeeId,r.FacilityId,r.IsPrimary});return row;
 });
 internal async Task ActiveEmployee(int id)
 {
  if(!await db.Database.SqlQuery<int>($"""SELECT "EmployeeId" AS "Value" FROM "Employees" WHERE "EmployeeId"={id} AND "IsDeleted"='N'""").AnyAsync())throw new RequestValidationException("Choose an active employee.");
 }
 public Task<bool> RemoveAssignment(long id,FacilityVersionRequest r)=>Write(async()=>{
  var row=await db.Assignments.SingleOrDefaultAsync(x=>x.Id==id)??throw new MeetingAccessException(404);Version(row.Version,r.Version);
  row.Active=false;row.EndedOn=DateTime.UtcNow;row.Version++;await Audit("AssignmentEnded","Assignment",id,new{row.EmployeeId,row.FacilityId});return true;
 });
 public Task<FacilityChatRole> SaveRole(long? id,ChatRoleRequest r)=>Write(async()=>{
  if(r.Permissions.Any(p=>!Permissions.Contains(p)))throw new RequestValidationException("Choose supported chat permissions.");
  var row=id.HasValue?await db.Roles.SingleOrDefaultAsync(x=>x.Id==id)??throw new MeetingAccessException(404):new FacilityChatRole();
  if(id.HasValue)Version(row.Version,r.Version);
  row.Name=Text(r.Name,100,"role name");row.Rank=r.Rank;row.Permissions=r.Permissions.Distinct().Order().ToArray();row.Active=r.Active;
  if(row.Permissions.Length>0&&!row.Permissions.Contains("read"))throw new RequestValidationException("A chat role needs Read before other permissions.");
  if(id.HasValue)row.Version++;else db.Roles.Add(row);await db.SaveChangesAsync();await Audit("ChatRoleSaved","ChatRole",row.Id,new{row.Name,row.Rank,row.Permissions,row.Active});return row;
 });
 public Task<FacilityChatGrant> Grant(GrantRequest r)=>Write(async()=>{
  await ActiveEmployee(r.EmployeeId);var all=await db.Facilities.AsNoTracking().ToListAsync();
  if(!ActivePath(all,r.FacilityId)||!await db.Roles.AnyAsync(x=>x.Id==r.RoleId&&x.Active))throw new RequestValidationException("Choose an active facility and role.");
  if(r.ExpiresAt.HasValue&&r.ExpiresAt.Value<=DateTime.UtcNow)throw new RequestValidationException("Expiry must be in the future.");
  var row=new FacilityChatGrant{EmployeeId=r.EmployeeId,FacilityId=r.FacilityId,RoleId=r.RoleId,IncludeDescendants=r.IncludeDescendants,ExpiresAt=r.ExpiresAt};db.Grants.Add(row);await db.SaveChangesAsync();await Audit("ChatRoleGranted","ChatGrant",row.Id,new{row.EmployeeId,row.FacilityId,row.RoleId,row.IncludeDescendants,row.ExpiresAt});return row;
 });
 public Task<bool> RevokeGrant(long id,FacilityVersionRequest r)=>Write(async()=>{
  var row=await db.Grants.SingleOrDefaultAsync(x=>x.Id==id)??throw new MeetingAccessException(404);Version(row.Version,r.Version);row.Active=false;row.Version++;await Audit("ChatGrantRevoked","ChatGrant",id,new{row.EmployeeId,row.FacilityId,row.RoleId});return true;
 });
 public async Task<object> MappingPreview()
 {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
  var employees=await Employees();var facilities=await db.Facilities.AsNoTracking().ToListAsync();var assigned=await db.Assignments.AsNoTracking().Where(x=>x.Active&&x.IsPrimary).Select(x=>x.EmployeeId).ToListAsync();
  var rows=employees.Where(e=>e.Active&&!assigned.Contains(e.EmployeeId)).Select(e=>{
   var matches=facilities.Where(f=>ActivePath(facilities,f.Id)&&string.Equals(f.Name.Trim(),e.Department?.Trim(),StringComparison.OrdinalIgnoreCase)&&
    !string.IsNullOrWhiteSpace(e.Plant)&&Ancestors(facilities,f.Id).Any(p=>p.Id!=f.Id&&string.Equals(p.Name.Trim(),e.Plant.Trim(),StringComparison.OrdinalIgnoreCase))).Select(f=>new{f.Id,Path=Path(facilities,f.Id)}).ToList();
   return new{e.EmployeeId,e.EmployeeName,e.EmployeeCode,e.Plant,e.Department,e.SourceVersion,Matches=matches,Status=matches.Count==1?"Review match":matches.Count>1?"Ambiguous":"Needs manual assignment"};}).ToList();
  var result=new{StructureVersion=(await db.State.AsNoTracking().SingleAsync()).Version,Rows=rows};await tx.CommitAsync();return result;
 }
 internal static IEnumerable<Facility> Ancestors(List<Facility> all,long id){var seen=new HashSet<long>();var row=all.FirstOrDefault(x=>x.Id==id);while(row is not null&&seen.Add(row.Id)){yield return row;row=all.FirstOrDefault(x=>x.Id==row.ParentId);}}
 public Task<int> ApplyMapping(MappingRequest r)=>Write(async()=>{
  await Structure(r.StructureVersion);if(r.Rows.Length==0||r.Rows.Length>500||r.Rows.Select(x=>x.EmployeeId).Distinct().Count()!=r.Rows.Length)throw new RequestValidationException("Select 1 to 500 distinct employees.");
  var employees=await Employees();var facilities=await db.Facilities.AsNoTracking().ToListAsync();
  foreach(var item in r.Rows){
   var e=employees.SingleOrDefault(x=>x.EmployeeId==item.EmployeeId&&x.Active)??throw new RequestConflictException("An employee is no longer active.");
   if(e.SourceVersion!=item.SourceVersion||await db.Assignments.AnyAsync(a=>a.EmployeeId==e.EmployeeId&&a.Active&&a.IsPrimary))throw new RequestConflictException("Employee data or assignments changed. Preview the mapping again.");
   var matches=facilities.Where(f=>ActivePath(facilities,f.Id)&&string.Equals(f.Name.Trim(),e.Department?.Trim(),StringComparison.OrdinalIgnoreCase)&&!string.IsNullOrWhiteSpace(e.Plant)&&
    Ancestors(facilities,f.Id).Any(p=>p.Id!=f.Id&&string.Equals(p.Name.Trim(),e.Plant.Trim(),StringComparison.OrdinalIgnoreCase))).ToList();
   if(matches.Count!=1||matches[0].Id!=item.FacilityId)throw new RequestConflictException("A mapping is ambiguous or changed. Assign this employee manually.");
   var existing=await db.Assignments.SingleOrDefaultAsync(a=>a.EmployeeId==e.EmployeeId&&a.FacilityId==item.FacilityId&&a.Active);
   if(existing is null)db.Assignments.Add(new(){EmployeeId=e.EmployeeId,FacilityId=item.FacilityId,IsPrimary=true,StartedOn=DateTime.UtcNow});
   else{existing.IsPrimary=true;existing.Version++;}
  }
  await Audit("ReviewedMappingApplied","Assignment",0,new{Employees=r.Rows.Select(x=>x.EmployeeId).ToArray()});return r.Rows.Length;
 });
 public Task<List<FacilityAudit>> History()=>db.Audits.AsNoTracking().OrderByDescending(x=>x.Id).Take(100).ToListAsync();
}
public class FacilityEmployee { public int EmployeeId {get;set;} public string EmployeeName {get;set;}="";public string EmployeeCode {get;set;}="";public string? Plant {get;set;} public string? Department {get;set;} public string SourceVersion {get;set;}=""; public bool Active {get;set;} public bool CanSignIn {get;set;} }
public class FacilityVersionRequest { [Range(1,int.MaxValue)]public int Version {get;set;}=1; }
public class FacilityTypeRequest:FacilityVersionRequest { [Required,StringLength(40)]public string Code {get;set;}="";[Required,StringLength(100)]public string Name {get;set;}="";public bool Active {get;set;}=true; }
public class FacilityRequest:FacilityVersionRequest { [Range(1,long.MaxValue)]public long TypeId {get;set;} public long? ParentId {get;set;} [Required,StringLength(60)]public string Code {get;set;}="";[Required,StringLength(160)]public string Name {get;set;}="";[Range(1,long.MaxValue)]public long StructureVersion {get;set;} }
public class FacilityStatusRequest:FacilityVersionRequest { public bool Active {get;set;} [Range(1,long.MaxValue)]public long StructureVersion {get;set;} }
public class AssignmentRequest { [Range(1,int.MaxValue)]public int EmployeeId {get;set;}[Range(1,long.MaxValue)]public long FacilityId {get;set;}public bool IsPrimary {get;set;}[Range(1,long.MaxValue)]public long StructureVersion {get;set;} }
public class ChatRoleRequest:FacilityVersionRequest { [Required,StringLength(100)]public string Name {get;set;}=""; [Required,MaxLength(30)]public string[] Permissions {get;set;}=[];[Range(0,100)]public int Rank {get;set;}public bool Active {get;set;}=true; }
public class GrantRequest { [Range(1,int.MaxValue)]public int EmployeeId {get;set;}[Range(1,long.MaxValue)]public long FacilityId {get;set;}[Range(1,long.MaxValue)]public long RoleId {get;set;}public bool IncludeDescendants {get;set;} public DateTime? ExpiresAt {get;set;} }
public class MappingRow { public int EmployeeId {get;set;}public long FacilityId {get;set;}[Required]public string SourceVersion {get;set;}=""; }
public class MappingRequest { [Range(1,long.MaxValue)]public long StructureVersion {get;set;}[Required,MinLength(1),MaxLength(500)]public MappingRow[] Rows {get;set;}=[]; }
