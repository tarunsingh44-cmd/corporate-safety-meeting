import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { MeetingRoom } from './meeting-room';
import { RoomClient } from './room-client';
import { MeetingMedia } from './meeting-media';

const base = '/api/MeetingOccurrence/';
const meeting = (statusName: string) => ({ meetingOccurrenceId: 42, meetingTitle: 'Toolbox talk', statusName });

// The lobby only: the room connection and media are replaced by stubs and the template is not rendered.
describe('MeetingRoom lobby', () => {
  let fixture: ComponentFixture<MeetingRoom>;
  let room: MeetingRoom;
  let http: HttpTestingController;
  let query = '';
  let stub: ReturnType<typeof roomStub>;
  const roomStub = () => ({
    status: signal('idle'), ended: signal(false), state: signal(null), error: signal(''), message: signal(''),
    disconnect: vi.fn().mockResolvedValue(undefined), join: vi.fn().mockResolvedValue(undefined),
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
      declarations: [MeetingRoom],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '42' })), snapshot: { queryParamMap: convertToParamMap(query ? { join: query } : {}) } } }],
    }).overrideComponent(MeetingRoom, { set: { template: '', providers: [{ provide: RoomClient, useFactory: () => (stub = roomStub()) }, { provide: MeetingMedia, useValue: {} }] } })
      .compileComponents();
    fixture = TestBed.createComponent(MeetingRoom); room = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController); fixture.detectChanges();
  });
  afterEach(() => { http.verify(); vi.useRealTimers(); });

  it('checks quietly while waiting for the host and enables Join once the meeting starts', () => {
    http.expectOne(base + '42').flush({ success: true, message: '', data: meeting('Scheduled') });
    expect(room.waiting()).toBe(true); expect(room.lobbyTitle()).toBe('Waiting for the host');
    vi.advanceTimersByTime(MeetingRoom.lobbyCheckMs);
    expect(room.loading()).toBe(false); // No loading message for a quiet check.
    http.expectOne(base + '42').flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    expect(room.meeting()?.statusName).toBe('Scheduled'); expect(room.error()).toBe('');
    vi.advanceTimersByTime(MeetingRoom.lobbyCheckMs);
    http.expectOne(base + '42').flush({ success: true, message: '', data: meeting('Active') });
    expect(room.waiting()).toBe(false); expect(room.lobbyTitle()).toBe('Ready to join?');
    vi.advanceTimersByTime(MeetingRoom.lobbyCheckMs * 3);
    http.expectNone(base + '42');
  });

  it('joins automatically when the host arrives from Start and join', async () => {
    TestBed.resetTestingModule(); query = '1';
    await TestBed.configureTestingModule({
      declarations: [MeetingRoom],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '42' })), snapshot: { queryParamMap: convertToParamMap({ join: '1' }) } } }],
    }).overrideComponent(MeetingRoom, { set: { template: '', providers: [{ provide: RoomClient, useFactory: () => (stub = roomStub()) }, { provide: MeetingMedia, useValue: {} }] } }).compileComponents();
    fixture = TestBed.createComponent(MeetingRoom); room = fixture.componentInstance; http = TestBed.inject(HttpTestingController); fixture.detectChanges();
    http.expectOne(base + '42').flush({ success: true, message: '', data: meeting('Active') });
    vi.advanceTimersByTime(1);
    expect(stub.join).toHaveBeenCalledWith(42);
    room.refresh(); http.expectOne(base + '42').flush({ success: true, message: '', data: meeting('Active') }); vi.advanceTimersByTime(1);
    expect(stub.join).toHaveBeenCalledTimes(1);
    query = '';
  });
  it('shows errors from a Refresh the user asked for', () => {
    http.expectOne(base + '42').flush({ success: true, message: '', data: meeting('Scheduled') });
    room.refresh();
    expect(room.loading()).toBe(true);
    http.expectOne(base + '42').flush({ message: 'Meeting resource not found.' }, { status: 404, statusText: 'Not Found' });
    expect(room.meeting()).toBeNull(); expect(room.error()).toBe('Meeting resource not found.');
  });
});
