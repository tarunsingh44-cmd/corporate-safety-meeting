import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { ActionView } from './meeting-actions.service';

export type NoticeKind = 'ActionAssigned' | 'ActionOverdue' | 'MinutesApproved';
export interface WorkNotice {
  id: number; kind: NoticeKind; note: string | null; createdOn: string; readOn: string | null; meetingOccurrenceId: number;
  meetingActionItemId: number | null; meetingCode: string; meetingTitle: string; meetingStart: string; targetDate: string | null; fromName: string | null;
}
export interface MyActionItem { view: ActionView; meetingCode: string; meetingTitle: string; meetingStart: string; timeZone: string; }
export interface MyWorkPage { asOfDate: string; actions: MyActionItem[]; notices: WorkNotice[]; nextBeforeId: number | null; unreadNotices: number; }
export interface NoticePage { items: WorkNotice[]; nextBeforeId: number | null; }
export interface WorkCountValues { openActions: number; overdueActions: number; unreadNotices: number; unreadInbox: number; }

@Injectable({ providedIn: 'root' })
export class MyWorkService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/my-work`;
  page() { return this.http.get<ApiResponse<MyWorkPage>>(this.url); }
  notices(beforeId: number) { return this.http.get<ApiResponse<NoticePage>>(`${this.url}/notices`, { params: { beforeId } }); }
  read(id: number) { return this.http.post<ApiResponse<number>>(`${this.url}/notices/${id}/read`, {}); }
  readAll() { return this.http.post<ApiResponse<number>>(`${this.url}/notices/read-all`, {}); }
  counts() { return this.http.get<ApiResponse<WorkCountValues>>(`${this.url}/counts`); }
}

// Numbers for the navigation badges (open action items, new updates, unread inbox messages). Refreshed every
// minute while signed in and on navigation, so people no longer need to press Refresh to notice new work.
@Injectable({ providedIn: 'root' })
export class WorkCounts {
  private readonly api = inject(MyWorkService);
  readonly values = signal<WorkCountValues | null>(null);
  private timer?: ReturnType<typeof setInterval>;
  private pending = false;
  private last = 0;

  start(): void {
    if (this.timer) return;
    // Set the timer first: refresh() only runs while started, so the first count would otherwise wait a minute.
    this.timer = setInterval(() => this.refresh(true), 60_000);
    this.refresh(true);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined; this.values.set(null);
  }
  // Without force, at most one request every 15 seconds.
  refresh(force = false): void {
    if (!this.timer || this.pending || (!force && Date.now() - this.last < 15_000)) return;
    this.pending = true; this.last = Date.now();
    this.api.counts().subscribe({
      next: r => { this.pending = false; if (r.success && r.data) this.values.set(r.data); },
      error: () => { this.pending = false; },
    });
  }
}
