import { TestBed } from '@angular/core/testing';

import { MeetingModeService } from './meeting-mode.service';

describe('MeetingModeService', () => {
  let service: MeetingModeService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MeetingModeService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
