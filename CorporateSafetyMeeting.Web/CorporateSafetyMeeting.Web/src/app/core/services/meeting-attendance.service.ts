import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { AttendanceReview, AttendanceCorrection, AttendanceCorrectionRequest, AttendanceCorrectionHistoryPage } from '../models/attendance-review.model';

@Injectable({ providedIn: 'root' })
export class MeetingAttendanceService {
  private readonly http = inject(HttpClient);
  review(id: number) { return this.http.get<ApiResponse<AttendanceReview>>(`${environment.apiUrl}/MeetingAttendance/review/${id}`); }
  save(id: number, employee: number, body: AttendanceCorrectionRequest, withdraw: boolean) {
    const url = `${environment.apiUrl}/AttendanceCorrections/${id}/${employee}`;
    return withdraw ? this.http.post<ApiResponse<AttendanceCorrection>>(url + '/withdraw', body) : this.http.put<ApiResponse<AttendanceCorrection>>(url, body);
  }
  // Several people at once: a roll call during the meeting, or reviewed outcomes after it.
  rollCall(id: number, entries: { employeeId: number; status: string }[]) {
    return this.http.post<ApiResponse<{ marked: number; joinedOnline: number; alreadyClosed: number; needsReview: number }>>(`${environment.apiUrl}/attendance/${id}/roll-call`, { entries });
  }
  reviewMany(id: number, body: { reason: string; confirmed: boolean; entries: { employeeId: number; version: string | null; sourceToken: string; attendanceStatusId: number; durationMinutes: number | null }[] }) {
    return this.http.put<ApiResponse<number>>(`${environment.apiUrl}/attendance/${id}/review-many`, body);
  }
  history(id: number, employee: number, before?: number | null) {
    return this.http.get<ApiResponse<AttendanceCorrectionHistoryPage>>(`${environment.apiUrl}/AttendanceCorrections/${id}/${employee}/history${before ? '?beforeId=' + before : ''}`);
  }
}
