import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface ActionInput { meetingOccurrenceId: number; meetingAgendaId: number | null; actionDescription: string; assignedToEmployeeId: number | null; targetDate: string | null; priorityId: number; }
export interface ActionItem extends ActionInput {
  meetingActionItemId: number; createdBy: number; createdOn: string | null; modifiedBy: number | null; modifiedOn: string | null;
  closedBy: number | null; closedOn: string | null; closedByName: string | null; isDeleted: string | null; actionItemStatusId: number;
  statusName: string; statusActive: boolean; priorityName: string; assignedToName: string | null; assignedToCode: string | null;
  agendaTitle: string | null; version: string;
}
export type ActionTransition = 'start' | 'complete' | 'cancel' | 'reopen';
export interface ActionView { item: ActionItem; canEdit: boolean; ownerEligible: boolean; isOverdue: boolean; allowedActions: ActionTransition[]; }
export interface ActionsPage {
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string; canManage: boolean; canCreate: boolean; message: string; asOfDate: string;
  items: ActionView[]; owners: { employeeId: number; employeeName: string; employeeCode: string }[];
  priorities: { priorityId: number; priorityName: string }[]; agenda: { meetingAgendaId: number; agendaTitle: string }[];
}
export interface ActionHistoryEntry { auditId: number; actionType: string; changedByName: string; changedOn: string | null; note: string | null; before: ActionItem | null; after: ActionItem | null; }
export interface ActionHistory { items: ActionHistoryEntry[]; nextBeforeId: number | null; }
@Injectable({ providedIn: 'root' })
export class MeetingActionsService {
  private readonly http = inject(HttpClient); private readonly url = environment.apiUrl + '/MeetingActionItem';
  get(id: number) { return this.http.get<ApiResponse<ActionsPage>>(this.url+'/occurrence/'+id); }
  create(body: ActionInput) { return this.http.post<ApiResponse<ActionView>>(this.url, body); }
  update(item: ActionItem, body: ActionInput) { return this.http.put<ApiResponse<ActionView>>(this.url+'/'+item.meetingActionItemId, { ...body, version: item.version }); }
  transition(item: ActionItem, action: ActionTransition, note: string) { return this.http.post<ApiResponse<ActionView>>(this.url+'/'+item.meetingActionItemId+'/transition', { version: item.version, action, note }); }
  history(id: number, beforeId?: number | null) { return this.http.get<ApiResponse<ActionHistory>>(this.url+'/'+id+'/history', { params: beforeId ? {beforeId} : {} }); }
}
