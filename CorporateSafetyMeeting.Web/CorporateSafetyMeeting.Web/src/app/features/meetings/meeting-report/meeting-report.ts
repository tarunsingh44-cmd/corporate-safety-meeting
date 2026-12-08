import { localClock } from '../../../core/local-clock';
import { Component, DestroyRef, InjectionToken, Injector, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Subscription, finalize, map } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { MeetingExport, MeetingReport } from '../../../core/models/meeting-report.model';
import { environment } from '../../../../environments/environment';

export const REPORT_DOWNLOAD = new InjectionToken<(blob: Blob, name: string) => void>('REPORT_DOWNLOAD', {
  providedIn: 'root', factory: () => (blob, name) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = name;
    document.body.appendChild(link); try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
});
export const REPORT_PRINT = new InjectionToken<() => void>('REPORT_PRINT', { providedIn: 'root', factory: () => () => window.print() });

@Component({ selector: 'app-meeting-report', standalone: false, templateUrl: './meeting-report.html', styleUrl: './meeting-report.css' })
export class MeetingReportPage implements OnInit {
  private readonly http = inject(HttpClient); private readonly route = inject(ActivatedRoute); private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector); private readonly save = inject(REPORT_DOWNLOAD); private readonly print = inject(REPORT_PRINT);
  private id: number | null = null; private request?: Subscription; private exportRequest?: Subscription;
  readonly report = signal<MeetingReport | null>(null); readonly loading = signal(false); readonly exporting = signal(false);
  readonly error = signal(''); readonly notice = signal('');
  readonly sections = [{ key: 'summary', label: 'Summary' }, { key: 'discussion', label: 'Discussion' }, { key: 'decision', label: 'Decisions' }, { key: 'conclusion', label: 'Conclusion' }] as const;
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(p => {
      this.request?.unsubscribe(); this.exportRequest?.unsubscribe(); this.report.set(null); this.error.set(''); this.notice.set('');
      const id = Number(p.get('id')); this.id = Number.isSafeInteger(id) && id > 0 ? id : null;
      if (this.id === null) { this.error.set('Invalid meeting. Open reports from meeting details.'); return; } this.refresh();
    });
  }
  refresh(print = false): void {
    if (!this.id || this.loading() || this.exporting()) return;
    const id = this.id; this.report.set(null); this.error.set(''); this.notice.set(''); this.loading.set(true);
    this.request = this.http.get<ApiResponse<MeetingReport>>(this.url()).pipe(map(r => {
      if (!r.success || !r.data) throw new Error(r.message || 'Unable to load the report.'); return r.data;
    }), takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({
      next: r => { this.report.set(r); if (print) afterNextRender(() => { if (this.id === id && this.report() === r) this.print(); }, { injector: this.injector }); },
      error: e => this.fail(e)
    });
  }
  download(kind: MeetingExport): void {
    if (!this.report() || this.loading() || this.exporting() || kind === 'minutes.html' && !this.report()?.minutes) return;
    const id = this.id; this.exporting.set(true); this.error.set(''); this.notice.set('');
    this.exportRequest = this.http.get(this.url() + '/' + kind, { responseType: 'blob', observe: 'response' }).pipe(map(r => {
      const type = r.headers.get('Content-Type') ?? '';
      if (!r.body?.size || !(kind === 'actions.csv' ? /^text\/csv\b/ : /^text\/html\b/).test(type)) throw new Error('The server did not return the requested file.');
      return { blob: r.body, name: 'meeting-' + id + '-' + kind };
    }), takeUntilDestroyed(this.destroy), finalize(() => this.exporting.set(false))).subscribe({
      next: f => { try { this.save(f.blob, f.name); this.notice.set('Download started with the latest saved data.'); } catch { this.error.set('Download could not start. Please try again.'); } },
      error: e => this.fail(e)
    });
  }
  private url(): string { return environment.apiUrl + '/MeetingReports/' + this.id; }
  private fail(e: { status?: number; message?: string }): void {
    if ([401,403,404].includes(e.status ?? 0)) { this.report.set(null); this.error.set('This report is unavailable or your access has changed. Refresh to continue.'); }
    else this.error.set(e.status ? 'Unable to load or download the report. Please retry.' : e.message || 'Unable to load the report.');
  }
  clock(value: string | null): string { return localClock(value); }
}
