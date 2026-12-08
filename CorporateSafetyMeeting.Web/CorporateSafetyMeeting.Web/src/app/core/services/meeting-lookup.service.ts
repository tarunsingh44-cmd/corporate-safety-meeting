import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { EmployeeLookup, RecurrenceFrequency } from '../models/meeting-recurrence.model';
import { NamedMeetingLookup } from '../models/meeting-participant.model';

@Injectable({ providedIn: 'root' })
export class MeetingLookupService {
  private readonly apiUrl = `${environment.apiUrl}/MeetingLookup`;
  constructor(private readonly http: HttpClient) {}
  getRecurrenceFrequencies() {
    return this.http.get<ApiResponse<RecurrenceFrequency[]>>(`${this.apiUrl}/recurrence-frequencies`);
  }
  getEmployees() { return this.http.get<ApiResponse<EmployeeLookup[]>>(`${this.apiUrl}/employees`); }
  getParticipantRoles() { return this.http.get<ApiResponse<NamedMeetingLookup[]>>(`${this.apiUrl}/participant-roles`); }
  getInvitationStatuses() { return this.http.get<ApiResponse<NamedMeetingLookup[]>>(`${this.apiUrl}/invitation-statuses`); }
  getAttendanceStatuses() { return this.http.get<ApiResponse<NamedMeetingLookup[]>>(`${this.apiUrl}/attendance-statuses`); }
}
