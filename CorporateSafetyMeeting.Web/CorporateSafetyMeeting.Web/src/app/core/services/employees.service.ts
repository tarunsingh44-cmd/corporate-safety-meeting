import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface EmployeeInput {
  primaryFacilityId?: number|null; facilityVersion?:number; keepPreviousFacility?:boolean;
  employeeName: string; employeeCode: string; email: string;
  phoneNumber: string | null; department: string | null; designation: string | null;
  plant: string | null; reportingManager: string | null;
}
export interface EmployeeRecord extends EmployeeInput {
  primaryFacilityPath?:string|null; facilityIds?:number[];
  employeeId: number; isActive: boolean; version: string; isOwner: boolean;
  accountId: number | null; username: string | null; accountRole: string | null;
  accountEnabled: boolean | null; mustChangePassword: boolean | null;
}
@Injectable({ providedIn: 'root' })
export class EmployeesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/employees`;
  list() { return this.http.get<ApiResponse<EmployeeRecord[]>>(this.url); }
  create(body: EmployeeInput) { return this.http.post<ApiResponse<EmployeeRecord>>(this.url, body); }
  update(id: number, body: EmployeeInput, version: string) { return this.http.put<ApiResponse<EmployeeRecord>>(`${this.url}/${id}`, { ...body, version }); }
  changeStatus(id: number, active: boolean, version: string) {
    return this.http.post<ApiResponse<EmployeeRecord>>(`${this.url}/${id}/${active ? 'restore' : 'archive'}`, { version });
  }
}
