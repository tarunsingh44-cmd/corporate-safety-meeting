import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { Subject } from 'rxjs';
import { ChatAlerts, AlertSummary, claimAlert } from './chat-alerts.service';
import { ChatAlertState } from '../../core/services/chat-alert-state';
import { AuthService } from '../../core/services/auth.service';
import { FacilityApi } from '../facilities/facility-api';
describe('Workspace chat alerts', () => {
  const user = signal<any>(null),
    events = new Subject<unknown>();
  let alerts: ChatAlerts,
    state: ChatAlertState,
    get: ReturnType<typeof vi.fn>,
    navigate: ReturnType<typeof vi.fn>;
  const frame = (cursor = 10, items: any[] = []): AlertSummary => ({
    employeeId: 2,
    cursor,
    unread: 2,
    channels: [
      { id: 1, name: 'Team', kind: 'Discussion', mode: 'Mentions', version: 0, unread: 2 },
    ],
    items,
  });
  const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    user.set(null);
    get = vi.fn().mockResolvedValue(frame());
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { user, clear: () => user.set(null) } },
        { provide: FacilityApi, useValue: { get, save: vi.fn().mockResolvedValue({}) } },
        { provide: Router, useValue: { url: '/dashboard', events, navigate } },
      ],
    });
    alerts = TestBed.inject(ChatAlerts);
    state = TestBed.inject(ChatAlertState);
    TestBed.tick();
    user.set({ employeeId: 2 });
    TestBed.tick();
    await flush();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('shows existing unread quietly and opens only the notified conversation', async () => {
    expect(state.unread()).toBe(2);
    expect(alerts.toasts()).toEqual([]);
    get.mockResolvedValue(frame(11, [{ channelId: 1, messageId: 11, channelName: 'Team' }]));
    await alerts.refresh();
    expect(get).toHaveBeenLastCalledWith('facility-chat/notifications?after=10');
    expect(alerts.toasts()).toHaveLength(1);
    alerts.open(alerts.toasts()[0]);
    expect(navigate).toHaveBeenCalledWith(['/chat'], { queryParams: { channel: 1 } });
    expect(alerts.toasts()).toHaveLength(0);
  });
  it('suppresses the visible conversation and rejects duplicate delivery across tabs', async () => {
    state.activeChannel.set(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    get.mockResolvedValue(frame(11, [{ channelId: 1, messageId: 11, channelName: 'Team' }]));
    await alerts.refresh();
    expect(alerts.toasts()).toHaveLength(0);
    state.activeChannel.set(null);
    await alerts.refresh();
    expect(alerts.toasts()).toHaveLength(1);
    await alerts.refresh();
    expect(alerts.toasts()).toHaveLength(0);
    expect(await claimAlert(2, 11)).toBe(false);
    expect(await claimAlert(3, 11)).toBe(true);
  });
  it('clears cached alerts on failure and does not replay old messages after reconnect', async () => {
    get.mockResolvedValue(frame(11, [{ channelId: 1, messageId: 11, channelName: 'Team' }]));
    await alerts.refresh();
    get.mockRejectedValue(new Error('Access changed'));
    await alerts.refresh();
    expect(state.available()).toBe(false);
    expect(state.unread()).toBe(0);
    expect(alerts.toasts()).toEqual([]);
    get.mockResolvedValue(frame(15));
    await alerts.refresh();
    expect(get).toHaveBeenLastCalledWith('facility-chat/notifications');
    expect(alerts.toasts()).toEqual([]);
  });
  it('ignores late responses from an old account and stops requests on guest routes', async () => {
    let finish!: (v: AlertSummary) => void;
    get.mockImplementation(() => new Promise<AlertSummary>((r) => (finish = r)));
    const pending = alerts.refresh();
    user.set(null);
    TestBed.tick();
    finish(frame(11, [{ channelId: 1, messageId: 11, channelName: 'Old team' }]));
    await pending;
    expect(state.unread()).toBe(0);
    expect(alerts.channels()).toEqual([]);
    expect(alerts.toasts()).toEqual([]);
    const calls = get.mock.calls.length;
    await alerts.refresh();
    expect(get).toHaveBeenCalledTimes(calls);
    events.next(new NavigationEnd(2, '/guest', '/guest'));
    await alerts.refresh();
    expect(get).toHaveBeenCalledTimes(calls);
  });
  it('requests browser permission only after opt-in and stores device choices by account', async () => {
    const permission = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal(
      'Notification',
      class {
        static permission = 'default';
        static requestPermission = permission;
      },
    );
    vi.stubGlobal('isSecureContext', true);
    expect(permission).not.toHaveBeenCalled();
    expect(alerts.desktop()).toBe(false);
    await alerts.toggleDesktop();
    expect(permission).toHaveBeenCalledOnce();
    expect(alerts.desktop()).toBe(false);
    expect(alerts.deviceStatus()).toContain('site settings');
    expect(localStorage.getItem('safetymeet.chat.device.2')).toContain('"desktop":false');
  });

  it('preserves sound across navigation and closes audio on sign-out', async () => {
    const close = vi.fn().mockResolvedValue(undefined),
      start = vi.fn(),
      resume = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        currentTime = 1;
        destination = {};
        close = close;
        resume = resume;
        createOscillator() {
          return { frequency: { value: 0 }, connect: vi.fn(), start, stop: vi.fn() };
        }
        createGain() {
          return {
            gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
            connect: vi.fn(),
          };
        }
      },
    );
    expect(start).not.toHaveBeenCalled();
    await alerts.toggleSound();
    expect(start).toHaveBeenCalledOnce();
    user.set({ employeeId: 2 });
    TestBed.tick();
    events.next(new NavigationEnd(3, '/chat', '/chat'));
    await flush();
    expect(alerts.sound()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    user.set(null);
    TestBed.tick();
    expect(close).toHaveBeenCalledOnce();
    expect(alerts.sound()).toBe(false);
  });
  it('discards notifications belonging to an account switched in another tab', async () => {
    get.mockResolvedValue({
      ...frame(11, [{ channelId: 1, messageId: 11, channelName: 'Other account' }]),
      employeeId: 3,
    });
    await alerts.refresh();
    expect(alerts.toasts()).toEqual([]);
    expect(alerts.channels()).toEqual([]);
    expect(state.unread()).toBe(0);
    expect(user()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
  it('uses generic browser notifications only after consent and closes them on sign-out', async () => {
    const close = vi.fn(),
      notifications: any[] = [];
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal(
      'Notification',
      class {
        static permission = 'granted';
        static requestPermission = vi.fn().mockResolvedValue('granted');
        close = close;
        constructor(title: string, options: any) {
          notifications.push({ title, options });
        }
      },
    );
    await alerts.toggleDesktop();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    get.mockResolvedValue(
      frame(11, [{ channelId: 1, messageId: 11, channelName: 'Private department' }]),
    );
    await alerts.refresh();
    expect(notifications).toHaveLength(1);
    expect(JSON.stringify(notifications)).not.toContain('Private department');
    user.set(null);
    TestBed.tick();
    expect(close).toHaveBeenCalledOnce();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
});
