import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { CreateMeetingSchedule, MeetingSchedule } from '../models/meeting-schedule.model';

@Injectable({ providedIn: 'root' })
export class MeetingScheduleService {
  private readonly apiUrl = `${environment.apiUrl}/MeetingSchedule`;

  constructor(private readonly http: HttpClient) {}

  getAll(includeInactive = false): Observable<ApiResponse<MeetingSchedule[]>> {
    return this.http.get<ApiResponse<MeetingSchedule[]>>(this.apiUrl, includeInactive ? { params: { includeInactive } } : {});
  }

  restore(id: number): Observable<ApiResponse<null>> {
    return this.http.post<ApiResponse<null>>(`${this.apiUrl}/${id}/restore`, {});
  }

  getById(id: number): Observable<ApiResponse<MeetingSchedule>> {
    return this.http.get<ApiResponse<MeetingSchedule>>(`${this.apiUrl}/${id}`);
  }

  create(request: CreateMeetingSchedule): Observable<ApiResponse<MeetingSchedule>> {
    return this.http.post<ApiResponse<MeetingSchedule>>(this.apiUrl, request);
  }

  update(id: number, request: CreateMeetingSchedule): Observable<ApiResponse<null>> {
    return this.http.put<ApiResponse<null>>(`${this.apiUrl}/${id}`, request);
  }

  deactivate(id: number): Observable<ApiResponse<null>> {
    return this.http.delete<ApiResponse<null>>(`${this.apiUrl}/${id}`);
  }
}
