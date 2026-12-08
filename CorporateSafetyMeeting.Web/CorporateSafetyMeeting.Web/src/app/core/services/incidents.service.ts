import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export type Involvement = 'Witness' | 'Involved';
export interface IncidentPerson { employeeId: number; employeeName: string; employeeCode: string; involvement: Involvement; }
export interface IncidentPersonOption { employeeId: number; employeeName: string; employeeCode: string; department: string | null; }
export interface IncidentRecord {
  incidentId: number; incidentNumber: string; title: string; incidentType: string; severity: string;
  occurredOn: string; location: string | null; description: string; immediateAction: string | null;
  reportedBy: number; reportedByName: string; reportedByCode: string; createdOn: string;
  meetingOccurrenceId: number | null; meetingCode: string | null; meetingStatus: string | null; meetingStart: string | null;
  people: IncidentPerson[];
  facilityId: number | null; facilityPath: string | null; status: IncidentStatus; outcome: string | null;
  closedOn: string | null; closedByName: string | null; modifiedOn: string | null; version: number;
  /** May correct the report (the reporter while Open; managers until closed) / change status and arrange the meeting. */
  canEdit: boolean; canManage: boolean;
  /** Only when a single incident is requested; newest first. */
  history?: IncidentHistoryEntry[] | null;
}
export type IncidentStatus = 'Open' | 'Under review' | 'Closed';
export interface IncidentHistoryEntry { id: number; action: string; note: string | null; changes: string[]; changedByName: string; changedOn: string; }
export interface IncidentOptions {
  incidentTypes: string[]; severities: string[]; people: IncidentPersonOption[];
  meetingModes: { id: number; name: string }[]; currentEmployeeId: number;
  canChooseReporter: boolean; canCreateMeeting: boolean; reviewMeetingTypeAvailable: boolean;
  statuses: IncidentStatus[]; facilities: { id: number; path: string }[]; defaultFacilityId: number | null;
  /** Facilities an organizer looks after; null for administrators (all). */
  managedFacilityIds: number[] | null;
}
export interface IncidentInput {
  title: string; incidentType: string; severity: string; occurredOn: string; location: string | null;
  description: string; immediateAction: string | null; reportedBy: number | null; witnessIds: number[]; involvedIds: number[];
  facilityId: number | null;
}
export type IncidentUpdate = Omit<IncidentInput, 'reportedBy'> & { version: number };
export interface IncidentMeetingInput {
  title: string; meetingModeId: number; date: string; startTime: string; endTime: string; timeZone: string;
  physicalLocation: string | null; hostEmployeeId: number; participantIds: number[];
}
export interface IncidentMeeting { meetingOccurrenceId: number; meetingCode: string; participantCount: number; }

@Injectable({ providedIn: 'root' })
export class IncidentsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/incidents`;
  options() { return this.http.get<ApiResponse<IncidentOptions>>(`${this.url}/options`); }
  list() { return this.http.get<ApiResponse<IncidentRecord[]>>(this.url); }
  get(id: number) { return this.http.get<ApiResponse<IncidentRecord>>(`${this.url}/${id}`); }
  create(body: IncidentInput) { return this.http.post<ApiResponse<IncidentRecord>>(this.url, body); }
  update(id: number, body: IncidentUpdate) { return this.http.put<ApiResponse<IncidentRecord>>(`${this.url}/${id}`, body); }
  changeStatus(id: number, status: IncidentStatus, note: string | null, version: number) {
    return this.http.post<ApiResponse<IncidentRecord>>(`${this.url}/${id}/status`, { status, note, version });
  }
  createMeeting(id: number, body: IncidentMeetingInput) { return this.http.post<ApiResponse<IncidentMeeting>>(`${this.url}/${id}/meeting`, body); }
}
