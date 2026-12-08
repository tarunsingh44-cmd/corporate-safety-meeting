import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../../core/models/api-response.model';
@Injectable({ providedIn: 'root' })
export class FacilityApi {
  private http = inject(HttpClient);
  async get<T>(path: string): Promise<T> {
    return this.unwrap(
      await firstValueFrom(this.http.get<ApiResponse<T>>(environment.apiUrl + '/' + path)),
    );
  }
  async save<T>(path: string, body: unknown, method = 'POST'): Promise<T> {
    return this.unwrap(
      await firstValueFrom(
        this.http.request<ApiResponse<T>>(method, environment.apiUrl + '/' + path, { body }),
      ),
    );
  }
  private unwrap<T>(r: ApiResponse<T>): T {
    if (!r.success) throw new Error(r.message || 'The request failed.');
    return r.data as T;
  }
  document(id: string) {
    return environment.apiUrl + '/facility-chat/documents/' + encodeURIComponent(id);
  }
  image(id: string) {
    return environment.apiUrl + '/facility-chat/images/' + encodeURIComponent(id);
  }
}
export function errorText(e: unknown): string {
  const r = e as { error?: { message?: string }; message?: string };
  return r.error?.message || r.message || 'Unable to complete this action. Please retry.';
}
