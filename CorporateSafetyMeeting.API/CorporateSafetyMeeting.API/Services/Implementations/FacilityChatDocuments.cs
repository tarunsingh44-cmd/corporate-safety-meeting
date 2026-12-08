using System.Security.Cryptography;
using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
namespace CorporateSafetyMeeting.API.Services.Implementations;
public sealed partial class FacilityChatService
{
 private static readonly SemaphoreSlim DocumentSlots=new(2,2);
 private string DocumentPath(Guid id)=>Path.Combine(StorageRoot,id.ToString("N")+".document");
 private string AttachmentPath(FacilityChatAttachment row)=>row.Kind=="Document"?DocumentPath(row.Id):ImagePath(row.Id);
 public async Task<object> UploadDocument(long channel,IFormFile file,CancellationToken cancellation)
 {
  await CurrentSession();(await policy.Load()).Require(Employee,channel,"upload");
  if(file.Length<1||file.Length>10*1024*1024)throw new RequestValidationException("Choose a PDF, DOCX, XLSX or PPTX up to 10 MB.");
  if(!await DocumentSlots.WaitAsync(TimeSpan.FromSeconds(2),cancellation))throw new RequestConflictException("Other documents are being checked. Please try again shortly.");
  var id=Guid.NewGuid();var staging=Path.Combine(StorageRoot,"checking",id.ToString("N")+".upload");var final=DocumentPath(id);var committed=false;
  try{
   using var input=new MemoryStream();await file.CopyToAsync(input,cancellation);var bytes=input.ToArray();
   if(bytes.Length!=file.Length||bytes.Length>10*1024*1024)throw new RequestValidationException("The document size is invalid.");
   var details=ChatDocumentValidation.Validate(bytes,file.FileName);var hash=Convert.ToHexString(SHA256.HashData(bytes));
   Directory.CreateDirectory(Path.GetDirectoryName(staging)!);
   // No writable handle is shared while the scanner checks exactly these bytes.
   await using(var pending=new FileStream(staging,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.Read)){
    await pending.WriteAsync(bytes,cancellation);await pending.FlushAsync(cancellation);
    var engine=await ChatDocumentScanner.Scan(configuration,staging,cancellation);
    if(!File.Exists(staging))throw new DocumentScanUnavailableException();
    Directory.CreateDirectory(StorageRoot);await File.WriteAllBytesAsync(final,bytes,cancellation);
    var result=await Write(async()=>{
     (await policy.Load()).Require(Employee,channel,"upload");
     if(await db.Attachments.CountAsync(a=>a.OwnerId==Employee&&a.MessageId==null&&a.CreatedOn>DateTime.UtcNow.AddHours(-24))>=20)throw new RequestConflictException("Send your pending attachments before uploading more.");
     var daily=Math.Clamp(configuration.GetValue("FacilityChat:DailyDocumentMegabytes",50),10,500)*1024L*1024;
     if((await db.Attachments.Where(a=>a.OwnerId==Employee&&a.Kind=="Document"&&a.CreatedOn>DateTime.UtcNow.AddDays(-1)).SumAsync(a=>(long?)a.Size)??0)+bytes.Length>daily)throw new RequestConflictException("Your daily document allowance has been reached.");
     var row=new FacilityChatAttachment{Id=id,ChannelId=channel,OwnerId=Employee,Name=details.Name,ContentType=details.Mime,Kind="Document",Size=bytes.Length,CreatedOn=DateTime.UtcNow,Sha256=hash,ScanStatus="Passed",ScanEngine=engine,ScannedOn=DateTime.UtcNow};
     db.Attachments.Add(row);return new{row.Id,row.Name,row.Size,row.Width,row.Height,row.Kind,row.ContentType,row.ScanStatus,row.ScannedOn};
    });
    committed=true;return result;
   }
  }finally{
   try{if(File.Exists(staging))File.Delete(staging);if(!committed&&File.Exists(final))File.Delete(final);}
   finally{DocumentSlots.Release();}
  }
 }
 private async Task<byte[]> CheckedDocument(FacilityChatAttachment row)
 {
  if(row.Kind!="Document"||row.ScanStatus!="Passed"||row.Sha256 is null||!File.Exists(DocumentPath(row.Id)))throw new MeetingAccessException(404,"This document is unavailable. Upload it again.");
  if(new FileInfo(DocumentPath(row.Id)).Length!=row.Size||row.Size>10*1024*1024)throw new MeetingAccessException(404,"This document changed after checking and cannot be shared.");
  byte[] bytes;
  try{await using var stream=new FileStream(DocumentPath(row.Id),FileMode.Open,FileAccess.Read,FileShare.Read);
   if(stream.Length!=row.Size)throw new IOException();bytes=new byte[(int)row.Size];await stream.ReadExactlyAsync(bytes);if(stream.ReadByte()!=-1)throw new IOException();}
  catch(IOException){throw new MeetingAccessException(404,"This document is unavailable. Upload it again.");}
  if(bytes.LongLength!=row.Size||Convert.ToHexString(SHA256.HashData(bytes))!=row.Sha256)throw new MeetingAccessException(404,"This document changed after checking and cannot be shared.");
  return bytes;
 }
 public async Task<(byte[] Bytes,string Name)> Document(Guid id)
 {
  await using var tx=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
  await CurrentSession();var row=await db.Attachments.AsNoTracking().SingleOrDefaultAsync(a=>a.Id==id&&a.Kind=="Document")??throw new MeetingAccessException(404);
  (await policy.Load()).Require(Employee,row.ChannelId);
  if(row.MessageId.HasValue){if(!await db.Messages.AnyAsync(m=>m.Id==row.MessageId&&!m.Deleted))throw new MeetingAccessException(404);}
  else if(row.OwnerId!=Employee||row.CreatedOn<DateTime.UtcNow.AddHours(-24))throw new MeetingAccessException(404);
  var bytes=await CheckedDocument(row);await tx.CommitAsync();return(bytes,row.Name);
 }
 private async Task CleanupDocumentOrphans()
 {
  var referenced=(await db.Attachments.AsNoTracking().Where(a=>a.Kind=="Document").Select(a=>a.Id).ToListAsync()).ToHashSet();
  foreach(var (folder,extension,checkDatabase) in new[]{(StorageRoot,".document",true),(Path.Combine(StorageRoot,"checking"),".upload",false)}){
   if(!Directory.Exists(folder))continue;
   var root=Path.GetFullPath(folder)+Path.DirectorySeparatorChar;
   var removed=0;
   foreach(var path in Directory.EnumerateFiles(folder,"*"+extension)){
    if(!Path.GetFullPath(path).StartsWith(root,StringComparison.OrdinalIgnoreCase)||
       !Guid.TryParseExact(Path.GetFileNameWithoutExtension(path),"N",out var id)||File.GetLastWriteTimeUtc(path)>DateTime.UtcNow.AddHours(-24))continue;
    if(checkDatabase&&referenced.Contains(id))continue;
    File.Delete(path);if(++removed>=100)break;
   }
  }
 }
}

