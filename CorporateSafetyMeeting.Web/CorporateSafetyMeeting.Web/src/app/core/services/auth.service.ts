import { Injectable, inject, signal } from '@angular/core';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { Observable, finalize, map, of, shareReplay, switchMap, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';

export interface AuthUser {
  mustChangePassword?: boolean;
  username: string; employeeId: number; employeeName: string; employeeCode: string; role: string;
}
export interface AuthSession {
  setupRequired: boolean; setupAvailable: boolean; user: AuthUser | null; csrfToken: string;
}
export interface SetupAccount {
  setupKey: string; username: string; password: string; displayName: string; email: string; employeeCode?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Auth requests bypass the workspace interceptor to avoid recursion during session initialization.
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly base = `${environment.apiUrl}/auth`;
  readonly user = signal<AuthUser | null>(null);
  readonly session = signal<AuthSession | null>(null);
  canPlan(): boolean { return ["Administrator", "Organizer"].includes(this.user()?.role ?? "") && !this.user()?.mustChangePassword; }
  isAdministrator(): boolean { return this.user()?.role === "Administrator" && !this.user()?.mustChangePassword; }
  private pending?: Observable<AuthSession>;

  load(force = false): Observable<AuthSession> {
    if (this.pending) return this.pending;
    if (!force && this.session()) return of(this.session()!);
    this.pending = this.http.get<ApiResponse<AuthSession>>(`${this.base}/session`).pipe(
      map(response => this.data(response)), tap(session => { this.session.set(session); this.user.set(session.user); }),
      finalize(() => this.pending = undefined), shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.pending;
  }

  login(username: string, password: string): Observable<AuthUser> {
    return this.post<{ user: AuthUser; csrfToken: string }>('login', { username, password }).pipe(
      map(response => this.data(response)), tap(result => {
        this.user.set(result.user);
        this.session.set({ setupRequired: false, setupAvailable: false, ...result });
      }), map(result => result.user)
    );
  }

  setup(body: SetupAccount): Observable<ApiResponse<object>> {
    return this.post<object>('setup', body).pipe(tap(() => this.clear()));
  }

  logout(): Observable<ApiResponse<object>> {
    return this.post<object>('logout', {}).pipe(tap(() => this.clear()));
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiResponse<object>> {
    return this.post<object>('password', { currentPassword, newPassword }).pipe(tap(() => this.clear()));
  }

  clear(): void { this.user.set(null); this.session.set(null); }

  private post<T>(path: string, body: unknown): Observable<ApiResponse<T>> {
    return this.load().pipe(switchMap(session => this.http.post<ApiResponse<T>>(`${this.base}/${path}`, body,
      { headers: { 'X-CSRF-TOKEN': session.csrfToken } })));
  }

  private data<T>(response: ApiResponse<T>): T {
    if (!response.success || !response.data) throw new Error(response.message || 'Unable to load your session.');
    return response.data;
  }
}
