import { localClock } from '../../../core/local-clock';
import { Component, DestroyRef, InjectionToken, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, finalize, map } from 'rxjs';
import { AttendanceReportService } from '../../../core/services/attendance-report.service';
import { AttendanceExportKind, AttendanceReport } from '../../../core/models/attendance-report.model';

export const ATTENDANCE_DOWNLOAD = new InjectionToken<(blob: Blob, name: string) => void>('Attendance CSV download', {
  providedIn: 'root', factory: () => (blob, name) => {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = name; document.body.append(link);
    try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
});

@Component({ selector: 'app-attendance-report', standalone: false, templateUrl: './attendance-report.html', styleUrl: './attendance-report.css' })
export class AttendanceReportPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(AttendanceReportService);
  private readonly destroy = inject(DestroyRef);
  private readonly saveFile = inject(ATTENDANCE_DOWNLOAD);
  private request?: Subscription;
  private exportRequest?: Subscription;
  private id: number | null = null;
  readonly report = signal<AttendanceReport | null>(null);
  readonly loading = signal(false);
  readonly exporting = signal<AttendanceExportKind | null>(null);
  readonly error = signal('');
  readonly exportError = signal('');
  readonly success = signal('');
  readonly search = signal('');
  readonly filter = signal('all');
  readonly people = computed(() => {
    const query = this.search().trim().toLocaleLowerCase();
    return (this.report()?.people ?? []).filter(p => (!query || `${p.employeeName} ${p.employeeCode}`.toLocaleLowerCase().includes(query)) &&
      (this.filter() === 'all' || this.filter() === 'reviewed' && p.reviewState === 'Reviewed' ||
      this.filter() === 'attention' && (p.duplicateRecords || p.openVisits > 0 || p.reviewState === 'Evidence changed') ||
      this.filter() === 'unreviewed' && p.reviewState !== 'Reviewed'));
  });
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params => {
      this.request?.unsubscribe(); this.exportRequest?.unsubscribe(); this.report.set(null);
      this.search.set(''); this.filter.set('all'); this.error.set(''); this.exportError.set(''); this.success.set('');
      const id = Number(params.get('id')); this.id = Number.isSafeInteger(id) && id > 0 ? id : null;
      if (this.id === null) { this.loading.set(false); this.error.set('Invalid meeting. Open the report from attendance review.'); return; }
      this.load();
    });
  }
  refresh(): void { if (this.id !== null && !this.loading() && !this.exporting()) this.load(); }
  private load(): void {
    this.request?.unsubscribe(); this.report.set(null); this.loading.set(true); this.error.set(''); this.exportError.set(''); this.success.set('');
    this.request = this.service.report(this.id!).pipe(map(response => {
      if (!response.success || !response.data || !Array.isArray(response.data.people)) throw new Error(response.message || 'Unable to load the attendance report.');
      return response.data;
    }), takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({ next: data => this.report.set(data), error: error => {
      this.error.set([401,403,404].includes(error.status) ? 'This meeting is unavailable or your access has changed.' : error.error?.message || error.message || 'Unable to load the report. Refresh to retry.');
    } });
  }
  download(kind: AttendanceExportKind): void {
    if (!this.report() || this.exporting() || this.loading() || this.id === null) return;
    const id = this.id;
    this.exporting.set(kind); this.exportError.set(''); this.success.set('');
    this.exportRequest = this.service.download(id, kind).pipe(map(response => {
      if (!response.body?.size || !/^text\/csv\b/i.test(response.headers.get('Content-Type') ?? '')) throw new Error('The server did not return a CSV file. Refresh and try again.');
      const header = response.headers.get('Content-Disposition') ?? '';
      const match = header.match(/filename="?(attendance-\d+-(?:meeting|personal)-(?:people|records|visits)-\d{8}-\d{6}\.csv)"?(?:;|$)/);
      return { blob: response.body, name: match?.[1] ?? `attendance-${id}-${kind}.csv` };
    }), takeUntilDestroyed(this.destroy), finalize(() => this.exporting.set(null))).subscribe({ next: file => {
      try { this.saveFile(file.blob, file.name); this.success.set('CSV download started. It contains a fresh snapshot of the people you may review.'); }
      catch { this.exportError.set('The browser could not start the download. Please try again.'); }
    }, error: error => {
      if ([401,403,404].includes(error.status)) { this.report.set(null); this.error.set('Your attendance access changed. Refresh before continuing.'); }
      else this.exportError.set(error.status ? 'Unable to download the CSV. Refresh and try again.' : error.message || 'Unable to download the CSV.');
    } });
  }
  clock(value: string | null): string { return localClock(value); }
  minutes(value: number | null): string { return value === null ? 'Unknown' : value === 0 ? 'Under 1 min' : `${value} min`; }
}
