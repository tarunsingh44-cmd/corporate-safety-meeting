import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { MeetingOccurrence, MeetingLifecycleEvent, MeetingOverviewPage, MeetingOverviewQuery } from '../models/meeting-occurrence.model';
import { ApiResponse as CommonApiResponse } from '../models/api-response.model';
import { environment } from '../../../environments/environment';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors: any;
  timestamp: string;
}

@Injectable({
  providedIn: 'root'
})
export class MeetingOccurrenceService {

  private readonly apiUrl =
    `${environment.apiUrl}/MeetingOccurrence`;

  constructor(private http: HttpClient) {}

  generate(meetingSeriesId: number, meetingScheduleId: number, createdBy: number) {
    return this.http.post<CommonApiResponse<number>>(
      `${this.apiUrl}/generate/${meetingSeriesId}`, null,
      { params: { meetingScheduleId, createdBy } }
    );
  }

  getAll(): Observable<ApiResponse<MeetingOccurrence[]>> {
    return this.http.get<ApiResponse<MeetingOccurrence[]>>(
      this.apiUrl
    );
  }

  /** One page of the Overview; empty filters are left out of the request. */
  overview(query: MeetingOverviewQuery): Observable<CommonApiResponse<MeetingOverviewPage>> {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params[key] = value;
    return this.http.get<CommonApiResponse<MeetingOverviewPage>>(`${this.apiUrl}/overview`, { params });
  }

  getById(id: number): Observable<CommonApiResponse<MeetingOccurrence>> {
    return this.http.get<CommonApiResponse<MeetingOccurrence>>(
      `${this.apiUrl}/${id}`
    );
  }

  getHistory(id: number): Observable<CommonApiResponse<MeetingLifecycleEvent[]>> {
    return this.http.get<CommonApiResponse<MeetingLifecycleEvent[]>>(`${this.apiUrl}/${id}/history`);
  }

  startMeeting(meetingOccurrenceId: number): Observable<CommonApiResponse<null>> {
    return this.http.post<CommonApiResponse<null>>(
      `${this.apiUrl}/StartMeeting`,
      {
        meetingOccurrenceId
      }
    );
  }

  endMeeting(meetingOccurrenceId: number): Observable<CommonApiResponse<null>> {
    return this.http.post<CommonApiResponse<null>>(
      `${this.apiUrl}/EndMeeting`,
      {
        meetingOccurrenceId
      }
    );
  }

  cancelMeeting(
    meetingOccurrenceId: number,
    cancellationReason: string
  ): Observable<CommonApiResponse<null>> {

    return this.http.post<CommonApiResponse<null>>(
      `${this.apiUrl}/CancelMeeting`,
      {
        meetingOccurrenceId,
        cancellationReason
      }
    );
  }

  rescheduleMeeting(
    meetingOccurrenceId: number,
    scheduledStartDateTime: string,
    scheduledEndDateTime: string,
    physicalLocation?: string | null
  ): Observable<CommonApiResponse<null>> {

    return this.http.post<CommonApiResponse<null>>(
      `${this.apiUrl}/RescheduleMeeting`,
      {
        meetingOccurrenceId,
        scheduledStartDateTime,
        scheduledEndDateTime,
        physicalLocation
      }
    );
  }
}
