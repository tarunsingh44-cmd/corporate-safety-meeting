import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface AgendaInput {
  meetingOccurrenceId: number; sequenceNo: number; agendaTitle: string; agendaDescription: string | null;
  presenterEmployeeId: number | null; estimatedMinutes: number | null; remarks: string | null;
}
export interface AgendaItem extends AgendaInput {
  meetingAgendaId: number; version: string; agendaStatusId: number; statusName: string; statusActive: boolean;
  presenterName: string | null; presenterCode: string | null; presenterActive: boolean; isDeleted: 'N' | 'Y';
  deleteReason: string | null; deletedOn: string | null; createdOn: string | null; modifiedOn: string | null;
}
export interface AgendaPage {
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string; canEdit: boolean;
  canViewRemoved: boolean; readOnlyReason: string | null; scheduledMinutes: number; items: AgendaItem[];
  presenters: { employeeId: number; employeeName: string; employeeCode: string }[];
  canProgress:boolean; progressMessage:string; progressActions:Record<number,string[]>;
}
export interface AgendaProgressEvent {auditId:number;actionType:string;changedByName:string;changedOn:string|null;fromStatus:string|null;toStatus:string|null;note:string|null;}
export interface AgendaProgressHistory {items:AgendaProgressEvent[];nextBeforeId:number|null;}
@Injectable({ providedIn: 'root' })
export class MeetingAgendaService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/MeetingAgenda';
  get(id: number) { return this.http.get<ApiResponse<AgendaPage>>(`${this.url}/occurrence/${id}`); }
  create(body: AgendaInput) { return this.http.post<ApiResponse<AgendaItem>>(this.url, body); }
  update(item: AgendaItem, body: AgendaInput) { return this.http.put<ApiResponse<AgendaItem>>(`${this.url}/${item.meetingAgendaId}`, { ...body, version: item.version }); }
  remove(item: AgendaItem, reason: string) { return this.http.delete<ApiResponse<AgendaItem>>(`${this.url}/${item.meetingAgendaId}`, { body: { version: item.version, reason } }); }
  restore(item: AgendaItem) { return this.http.post<ApiResponse<AgendaItem>>(`${this.url}/${item.meetingAgendaId}/restore`, { version: item.version }); }
  progress(item:AgendaItem,action:string,note:string|null){return this.http.post<ApiResponse<AgendaItem>>(`${this.url}/${item.meetingAgendaId}/progress`,{version:item.version,action,note});}
  history(item:AgendaItem,beforeId?:number|null){return this.http.get<ApiResponse<AgendaProgressHistory>>(`${this.url}/${item.meetingAgendaId}/progress-history`,{params:beforeId?{beforeId}:{}});}
  reorder(id: number, items: AgendaItem[]) {
    return this.http.post<ApiResponse<null>>(`${this.url}/occurrence/${id}/reorder`, { items: items.map(({ meetingAgendaId, version }) => ({ meetingAgendaId, version })) });
  }
}
