import {attendanceCorrectionsFixture} from './attendance-corrections-fixture.mjs';
export async function attendanceReportFixture(context){
  const {sql}=context,f=await attendanceCorrectionsFixture(context,8600);
  sql(`INSERT INTO "Employees" ("EmployeeId","EmployeeName","EmployeeCode","Email","IsDeleted") OVERRIDING SYSTEM VALUE VALUES
    (8604,'Noah Singh','REPORT8604','noah@example.invalid','N'),(8605,'Daniel Thomas','REPORT8605','daniel@example.invalid','N'),(8606,'Former attendee','REPORT8606','former@example.invalid','N')`);
  for(const employeeId of [8604,8605,8606])f.ok(await f.owner.request('MeetingParticipant',{meetingOccurrenceId:f.id,employeeId,participantRoleId:92,invitationStatusId:101,isRequired:'Y'}));
  sql(`INSERT INTO "MeetingAttendance" ("MeetingOccurrenceId","EmployeeId","AttendanceStatusId","DurationMinutes","Remarks") VALUES
    (${f.id},8605,114,8,'Private legacy note'),(${f.id},8605,112,NULL,'Private legacy note'),(${f.id},8606,111,NULL,'Private legacy note');
    UPDATE "MeetingParticipant" SET "IsDeleted"='Y' WHERE "MeetingOccurrenceId"=${f.id} AND "EmployeeId"=8606;
    UPDATE "Employees" SET "IsDeleted"='Y' WHERE "EmployeeId"=8606;`);
  const review=f.ok(await f.owner.request('MeetingAttendance/review/'+f.id));
  for(const [employeeId,attendanceStatusId,durationMinutes] of [[8602,111,4],[8603,115,null]]){
    const p=review.people.find(p=>p.employeeId===employeeId);
    f.ok(await f.owner.request(`AttendanceCorrections/${f.id}/${employeeId}`,{version:null,sourceToken:p.sourceToken,reason:employeeId===8602?'Confirmed both room visits.':'Confirmed excused absence.',confirmed:true,attendanceStatusId,durationMinutes},'PUT'));
  }
  return f;
}
