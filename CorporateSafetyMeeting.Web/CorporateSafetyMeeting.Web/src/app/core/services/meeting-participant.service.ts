import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { MeetingParticipant } from '../models/meeting-participant.model';
import { CreateMeetingParticipant } from '../models/create-meeting-participant.model';

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors: any;
  timestamp: string;
}

@Injectable({
  providedIn: 'root'
})
export class MeetingParticipantService {

  private apiUrl = `${environment.apiUrl}/MeetingParticipant`;

  constructor(private http: HttpClient) {}

  getAll(): Observable<ApiResponse<MeetingParticipant[]>> {
    return this.http.get<ApiResponse<MeetingParticipant[]>>(
      this.apiUrl
    );
  }

  getById(id: number): Observable<ApiResponse<MeetingParticipant>> {
    return this.http.get<ApiResponse<MeetingParticipant>>(
      `${this.apiUrl}/${id}`
    );
  }

  getByOccurrence(
    meetingOccurrenceId: number, includeRemoved = false
  ): Observable<ApiResponse<MeetingParticipant[]>> {

    return this.http.get<ApiResponse<MeetingParticipant[]>>(
      `${this.apiUrl}/occurrence/${meetingOccurrenceId}`, { params: { includeRemoved } }
    );
  }

  create(
    participant: CreateMeetingParticipant
  ): Observable<ApiResponse<MeetingParticipant>> {

    return this.http.post<ApiResponse<MeetingParticipant>>(
      this.apiUrl,
      participant
    );
  }

  update(
    id: number,
    participant: CreateMeetingParticipant
  ): Observable<ApiResponse<any>> {

    return this.http.put<ApiResponse<any>>(
      `${this.apiUrl}/${id}`,
      participant
    );
  }

  delete(id: number, deletedBy: number): Observable<ApiResponse<null>> {

    return this.http.delete<ApiResponse<null>>(
      `${this.apiUrl}/${id}`, { params: { deletedBy } }
    );
  }

  restore(id: number, modifiedBy: number): Observable<ApiResponse<MeetingParticipant>> {
    return this.http.post<ApiResponse<MeetingParticipant>>(`${this.apiUrl}/${id}/restore`, { modifiedBy });
  }
}
