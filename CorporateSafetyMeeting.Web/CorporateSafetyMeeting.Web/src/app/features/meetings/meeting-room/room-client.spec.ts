import { TestBed } from '@angular/core/testing';
import { RoomClient, ROOM_CONNECTION, RoomState } from './room-client';

const state: RoomState = { meetingOccurrenceId: 42, meetingTitle: 'Safety room', statusName: 'Active', canEnd: false,
  members: [{ employeeId: 31, employeeName: 'Employee', isYou: true }], firstJoinedOn: '2026-11-04T10:00:00', lastLeftOn: null,
  attendedMinutes: 0, visits: [{ joinedOn: '2026-11-04T10:00:00', leftOn: null, closeReason: null }] };
describe('Live meeting room connection', () => {
  let client: RoomClient; let handlers: Record<string, (...args: any[]) => any>;
  let connection: any; let create: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers(); handlers = {};
    connection = { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn().mockResolvedValue(undefined), invoke: vi.fn().mockResolvedValue(state),
      on: (name: string, callback: (...args: any[]) => any) => handlers[name] = callback,
      onreconnecting: (callback: () => void) => handlers['reconnecting'] = callback,
      onreconnected: (callback: () => void) => handlers['reconnected'] = callback,
      onclose: (callback: () => void) => handlers['close'] = callback };
    create = vi.fn(() => connection);
    TestBed.configureTestingModule({ providers: [RoomClient, { provide: ROOM_CONNECTION, useValue: create }] }); client = TestBed.inject(RoomClient);
  });
  afterEach(async () => { await client.disconnect(); vi.useRealTimers(); });
  it('joins once under repeated clicks and uses only the occurrence ID as identity input', async () => {
    await Promise.all([client.join(42), client.join(42)]);
    expect(create).toHaveBeenCalledTimes(1); expect(connection.invoke).toHaveBeenCalledWith('JoinMeeting', 42);
    expect(client.status()).toBe('joined'); expect(client.state()?.canEnd).toBe(false);
    await vi.advanceTimersByTimeAsync(15000); expect(connection.invoke).toHaveBeenCalledWith('Heartbeat');
  });
  it('stops heartbeats and clears membership after leaving', async () => {
    await client.join(42); await client.leave();
    expect(connection.invoke).toHaveBeenCalledWith('LeaveMeeting'); expect(connection.stop).toHaveBeenCalledTimes(1);
    expect(client.state()).toBeNull(); expect(client.status()).toBe('idle');
    const calls = connection.invoke.mock.calls.length; await vi.advanceTimersByTimeAsync(60000); expect(connection.invoke.mock.calls.length).toBe(calls);
  });
  it('rejoins after reconnect and replaces stale roster data', async () => {
    await client.join(42); handlers['reconnecting'](); expect(client.status()).toBe('reconnecting'); expect(client.state()).toBeNull();
    handlers['reconnected'](); await Promise.resolve(); await Promise.resolve();
    expect(connection.invoke.mock.calls.filter((call: any[]) => call[0] === 'JoinMeeting')).toHaveLength(2);
    expect(client.status()).toBe('joined');
  });
  it('removes controls and stops after meeting end or access removal', async () => {
    await client.join(42); handlers['RoomClosed']('AccessRemoved'); await Promise.resolve(); await Promise.resolve();
    expect(client.state()).toBeNull(); expect(client.status()).toBe('closed'); expect(client.message()).toContain('access has been removed');
    handlers['RoomUpdated'](state); expect(client.state()).toBeNull();
  });
  it('never joins after navigation destroys an in-progress connection', async () => {
    let finish!: () => void; connection.start.mockReturnValue(new Promise<void>(resolve => finish = resolve));
    const pending = client.join(42); await client.disconnect(); finish(); await pending;
    expect(connection.invoke).not.toHaveBeenCalled(); expect(connection.stop).toHaveBeenCalled();
  });
  it('closes media and shows meeting end when a heartbeat observes completion before the broadcast', async () => {
    await client.join(42);
    const reset = vi.fn(); client.mediaReset.subscribe(reset);
    connection.invoke.mockResolvedValue({ ...state, statusName: 'Completed', canEnd: false, members: [] });
    await vi.advanceTimersByTimeAsync(15000);
    expect(client.ended()).toBe(true); expect(client.message()).toContain('The meeting has ended');
    expect(client.error()).toBe(''); expect(client.status()).toBe('closed'); expect(client.state()).toBeNull();
    expect(reset).toHaveBeenCalled(); expect(connection.stop).toHaveBeenCalledTimes(1);
    const calls = connection.invoke.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30000); expect(connection.invoke.mock.calls.length).toBe(calls);
  });
  it('ignores a pending heartbeat rejection after the meeting-ended notification', async () => {
    await client.join(42);
    let reject!: (error: Error) => void;
    connection.invoke.mockReturnValue(new Promise((_resolve, fail) => reject = fail));
    await vi.advanceTimersByTimeAsync(15000);
    handlers['RoomClosed']('MeetingEnded');
    reject(new Error('Invocation canceled due to the connection being closed.'));
    await vi.advanceTimersByTimeAsync(0);
    expect(client.ended()).toBe(true); expect(client.message()).toContain('The meeting has ended');
    expect(client.error()).toBe(''); expect(client.status()).toBe('closed'); expect(client.state()).toBeNull();
  });
  it('handles rejected joins without showing stale participants or keeping a connection', async () => {
    connection.invoke.mockRejectedValue(new Error('Failed: HubException: Meeting resource not found.'));
    await client.join(42); expect(client.error()).toBe('Meeting resource not found.'); expect(client.status()).toBe('closed');
    expect(client.state()).toBeNull(); expect(connection.stop).toHaveBeenCalled();
  });
  it('times out an unanswered connection and allows a fresh join', async () => {
    connection.start.mockReturnValueOnce(new Promise(() => {}));
    const pending = client.join(42);
    await vi.advanceTimersByTimeAsync(20000); await pending;
    expect(client.status()).toBe('closed'); expect(client.state()).toBeNull();
    expect(client.error()).toContain('timed out'); expect(connection.invoke).not.toHaveBeenCalled();
    await client.join(42);
    expect(client.status()).toBe('joined'); expect(client.error()).toBe('');
  });
  it('times out a missing join reply and ignores a late server result', async () => {
    let reply!: (value: RoomState) => void;
    connection.invoke.mockReturnValueOnce(new Promise<RoomState>(resolve => reply = resolve));
    const pending = client.join(42);
    await vi.advanceTimersByTimeAsync(20000); await pending;
    expect(client.status()).toBe('closed'); expect(client.state()).toBeNull();
    reply(state); await vi.advanceTimersByTimeAsync(0);
    expect(client.status()).toBe('closed'); expect(client.state()).toBeNull();
    expect(connection.invoke.mock.calls.filter((call: any[]) => call[0] === 'Heartbeat')).toHaveLength(0);
  });
  it('keeps retry controls available even when connection shutdown stalls', async () => {
    connection.start.mockReturnValueOnce(new Promise(() => {}));
    connection.stop.mockReturnValueOnce(new Promise(() => {}));
    const pending = client.join(42);
    await vi.advanceTimersByTimeAsync(20000);
    expect(client.status()).toBe('closed'); expect(client.error()).toContain('timed out');
    await vi.advanceTimersByTimeAsync(5000); await pending;
    expect(vi.getTimerCount()).toBe(0);
    await client.join(42); expect(client.status()).toBe('joined');
  });
  it('cancels a pending connection without joining when its handshake arrives later', async () => {
    let finish!: () => void;
    connection.start.mockReturnValueOnce(new Promise<void>(resolve => finish = resolve));
    const pending = client.join(42); await client.cancelJoin();
    expect(client.status()).toBe('idle'); expect(client.message()).toContain('cancelled');
    finish(); await pending;
    expect(connection.invoke).not.toHaveBeenCalled(); expect(client.state()).toBeNull();
    expect(client.error()).toBe(''); expect(client.status()).toBe('idle');
  });
  it('times out a stalled room rejoin after transport recovery', async () => {
    await client.join(42); handlers['reconnecting']();
    connection.invoke.mockReturnValueOnce(new Promise(() => {})); handlers['reconnected']();
    await vi.advanceTimersByTimeAsync(20000);
    expect(client.status()).toBe('closed'); expect(client.error()).toContain('timed out');
    expect(client.state()).toBeNull();
  });
  it('ignores events for a different occurrence', async () => {
    await client.join(42); handlers['RoomUpdated']({ ...state, meetingOccurrenceId: 43, meetingTitle: 'Other room' });
    expect(client.state()?.meetingTitle).toBe('Safety room');
  });
});
