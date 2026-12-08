import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WorkCounts } from './my-work.service';

describe('WorkCounts', () => {
  const counts = { openActions: 2, overdueActions: 1, unreadNotices: 3, unreadInbox: 0 };
  beforeEach(() => { vi.useFakeTimers(); TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }); });
  afterEach(() => { TestBed.inject(WorkCounts).stop(); TestBed.inject(HttpTestingController).verify(); vi.useRealTimers(); });

  it('loads the badge numbers as soon as it starts, then every minute, and not twice within 15 seconds', () => {
    const service = TestBed.inject(WorkCounts); const http = TestBed.inject(HttpTestingController);
    service.refresh(); http.expectNone('/api/my-work/counts'); // Not started yet.
    service.start();
    http.expectOne('/api/my-work/counts').flush({ success: true, message: '', data: counts });
    expect(service.values()).toEqual(counts);
    vi.advanceTimersByTime(5_000); service.refresh(); http.expectNone('/api/my-work/counts');
    vi.advanceTimersByTime(55_000); http.expectOne('/api/my-work/counts').flush({ success: true, message: '', data: { ...counts, unreadNotices: 0 } });
    expect(service.values()?.unreadNotices).toBe(0);
    service.stop(); expect(service.values()).toBeNull();
  });
});
