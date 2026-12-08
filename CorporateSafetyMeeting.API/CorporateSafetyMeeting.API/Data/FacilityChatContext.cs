using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Data;
public sealed partial class FacilityDbContext
{
 public DbSet<FacilityChatChannel> Channels=>Set<FacilityChatChannel>();public DbSet<FacilityChatMessage> Messages=>Set<FacilityChatMessage>();
 public DbSet<FacilityChatRevision> Revisions=>Set<FacilityChatRevision>();public DbSet<FacilityChatAttachment> Attachments=>Set<FacilityChatAttachment>();
 public DbSet<FacilityChatReaction> Reactions=>Set<FacilityChatReaction>();public DbSet<FacilityChatRead> Reads=>Set<FacilityChatRead>();
 public DbSet<FacilityChatNotice> Notices=>Set<FacilityChatNotice>();public DbSet<FacilityChatRestriction> Restrictions=>Set<FacilityChatRestriction>();
 public DbSet<FacilityChatReport> Reports=>Set<FacilityChatReport>();public DbSet<FacilityChatEvent> Events=>Set<FacilityChatEvent>();
 public DbSet<FacilityChatPreference> Preferences=>Set<FacilityChatPreference>();
 public DbSet<FacilityChatGroupMember> GroupMembers=>Set<FacilityChatGroupMember>();
 public DbSet<FacilityChatRetentionPolicy> RetentionPolicies=>Set<FacilityChatRetentionPolicy>();
 public DbSet<FacilityChatRetentionRun> RetentionRuns=>Set<FacilityChatRetentionRun>();
 public DbSet<FacilityChatFileDeletion> FileDeletions=>Set<FacilityChatFileDeletion>();
 partial void ConfigureChat(ModelBuilder m)
 {
  m.Entity<FacilityChatRetentionPolicy>().ToTable("FacilityChatRetentionPolicy").HasKey(x=>x.SourceChannelId);
  m.Entity<FacilityChatRetentionPolicy>().Property(x=>x.SourceChannelId).ValueGeneratedNever();
  m.Entity<FacilityChatRetentionRun>().ToTable("FacilityChatRetentionRun");m.Entity<FacilityChatRetentionRun>().Property(x=>x.Id).ValueGeneratedNever();
  m.Entity<FacilityChatFileDeletion>().ToTable("FacilityChatFileDeletion");m.Entity<FacilityChatFileDeletion>().Property(x=>x.Id).ValueGeneratedNever();
  m.Entity<FacilityChatGroupMember>().ToTable("FacilityChatGroupMember").HasKey(x=>new{x.ChannelId,x.EmployeeId});
  m.Entity<FacilityChatPreference>().ToTable("FacilityChatPreference").HasKey(x=>new{x.EmployeeId,x.ChannelId});
  m.Entity<FacilityChatChannel>().ToTable("FacilityChatChannel");m.Entity<FacilityChatMessage>().ToTable("FacilityChatMessage");
  m.Entity<FacilityChatRevision>().ToTable("FacilityChatRevision");m.Entity<FacilityChatAttachment>().ToTable("FacilityChatAttachment");m.Entity<FacilityChatAttachment>().Property(x=>x.Id).ValueGeneratedNever();
  m.Entity<FacilityChatReaction>().ToTable("FacilityChatReaction").HasKey(x=>new{x.MessageId,x.EmployeeId,x.Emoji});
  m.Entity<FacilityChatRead>().ToTable("FacilityChatRead").HasKey(x=>new{x.ChannelId,x.EmployeeId});
  m.Entity<FacilityChatNotice>().ToTable("FacilityChatNotice");m.Entity<FacilityChatRestriction>().ToTable("FacilityChatRestriction");
  m.Entity<FacilityChatReport>().ToTable("FacilityChatReport");m.Entity<FacilityChatEvent>().ToTable("FacilityChatEvent");
 }
}
