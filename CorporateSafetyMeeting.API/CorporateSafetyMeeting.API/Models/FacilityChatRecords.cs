namespace CorporateSafetyMeeting.API.Models;
public class FacilityChatGroupMember {
 public long ChannelId {get;set;} public int EmployeeId {get;set;} public string Role {get;set;}="Member";
 public bool Active {get;set;}=true; public DateTime JoinedOn {get;set;} public DateTime UpdatedOn {get;set;}
}
public class FacilityChatPreference { public int EmployeeId {get;set;} public long ChannelId {get;set;} public string Mode {get;set;}="Mentions"; public int Version {get;set;}=1; }
public class FacilityChatChannel {
 public long Id {get;set;} public long FacilityId {get;set;} public string Name {get;set;}=""; public string Kind {get;set;}="Discussion";
 public bool IncludeDescendants {get;set;} public long? MemberRoleId {get;set;} public bool Active {get;set;}=true; public int Version {get;set;}=1;
 public long? SourceChannelId {get;set;} public int? DirectEmployeeA {get;set;} public int? DirectEmployeeB {get;set;}
}
public class FacilityChatMessage {
 public DateTime? PurgedOn {get;set;}
 public long Id {get;set;}public long ChannelId {get;set;}public int SenderId {get;set;}public Guid ClientId {get;set;}public string Body {get;set;}="";
 public long? ReplyToId {get;set;}public int[] MentionIds {get;set;}=[];public bool MentionEveryone {get;set;}public bool RequiresAcknowledgement {get;set;}
 public bool Pinned {get;set;}public bool Deleted {get;set;}public int Version {get;set;}=1;public DateTime CreatedOn {get;set;}public DateTime? EditedOn {get;set;}
}
public class FacilityChatRevision { public long Id {get;set;}public long MessageId {get;set;}public int ActorId {get;set;}public string OldBody {get;set;}="";public string Reason {get;set;}="";public DateTime CreatedOn {get;set;} }
public class FacilityChatAttachment { public string Kind {get;set;}="Image";public string ContentType {get;set;}="image/webp";public string? Sha256 {get;set;}public string ScanStatus {get;set;}="NotScanned";public string? ScanEngine {get;set;}public DateTime? ScannedOn {get;set;} public Guid Id {get;set;}public long ChannelId {get;set;}public int OwnerId {get;set;}public long? MessageId {get;set;}public string Name {get;set;}="";public long Size {get;set;}public int Width {get;set;}public int Height {get;set;}public DateTime CreatedOn {get;set;} }
public class FacilityChatReaction { public long MessageId {get;set;}public int EmployeeId {get;set;}public string Emoji {get;set;}=""; }
public class FacilityChatRead { public long ChannelId {get;set;}public int EmployeeId {get;set;}public long LastMessageId {get;set;} }
public class FacilityChatNotice { public long Id {get;set;}public long MessageId {get;set;}public int EmployeeId {get;set;}public string Kind {get;set;}="";public DateTime? SeenOn {get;set;}public DateTime? AcknowledgedOn {get;set;} }
public class FacilityChatRestriction { public long Id {get;set;}public int EmployeeId {get;set;}public long? FacilityId {get;set;}public long? ChannelId {get;set;}public string Kind {get;set;}="ReadOnly";public string Reason {get;set;}="";public DateTime? ExpiresAt {get;set;}public bool Active {get;set;}=true;public int CreatedBy {get;set;}public DateTime CreatedOn {get;set;}public int Version {get;set;}=1; }
public class FacilityChatReport { public long Id {get;set;}public long MessageId {get;set;}public int ReporterId {get;set;}public string Reason {get;set;}="";public string SnapshotBody {get;set;}="";public DateTime CreatedOn {get;set;}public DateTime? ResolvedOn {get;set;}public int? ResolvedBy {get;set;}public string? Resolution {get;set;}public int Version {get;set;}=1; }
public class FacilityChatEvent { public long Id {get;set;}public long ChannelId {get;set;}public DateTime CreatedOn {get;set;}public DateTime? ProcessedOn {get;set;} }
