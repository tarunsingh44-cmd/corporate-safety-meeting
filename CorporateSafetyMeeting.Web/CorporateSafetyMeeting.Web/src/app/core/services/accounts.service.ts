import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface EmployeeAccount {
  id: number; employeeId: number; employeeName: string; employeeCode: string; username: string;
  role: string; enabled: boolean; employeeActive: boolean; mustChangePassword: boolean; createdAt: string;
}
@Injectable({ providedIn: 'root' })
export class AccountsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/accounts`;
  list() { return this.http.get<ApiResponse<EmployeeAccount[]>>(this.url); }
  create(body: { employeeId: number; username: string; role: string; temporaryPassword: string }) {
    return this.http.post<ApiResponse<object>>(this.url, body);
  }
  update(id: number, role: string, enabled: boolean) {
    return this.http.put<ApiResponse<object>>(`${this.url}/${id}`, { role, enabled });
  }
  reset(id: number, temporaryPassword: string) {
    return this.http.post<ApiResponse<object>>(`${this.url}/${id}/reset-password`, { temporaryPassword });
  }
}
