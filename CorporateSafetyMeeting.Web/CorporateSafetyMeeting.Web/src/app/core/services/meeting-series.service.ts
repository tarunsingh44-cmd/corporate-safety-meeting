import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { MeetingSeries } from '../models/meeting-series.model';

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
export class MeetingSeriesService {

  private apiUrl = `${environment.apiUrl}/MeetingSeries`;

  constructor(private http: HttpClient) {}

  getAll(includeInactive = false): Observable<ApiResponse<MeetingSeries[]>> {
    return this.http.get<ApiResponse<MeetingSeries[]>>(this.apiUrl, includeInactive ? { params: { includeInactive } } : {});
  }

  restore(id: number): Observable<ApiResponse<null>> {
    return this.http.post<ApiResponse<null>>(`${this.apiUrl}/${id}/restore`, {});
  }

  getById(id: number): Observable<ApiResponse<MeetingSeries>> {
    return this.http.get<ApiResponse<MeetingSeries>>(
      `${this.apiUrl}/${id}`
    );
  }

  create(
    meetingSeries: Partial<MeetingSeries>
  ): Observable<ApiResponse<MeetingSeries>> {
    return this.http.post<ApiResponse<MeetingSeries>>(
      this.apiUrl,
      meetingSeries
    );
  }

  update(
    id: number,
    meetingSeries: Partial<MeetingSeries>
  ): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(
      `${this.apiUrl}/${id}`,
      meetingSeries
    );
  }

  delete(id: number): Observable<ApiResponse<any>> {
    return this.http.delete<ApiResponse<any>>(
      `${this.apiUrl}/${id}`
    );
  }
}