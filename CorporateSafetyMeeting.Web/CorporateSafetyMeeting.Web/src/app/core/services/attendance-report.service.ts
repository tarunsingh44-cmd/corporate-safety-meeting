import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { AttendanceExportKind, AttendanceReport } from '../models/attendance-report.model';

@Injectable({ providedIn: 'root' })
export class AttendanceReportService {
  private readonly http = inject(HttpClient);
  report(id: number) { return this.http.get<ApiResponse<AttendanceReport>>(`${environment.apiUrl}/AttendanceReports/${id}`); }
  download(id: number, kind: AttendanceExportKind) {
    return this.http.get(`${environment.apiUrl}/AttendanceReports/${id}/${kind}.csv`, { responseType: 'blob', observe: 'response' });
  }
}
