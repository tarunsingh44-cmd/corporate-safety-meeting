using CorporateSafetyMeeting.API.Auth;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.Models;
using Microsoft.EntityFrameworkCore;
using SkiaSharp;
namespace CorporateSafetyMeeting.API.Services.Implementations;
public sealed partial class FacilityChatService
{
 private static readonly SemaphoreSlim ImageSlots=new(2,2);
 private string StorageRoot=>Path.GetFullPath(configuration["FacilityChat:StorageDirectory"]??Path.Combine(environment.ContentRootPath,".local","chat-images"));
 private string ImagePath(Guid id)=>Path.Combine(StorageRoot,id.ToString("N")+".webp");
 public async Task<object> Upload(long channel,IFormFile file){
  await CurrentSession();(await policy.Load()).Require(Employee,channel,"upload");
  var max=Math.Clamp(configuration.GetValue("FacilityChat:ImageMegabytes",10),1,10)*1024L*1024;
  if(file.Length<1||file.Length>max)throw new RequestValidationException($"Choose a PNG, JPEG or WebP image up to {max/1024/1024} MB.");
  var now=DateTime.UtcNow;var id=Guid.NewGuid();byte[] bytes;int width,height;
  await ImageSlots.WaitAsync();
  try{
   using var input=new MemoryStream();await file.CopyToAsync(input);input.Position=0;
   using var codec=SKCodec.Create(input);if(codec is null||codec.EncodedFormat is not (SKEncodedImageFormat.Png or SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Webp)||codec.FrameCount>1)
    throw new RequestValidationException("Only still PNG, JPEG and WebP images are supported.");
   if(codec.Info.Width<=0||codec.Info.Height<=0||(long)codec.Info.Width*codec.Info.Height>20_000_000)throw new RequestValidationException("Images may contain up to 20 million pixels.");
   using var bitmap=SKBitmap.Decode(codec)??throw new RequestValidationException("The image could not be decoded.");
   var swap=codec.EncodedOrigin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
   var originalW=swap?bitmap.Height:bitmap.Width;var originalH=swap?bitmap.Width:bitmap.Height;var scale=Math.Min(1d,2048d/Math.Max(originalW,originalH));
   width=Math.Max(1,(int)(originalW*scale));height=Math.Max(1,(int)(originalH*scale));
   using var surface=SKSurface.Create(new SKImageInfo(width,height))??throw new RequestValidationException("The image could not be processed.");
   var canvas=surface.Canvas;canvas.Clear(SKColors.Transparent);canvas.Scale((float)scale);
   // Render pixels into a new image; source EXIF/location metadata is not copied.
   switch(codec.EncodedOrigin){
    case SKEncodedOrigin.TopRight:canvas.Translate(bitmap.Width,0);canvas.Scale(-1,1);break;
    case SKEncodedOrigin.BottomRight:canvas.Translate(bitmap.Width,bitmap.Height);canvas.RotateDegrees(180);break;
    case SKEncodedOrigin.BottomLeft:canvas.Translate(0,bitmap.Height);canvas.Scale(1,-1);break;
    case SKEncodedOrigin.LeftTop:canvas.RotateDegrees(90);canvas.Scale(1,-1);break;
    case SKEncodedOrigin.RightTop:canvas.Translate(bitmap.Height,0);canvas.RotateDegrees(90);break;
    case SKEncodedOrigin.RightBottom:canvas.Translate(bitmap.Height,bitmap.Width);canvas.RotateDegrees(90);canvas.Scale(-1,1);break;
    case SKEncodedOrigin.LeftBottom:canvas.Translate(0,bitmap.Width);canvas.RotateDegrees(270);break;
   }
   using var source=SKImage.FromBitmap(bitmap);canvas.DrawImage(source,0,0,new SKSamplingOptions(SKFilterMode.Linear));using var image=surface.Snapshot();using var encoded=image.Encode(SKEncodedImageFormat.Webp,85);bytes=encoded.ToArray();
   if(bytes.Length>max)throw new RequestValidationException("The processed image is too large. Choose a smaller image.");
  }finally{ImageSlots.Release();}
  var name=Path.GetFileNameWithoutExtension(file.FileName);name=new string(name.Where(c=>!char.IsControl(c)).Take(170).ToArray());if(string.IsNullOrWhiteSpace(name))name="Image";name+=".webp";
  Directory.CreateDirectory(StorageRoot);await File.WriteAllBytesAsync(ImagePath(id),bytes);
  try{return await Write(async()=>{
   (await policy.Load()).Require(Employee,channel,"upload");
   if(await db.Attachments.CountAsync(a=>a.OwnerId==Employee&&a.MessageId==null&&a.CreatedOn>DateTime.UtcNow.AddHours(-24))>=20)throw new RequestConflictException("Send your pending images before uploading more.");
   var daily=Math.Clamp(configuration.GetValue("FacilityChat:DailyImageMegabytes",50),10,500)*1024L*1024;
   if((await db.Attachments.Where(a=>a.OwnerId==Employee&&a.Kind=="Image"&&a.CreatedOn>DateTime.UtcNow.AddDays(-1)).SumAsync(a=>(long?)a.Size)??0)+bytes.Length>daily)throw new RequestConflictException("Your daily image allowance has been reached.");
   var row=new FacilityChatAttachment{Id=id,ChannelId=channel,OwnerId=Employee,Name=name,Size=bytes.Length,Width=width,Height=height,CreatedOn=now};db.Attachments.Add(row);return new{row.Id,row.Name,row.Size,row.Width,row.Height};
  });}catch{File.Delete(ImagePath(id));throw;}
 }
 public async Task<(string Path,string Name)> Image(Guid id){
  await CurrentSession();var row=await db.Attachments.AsNoTracking().SingleOrDefaultAsync(a=>a.Id==id&&a.Kind=="Image")??throw new MeetingAccessException(404);
  (await policy.Load()).Require(Employee,row.ChannelId);
  if(row.MessageId.HasValue){if(!await db.Messages.AnyAsync(m=>m.Id==row.MessageId&&!m.Deleted))throw new MeetingAccessException(404);}
  else if(row.OwnerId!=Employee||row.CreatedOn<DateTime.UtcNow.AddHours(-24))throw new MeetingAccessException(404);
  if(!File.Exists(ImagePath(id)))throw new MeetingAccessException(404);return(ImagePath(id),row.Name);
 }
 internal async Task CleanupImages(){
  await using var tx=await db.Database.BeginTransactionAsync();await WriteLocks.Facilities(db);await WriteLocks.Chat(db);
  var stale=await db.Attachments.Where(a=>a.MessageId==null&&a.CreatedOn<DateTime.UtcNow.AddHours(-24)).Take(100).ToListAsync();
  foreach(var row in stale){QueueFileDeletion(row);db.Attachments.Remove(row);}await db.SaveChangesAsync();await tx.CommitAsync();await CleanupDocumentOrphans();
 }
}
