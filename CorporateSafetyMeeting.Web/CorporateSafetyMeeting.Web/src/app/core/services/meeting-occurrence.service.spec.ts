import { TestBed } from '@angular/core/testing';

import { MeetingOccurrenceService } from './meeting-occurrence.service';

describe('MeetingOccurrenceService', () => {
  let service: MeetingOccurrenceService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MeetingOccurrenceService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
