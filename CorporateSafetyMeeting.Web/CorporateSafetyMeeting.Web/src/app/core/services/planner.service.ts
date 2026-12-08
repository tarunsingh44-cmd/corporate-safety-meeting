import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface PlanRepeat {
  recurrenceFrequencyId: number; repeatInterval: number; daysOfWeek: string | null; dayOfMonth: number | null;
  monthOfYear: number | null; recurrenceEndType: 'Occurrences' | 'Date' | 'Never'; endDate: string | null; totalOccurrences: number | null;
}
export interface PlanMeetingInput {
  title: string; meetingCodePrefix: string | null; meetingTypeId: number; meetingModeId: number;
  facilityId: number | null; facilityVersion: number | null; description: string | null;
  date: string; startTime: string; endTime: string; timeZone: string; physicalLocation: string | null;
  repeat: PlanRepeat | null; hostEmployeeId: number; participantIds: number[];
}
export interface PlannedMeeting { meetingOccurrenceId: number; meetingCode: string; scheduledStartDateTime: string; scheduledEndDateTime: string; }
export interface PlanMeetingResult {
  meetingSeriesId: number; meetingCodePrefix: string; timeZone: string; meetingCount: number; participantCount: number;
  rollingYear: boolean; first: PlannedMeeting; last: PlannedMeeting;
}
export interface SeriesPerson {
  employeeId: number; employeeName: string; employeeCode: string; participantRoleId: number; participantRoleName: string;
  isRequired: string; archived: boolean;
}
export interface SeriesPeople { meetingSeriesId: number; title: string; upcomingMeetings: number; people: SeriesPerson[]; }
export interface AddPeople { employeeIds: number[]; participantRoleId: number; isRequired: string; applyToUpcoming?: boolean; }
export interface AddPeopleResult { added: number; restored: number; alreadyListed: number; addedToList: number; meetingsUpdated: number; }

@Injectable({ providedIn: 'root' })
export class PlannerService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/planner`;
  plan(body: PlanMeetingInput) { return this.http.post<ApiResponse<PlanMeetingResult>>(`${this.url}/meetings`, body); }
  seriesPeople(seriesId: number) { return this.http.get<ApiResponse<SeriesPeople>>(`${this.url}/series/${seriesId}/people`); }
  addSeriesPeople(seriesId: number, body: AddPeople) { return this.http.post<ApiResponse<AddPeopleResult>>(`${this.url}/series/${seriesId}/people`, body); }
  removeSeriesPerson(seriesId: number, employeeId: number) { return this.http.delete<ApiResponse<boolean>>(`${this.url}/series/${seriesId}/people/${employeeId}`); }
  addMeetingPeople(occurrenceId: number, body: AddPeople) { return this.http.post<ApiResponse<AddPeopleResult>>(`${this.url}/meetings/${occurrenceId}/people`, body); }
}
