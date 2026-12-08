import { TestBed } from '@angular/core/testing';

import { MeetingSeriesService } from './meeting-series.service';

describe('MeetingSeriesService', () => {
  let service: MeetingSeriesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MeetingSeriesService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
