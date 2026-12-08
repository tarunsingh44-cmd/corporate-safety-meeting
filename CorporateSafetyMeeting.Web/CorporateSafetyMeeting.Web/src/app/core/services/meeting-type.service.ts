import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { MeetingType } from '../models/meeting-type.model';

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
export class MeetingTypeService {

  private apiUrl = `${environment.apiUrl}/MeetingType`;

  constructor(private http: HttpClient) {}

  getAll(): Observable<ApiResponse<MeetingType[]>> {
    return this.http.get<ApiResponse<MeetingType[]>>(
      this.apiUrl
    );
  }

  getById(id: number): Observable<ApiResponse<MeetingType>> {
    return this.http.get<ApiResponse<MeetingType>>(
      `${this.apiUrl}/${id}`
    );
  }
}