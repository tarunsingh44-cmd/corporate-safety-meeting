import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map, of, switchMap } from 'rxjs';
import { ApiResponse } from '../models/api-response.model';
import { environment } from '../../../environments/environment';
export interface InvitationSnapshot {meetingOccurrenceId:number;meetingCode:string;title:string;modeId:number;modeName:string;localStart:string;localEnd:string;timeZone:string;startUtc:string;endUtc:string;location:string|null;meetingLink:string|null;instructions:string;}
export interface InvitationPerson {participantId:number;employeeId:number;employeeName:string;employeeCode:string;eligible:boolean;response:string|null;respondedOn:string|null;publishedOn:string|null;readOn:string|null;}
export interface AutomaticReminder {id:number;invitationId:number;meetingOccurrenceId:number;revision:number;minutesBefore:number;dueOn:string;state:string;scheduledBy:number;createdOn:string;modifiedOn:string;modifiedBy:number;finishedOn:string|null;deliveredCount:number;result:string|null;version:string;}
export interface InvitationPage {meetingOccurrenceId:number;meetingCode:string;meetingTitle:string;statusName:string;canPublish:boolean;canRemind:boolean;message:string;invitationId:number|null;revision:number|null;snapshot:InvitationSnapshot|null;current:boolean;people:InvitationPerson[];automaticReminders:AutomaticReminder[];timeZone:string;}
export interface InvitationDraft {timeZone:string;instructions:string;participantIds:number[];}
export interface InvitationPreview {previewToken:string;snapshot:InvitationSnapshot;recipients:InvitationPerson[];}
export interface InboxMessage {id:number;meetingOccurrenceId:number;invitationId:number;revision:number;kind:string;note:string|null;createdOn:string;readOn:string|null;response:string;respondedOn:string|null;version:string;snapshot:InvitationSnapshot;meetingStatus:string;canRespond:boolean;responseMessage:string;}
export interface InboxPage {items:InboxMessage[];nextBeforeId:number|null;}
export const invitationData=<T>(r:ApiResponse<T>):T=>{if(!r.success||r.data==null)throw new Error(r.message||'Unable to load invitations.');return r.data;};
@Injectable({providedIn:'root'})
export class InvitationsService {
  private readonly http=inject(HttpClient);private readonly base=environment.apiUrl;
  page(id:number){return this.http.get<ApiResponse<InvitationPage>>(this.base+'/invitations/occurrence/'+id).pipe(map(invitationData));}
  preview(id:number,body:InvitationDraft){return this.http.post<ApiResponse<InvitationPreview>>(this.base+'/invitations/occurrence/'+id+'/preview',body).pipe(map(invitationData));}
  publish(id:number,body:InvitationDraft,previewToken:string){return this.http.post<ApiResponse<{invitationId:number;revision:number;published:number;alreadyPublished:number}>>(this.base+'/invitations/occurrence/'+id+'/publish',{...body,previewToken}).pipe(map(invitationData));}
  remind(id:number,invitationId:number){return this.http.post<ApiResponse<{published:number;skipped:number}>>(this.base+'/invitations/occurrence/'+id+'/remind',{invitationId}).pipe(map(invitationData));}
  scheduleReminder(id:number,invitationId:number,minutesBefore:number,version:string|null){return this.http.post<ApiResponse<AutomaticReminder>>(this.base+'/invitations/occurrence/'+id+'/automatic-reminders',{invitationId,minutesBefore,version}).pipe(map(invitationData));}
  cancelReminder(id:number,reminder:AutomaticReminder){return this.http.post<ApiResponse<AutomaticReminder>>(this.base+'/invitations/occurrence/'+id+'/automatic-reminders/'+reminder.id+'/cancel',{version:reminder.version}).pipe(map(invitationData));}
  inbox(beforeId?:number|null){return this.http.get<ApiResponse<InboxPage>>(this.base+'/inbox',{params:beforeId?{beforeId}:{}}).pipe(map(invitationData));}
  message(id:number){return this.http.get<ApiResponse<InboxMessage>>(this.base+'/inbox/'+id).pipe(map(invitationData));}
  open(id:number){return this.message(id).pipe(switchMap(m=>m.readOn?of(m):this.http.post<ApiResponse<boolean>>(this.base+'/inbox/'+id+'/read',{}).pipe(map(invitationData),switchMap(()=>this.message(id)))));}
  respond(m:InboxMessage,response:string){return this.http.post<ApiResponse<InboxMessage>>(this.base+'/inbox/'+m.id+'/respond',{version:m.version,response}).pipe(map(invitationData));}
}
