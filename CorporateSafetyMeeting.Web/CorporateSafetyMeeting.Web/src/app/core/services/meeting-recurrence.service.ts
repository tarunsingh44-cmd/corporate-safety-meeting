import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { CreateMeetingRecurrence, MeetingRecurrence } from '../models/meeting-recurrence.model';

@Injectable({ providedIn: 'root' })
export class MeetingRecurrenceService {
  private readonly apiUrl = `${environment.apiUrl}/MeetingRecurrence`;
  constructor(private readonly http: HttpClient) {}

  getAll() { return this.http.get<ApiResponse<MeetingRecurrence[]>>(this.apiUrl); }
  create(request: CreateMeetingRecurrence) {
    return this.http.post<ApiResponse<MeetingRecurrence>>(this.apiUrl, request);
  }
  update(id: number, request: CreateMeetingRecurrence) {
    return this.http.put<ApiResponse<null>>(`${this.apiUrl}/${id}`, request);
  }
  delete(id: number) { return this.http.delete<ApiResponse<null>>(`${this.apiUrl}/${id}`); }
}
