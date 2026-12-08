using System.Buffers.Binary;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using CorporateSafetyMeeting.API.Common;
namespace CorporateSafetyMeeting.API.Services.Implementations;
public sealed class DocumentScanUnavailableException():Exception("Document checking could not approve this file. Nothing was shared. Please try another file or retry later.");
public static class ChatDocumentScanner
{
 public static async Task<string> Scan(IConfiguration configuration,string path,CancellationToken cancellation)
 {
  using var timeout=CancellationTokenSource.CreateLinkedTokenSource(cancellation);
  timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(configuration.GetValue("FacilityChat:ScanTimeoutSeconds",45),2,60)));
  try{
   var provider=configuration["FacilityChat:DocumentScanner"]??(OperatingSystem.IsWindows()?"Defender":"ClamAv");
   if(provider=="Defender"){
    if(!OperatingSystem.IsWindows())throw new DocumentScanUnavailableException();
    var executable=configuration["FacilityChat:DefenderPath"]??DefenderPath();
    if(string.IsNullOrWhiteSpace(executable)||!Path.IsPathFullyQualified(executable)||!File.Exists(executable))throw new DocumentScanUnavailableException();
    var start=new ProcessStartInfo(executable){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true};
    // A custom, read-only scan. This flag prevents remediation of the submitted file;
    // it does not disable Defender or real-time protection. See Microsoft MpCmdRun documentation.
    foreach(var arg in new[]{"-Scan","-ScanType","3","-File",path,"-DisableRemediation"})start.ArgumentList.Add(arg);
    using var process=Process.Start(start)??throw new DocumentScanUnavailableException();
    var output=process.StandardOutput.ReadToEndAsync(timeout.Token);var error=process.StandardError.ReadToEndAsync(timeout.Token);
    try{await process.WaitForExitAsync(timeout.Token);await Task.WhenAll(output,error);}
    catch{if(!process.HasExited)process.Kill(true);throw;}
    if(process.ExitCode!=0)throw new DocumentScanUnavailableException();
    return "Microsoft Defender";
   }
   if(provider=="ClamAv"){
    // clamd TCP has no authentication/TLS: deliberately require a local scanner.
    if(!IPAddress.TryParse(configuration["FacilityChat:ClamAvHost"]??"127.0.0.1",out var address)||!IPAddress.IsLoopback(address))throw new DocumentScanUnavailableException();
    using var client=new TcpClient(address.AddressFamily);await client.ConnectAsync(address,configuration.GetValue("FacilityChat:ClamAvPort",3310),timeout.Token);
    await using var stream=client.GetStream();await stream.WriteAsync("zINSTREAM\0"u8.ToArray(),timeout.Token);
    // Permit the uploader's existing handle; that handle still denies every other writer.
    await using var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite);var buffer=new byte[65536];var length=new byte[4];int count;
    while((count=await file.ReadAsync(buffer,timeout.Token))>0){BinaryPrimitives.WriteInt32BigEndian(length,count);await stream.WriteAsync(length,timeout.Token);await stream.WriteAsync(buffer.AsMemory(0,count),timeout.Token);}
    await stream.WriteAsync(new byte[4],timeout.Token);
    var response=new List<byte>();var single=new byte[1];var terminated=false;
    while(await stream.ReadAsync(single,timeout.Token)>0){if(single[0]==0){terminated=true;break;}response.Add(single[0]);if(response.Count>4096)throw new DocumentScanUnavailableException();}
    if(!terminated)throw new DocumentScanUnavailableException();
    var verdict=Encoding.UTF8.GetString(response.ToArray());
    if(verdict=="stream: OK")return "ClamAV";
    if(verdict.StartsWith("stream: ")&&verdict.EndsWith(" FOUND"))throw new RequestValidationException("The scanner rejected this document. Choose another file.");
    throw new DocumentScanUnavailableException();
   }
   throw new DocumentScanUnavailableException();
  }catch(RequestValidationException){throw;}
  catch(Exception e)when(e is not DocumentScanUnavailableException){throw new DocumentScanUnavailableException();}
 }
 private static string? DefenderPath()
 {
  var platform=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),"Microsoft","Windows Defender","Platform");
  if(Directory.Exists(platform)){
   var executable=Directory.GetDirectories(platform).Where(p=>Version.TryParse(Path.GetFileName(p).Split('-')[0],out _))
    .OrderByDescending(p=>Version.Parse(Path.GetFileName(p).Split('-')[0])).Select(p=>Path.Combine(p,"MpCmdRun.exe")).FirstOrDefault(File.Exists);
   if(executable is not null)return executable;
  }
  return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"Windows Defender","MpCmdRun.exe");
 }
}

