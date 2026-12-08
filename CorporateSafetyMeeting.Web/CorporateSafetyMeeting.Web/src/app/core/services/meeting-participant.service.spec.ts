import { TestBed } from '@angular/core/testing';

import { MeetingParticipantService } from './meeting-participant.service';

describe('MeetingParticipantService', () => {
  let service: MeetingParticipantService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MeetingParticipantService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
