namespace CorporateSafetyMeeting.API.Models;
public sealed class FacilityChatRetentionPolicy {
 public long SourceChannelId {get;set;} public bool Enabled {get;set;} public int Days {get;set;}=365;
 public bool IncludePrivate {get;set;} public int Version {get;set;}=1; public int ChangedBy {get;set;} public DateTime ChangedOn {get;set;}
}
public sealed class FacilityChatRetentionRun {
 public Guid Id {get;set;} public long SourceChannelId {get;set;} public int ActorId {get;set;} public int PolicyVersion {get;set;}
 public int Days {get;set;} public bool IncludePrivate {get;set;} public DateTime Cutoff {get;set;} public DateTime CreatedOn {get;set;}
 public string Reason {get;set;}=""; public int Messages {get;set;} public int Attachments {get;set;} public long Bytes {get;set;}
 public int Revisions {get;set;} public int Reactions {get;set;} public int Notices {get;set;}
}
public sealed class FacilityChatFileDeletion {
 public Guid Id {get;set;} public Guid? RunId {get;set;} public string Kind {get;set;}="Image"; public long Size {get;set;}
 public DateTime QueuedOn {get;set;} public DateTime? CompletedOn {get;set;} public int Attempts {get;set;}
 public DateTime? LastAttemptOn {get;set;} public string? Error {get;set;}
}
