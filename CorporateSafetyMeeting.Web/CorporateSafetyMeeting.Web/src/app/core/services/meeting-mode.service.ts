import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { MeetingMode } from '../models/meeting-mode.model';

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
export class MeetingModeService {

  private apiUrl = `${environment.apiUrl}/MeetingModeMaster`;

  constructor(private http: HttpClient) {}

  getAll(): Observable<ApiResponse<MeetingMode[]>> {
    return this.http.get<ApiResponse<MeetingMode[]>>(
      this.apiUrl
    );
  }

  getById(id: number): Observable<ApiResponse<MeetingMode>> {
    return this.http.get<ApiResponse<MeetingMode>>(
      `${this.apiUrl}/${id}`
    );
  }
}