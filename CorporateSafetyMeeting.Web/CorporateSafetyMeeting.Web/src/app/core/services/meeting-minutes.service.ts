import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface MinutesInput {
  meetingOccurrenceId: number; summary: string | null; discussion: string | null; decision: string | null; conclusion: string | null;
}
export interface MinutesSnapshot extends MinutesInput {
  meetingMinutesId: number; preparedBy: number | null; preparedOn: string | null; approvedBy: number | null;
  approvedOn: string | null; versionNo: number | null; isFinal: 'N' | 'Y' | null; createdOn: string | null;
}
export interface MinutesRecord extends MinutesSnapshot { preparedByName: string | null; approvedByName: string | null; version: string; }
export interface MinutesPage {
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string;
  canManage: boolean; canEdit: boolean; canFinalize: boolean; canReopen: boolean; message: string; minutes: MinutesRecord | null;
}
export interface MinutesHistoryEntry { auditId: number; actionType: string; changedByName: string; changedOn: string | null; remarks: string | null; revisionNo: number | null; }
export interface MinutesHistoryPage { items: MinutesHistoryEntry[]; nextBeforeId: number | null; }
export interface MinutesRevision { event: MinutesHistoryEntry; before: MinutesSnapshot | null; after: MinutesSnapshot | null; }
@Injectable({ providedIn: 'root' })
export class MeetingMinutesService {
  private readonly http = inject(HttpClient); private readonly url = environment.apiUrl + '/MeetingMinutes';
  get(id: number) { return this.http.get<ApiResponse<MinutesPage>>(`${this.url}/occurrence/${id}`); }
  create(body: MinutesInput) { return this.http.post<ApiResponse<MinutesRecord>>(this.url, body); }
  update(item: MinutesRecord, body: MinutesInput) { return this.http.put<ApiResponse<MinutesRecord>>(`${this.url}/${item.meetingMinutesId}`, { ...body, version: item.version }); }
  finalize(item: MinutesRecord) { return this.http.post<ApiResponse<MinutesRecord>>(`${this.url}/${item.meetingMinutesId}/finalize`, { version: item.version }); }
  reopen(item: MinutesRecord, reason: string) { return this.http.post<ApiResponse<MinutesRecord>>(`${this.url}/${item.meetingMinutesId}/reopen`, { version: item.version, reason }); }
  history(id: number, beforeId?: number | null) { return this.http.get<ApiResponse<MinutesHistoryPage>>(`${this.url}/occurrence/${id}/history`, { params: beforeId ? { beforeId } : {} }); }
  revision(id: number) { return this.http.get<ApiResponse<MinutesRevision>>(`${this.url}/history/${id}`); }
}
