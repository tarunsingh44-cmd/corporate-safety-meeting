using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using CorporateSafetyMeeting.API.Common;
namespace CorporateSafetyMeeting.API.Services.Implementations;
public static class ChatDocumentValidation
{
 private static readonly Dictionary<string,(string Part,string MainType,string Mime)> Types=new(StringComparer.OrdinalIgnoreCase){
  [".docx"]=("word/document.xml","application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml","application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
  [".xlsx"]=("xl/workbook.xml","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
  [".pptx"]=("ppt/presentation.xml","application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml","application/vnd.openxmlformats-officedocument.presentationml.presentation")
 };
 public static (string Name,string Mime) Validate(byte[] bytes,string original)
 {
  var leaf=original.Replace('\\','/').Split('/').Last();
  var extension=Path.GetExtension(leaf).ToLowerInvariant();
  if(extension!=".pdf"&&!Types.ContainsKey(extension))throw new RequestValidationException("Choose a PDF, DOCX, XLSX or PPTX document.");
  var stem=Path.GetFileNameWithoutExtension(leaf);
  stem=new string(stem.Where(c=>!char.IsControl(c)&&System.Globalization.CharUnicodeInfo.GetUnicodeCategory(c)!=System.Globalization.UnicodeCategory.Format).Take(150).ToArray()).Trim(' ','.');
  if(string.IsNullOrWhiteSpace(stem))stem="Document";
  if(extension==".pdf"){
   if(bytes.Length<16||!bytes.AsSpan(0,5).SequenceEqual("%PDF-"u8)||!Encoding.Latin1.GetString(bytes,Math.Max(0,bytes.Length-1024),Math.Min(bytes.Length,1024)).Contains("%%EOF"))
    throw new RequestValidationException("This file does not have a supported PDF signature.");
   return(stem+extension,"application/pdf");
  }
  try{
   using var archive=new ZipArchive(new MemoryStream(bytes),ZipArchiveMode.Read);
   if(archive.Entries.Count>2000)throw new RequestValidationException("This Office document contains too many parts.");
   var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);long expanded=0;
   foreach(var entry in archive.Entries){
    var name=entry.FullName;
    if(!names.Add(name)||name.StartsWith('/')||name.Contains('\\')||name.Contains(':')||name.Split('/').Any(p=>p is "." or "..")||name.Any(char.IsControl))
     throw new RequestValidationException("The document package contains invalid or duplicate paths.");
    if(name.Contains("vba",StringComparison.OrdinalIgnoreCase)||name.Contains("/activeX/",StringComparison.OrdinalIgnoreCase)||name.Contains("/embeddings/",StringComparison.OrdinalIgnoreCase)||
      new[]{".exe",".dll",".js",".vbs",".bat",".cmd",".ps1",".scr",".com",".hta",".msi"}.Contains(Path.GetExtension(name).ToLowerInvariant()))
     throw new RequestValidationException("Macro-enabled documents, embedded files and active controls are not supported.");
    expanded=checked(expanded+entry.Length);
    if(expanded>50*1024*1024||entry.Length>10*1024*1024)throw new RequestValidationException("The expanded Office document is too large.");
    using var stream=entry.Open();var buffer=new byte[8192];long actual=0;int count;
    while((count=stream.Read(buffer))>0){actual+=count;if(actual>entry.Length)throw new InvalidDataException();}
    if(actual!=entry.Length)throw new InvalidDataException();
   }
   XDocument Xml(string name){
    var entry=archive.GetEntry(name)??throw new InvalidDataException();
    using var stream=entry.Open();using var reader=XmlReader.Create(stream,new(){DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=10*1024*1024});
    return XDocument.Load(reader);
   }
   var type=Types[extension];var manifest=Xml("[Content_Types].xml");
   XNamespace ct="http://schemas.openxmlformats.org/package/2006/content-types";
   if(manifest.Root?.Name!=ct+"Types"||!manifest.Descendants(ct+"Override").Any(e=>(string?)e.Attribute("PartName")=="/"+type.Part&&(string?)e.Attribute("ContentType")==type.MainType))
    throw new RequestValidationException("The Office document type does not match its filename.");
   if(manifest.Descendants().Attributes("ContentType").Any(a=>new[]{"macroEnabled","vbaProject","activeX","oleObject"}.Any(t=>a.Value.Contains(t,StringComparison.OrdinalIgnoreCase))))
    throw new RequestValidationException("Macro-enabled documents, embedded files and active controls are not supported.");
   XNamespace rel="http://schemas.openxmlformats.org/package/2006/relationships";
   var relations=Xml("_rels/.rels");
   if(!relations.Descendants(rel+"Relationship").Any(e=>((string?)e.Attribute("Type"))?.EndsWith("/officeDocument")==true&&((string?)e.Attribute("Target"))?.TrimStart('/')==type.Part&&((string?)e.Attribute("TargetMode"))!="External"))
    throw new InvalidDataException();
   foreach(var e in archive.Entries.Where(e=>e.FullName.EndsWith(".rels",StringComparison.OrdinalIgnoreCase))){
    var relationships=Xml(e.FullName);
    if(relationships.Descendants(rel+"Relationship").Any(r=>(string?)r.Attribute("TargetMode")=="External"&&!(((string?)r.Attribute("Type"))?.EndsWith("/hyperlink")??false)))
     throw new RequestValidationException("Documents with linked external objects are not supported. Embed ordinary images instead.");
   }
   _=Xml(type.Part);return(stem+extension,type.Mime);
  }catch(Exception e)when(e is InvalidDataException or XmlException or IOException or OverflowException or ArgumentException){
   throw new RequestValidationException("This Office document is damaged, encrypted or not a supported document package.");
  }
 }
}

