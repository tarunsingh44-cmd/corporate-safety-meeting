import { Injectable, effect, inject, signal, untracked, OnDestroy } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ChatAlertState } from '../../core/services/chat-alert-state';
import { FacilityApi } from '../facilities/facility-api';
export interface AlertChannel {
  id: number;
  name: string;
  kind: string;
  mode: 'All' | 'Mentions' | 'Muted';
  version: number;
  unread: number;
}
export interface ChatAlert {
  channelId: number;
  messageId: number;
  channelName: string;
}
export interface AlertSummary {
  employeeId: number;
  cursor: number;
  unread: number;
  channels: AlertChannel[];
  items: ChatAlert[];
}
@Injectable({ providedIn: 'root' })
export class ChatAlerts implements OnDestroy {
  private api = inject(FacilityApi);
  private auth = inject(AuthService);
  private router = inject(Router);
  readonly state = inject(ChatAlertState);
  readonly channels = signal<AlertChannel[]>([]);
  readonly toasts = signal<ChatAlert[]>([]);
  readonly sound = signal(false);
  readonly desktop = signal(false);
  readonly deviceStatus = signal('');
  private employee = 0;
  private generation = 0;
  private cursor: number | undefined;
  private busy = false;
  private again = false;
  private timer?: ReturnType<typeof setInterval>;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private notifications: Notification[] = [];
  private audio?: AudioContext;
  private lastSuccess = 0;
  private refreshSubscription = this.state.refresh.subscribe(() => void this.refresh());
  private routeSubscription = this.router.events.subscribe((event) => {
    if (event instanceof NavigationEnd) {
      const user = this.auth.user();
      const id =
        user && !user.mustChangePassword && !event.urlAfterRedirects.startsWith('/guest')
          ? user.employeeId
          : 0;
      if (id !== this.employee) this.reset(id);
    }
  });
  private visibility = () => {
    if (document.visibilityState === 'visible') void this.refresh();
  };
  constructor() {
    document.addEventListener('visibilitychange', this.visibility);
    effect(() => {
      const user = this.auth.user();
      const guest = /^\/guest(?:[?#]|$)/.test(this.router.url);
      untracked(() => {
        const id = user && !user.mustChangePassword && !guest ? user.employeeId : 0;
        if (id !== this.employee) this.reset(id);
      });
    });
  }
  private key() {
    return 'safetymeet.chat.device.' + this.employee;
  }
  private reset(employee: number) {
    this.generation++;
    clearInterval(this.timer);
    this.clearAlerts();
    this.employee = employee;
    this.cursor = undefined;
    this.lastSuccess = 0;
    this.busy = false;
    this.again = false;
    this.state.unread.set(0);
    this.state.available.set(false);
    this.channels.set([]);
    this.sound.set(false);
    this.desktop.set(false);
    this.deviceStatus.set('');
    void this.audio?.close().catch(() => {});
    this.audio = undefined;
    if (!employee) return;
    try {
      const saved = JSON.parse(localStorage.getItem(this.key()) ?? '{}');
      this.sound.set(saved.sound === true);
      this.desktop.set(
        saved.desktop === true &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted',
      );
    } catch {}
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), 10000);
  }
  async refresh() {
    const employee = this.employee,
      generation = this.generation;
    if (!employee) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      const after =
        this.lastSuccess && Date.now() - this.lastSuccess < 60000 ? this.cursor : undefined;
      const result = await this.api.get<AlertSummary>(
        'facility-chat/notifications' + (after === undefined ? '' : '?after=' + after),
      );
      if (generation !== this.generation) return;
      if (result.employeeId !== employee) {
        this.reset(0);
        this.auth.clear();
        void this.router.navigate(['/login']);
        return;
      }
      this.cursor = result.cursor;
      this.lastSuccess = Date.now();
      this.channels.set(result.channels);
      this.state.unread.set(result.unread);
      this.state.available.set(true);
      this.clearAlerts();
      if (after !== undefined)
        for (const item of result.items.slice(0, 3)) {
          if (
            this.state.activeChannel() === item.channelId &&
            document.visibilityState === 'visible'
          )
            continue;
          if (await claimAlert(employee, item.messageId)) {
            if (generation !== this.generation) return;
            this.toasts.update((items) =>
              [item, ...items.filter((i) => i.channelId !== item.channelId)].slice(0, 3),
            );
            if (this.sound()) this.playSound();
            if (
              this.desktop() &&
              document.visibilityState === 'hidden' &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              try {
                const notification = new Notification('SafetyMeet chat', {
                  body: 'You have new chat activity. Open SafetyMeet to view it.',
                  tag: 'safetymeet-chat-' + employee,
                });
                notification.onclick = () => {
                  notification.close();
                  if (generation === this.generation) {
                    window.focus();
                    this.open(item);
                  }
                };
                this.notifications.push(notification);
              } catch {
                this.deviceStatus.set(
                  'Browser alerts are unavailable here. In-app alerts still work.',
                );
              }
            }
          }
        }
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.clearAlerts(), 12000);
    } catch {
      if (generation === this.generation) {
        this.clearAlerts();
        this.state.available.set(false);
        this.state.unread.set(0);
        this.channels.set([]);
        this.cursor = undefined;
        this.lastSuccess = 0;
      }
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        if (this.again) {
          this.again = false;
          void this.refresh();
        }
      }
    }
  }
  open(item: ChatAlert) {
    this.dismiss(item.channelId);
    void this.router.navigate(['/chat'], { queryParams: { channel: item.channelId } });
  }
  dismiss(channel: number) {
    this.toasts.update((items) => items.filter((i) => i.channelId !== channel));
  }
  private closeDesktop() {
    this.notifications.forEach((n) => n.close());
    this.notifications = [];
  }
  private clearAlerts() {
    this.toasts.set([]);
    clearTimeout(this.toastTimer);
    this.closeDesktop();
  }
  async preference(channel: AlertChannel, mode: string) {
    await this.api.save(
      'facility-chat/channels/' + channel.id + '/notification-preference',
      { mode, version: channel.version },
      'PUT',
    );
    this.dismiss(channel.id);
    await this.refresh();
  }
  private saveDevice() {
    try {
      localStorage.setItem(
        this.key(),
        JSON.stringify({ sound: this.sound(), desktop: this.desktop() }),
      );
    } catch {
      this.deviceStatus.set('This browser cannot save preferences; they apply until you sign out.');
    }
  }
  async toggleDesktop() {
    const generation = this.generation;
    if (this.desktop()) {
      this.desktop.set(false);
      this.closeDesktop();
      this.saveDevice();
      return;
    }
    if (typeof Notification === 'undefined' || !window.isSecureContext) {
      this.deviceStatus.set('Browser alerts need a supported browser on HTTPS or localhost.');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (generation !== this.generation) return;
      this.desktop.set(permission === 'granted');
      this.saveDevice();
      this.deviceStatus.set(
        permission === 'granted'
          ? 'Browser alerts enabled while SafetyMeet is open.'
          : 'Browser alerts are off. You can change permission in browser site settings.',
      );
    } catch {
      if (generation === this.generation)
        this.deviceStatus.set('Browser alerts could not be enabled. In-app alerts still work.');
    }
  }
  async toggleSound() {
    this.sound.update((v) => !v);
    this.saveDevice();
    if (this.sound()) {
      await this.prepareSound();
      this.playSound();
    }
  }
  private async prepareSound() {
    try {
      this.audio ??= new AudioContext();
      await this.audio.resume();
    } catch {
      this.deviceStatus.set('Sound is unavailable in this browser.');
    }
  }
  private playSound() {
    if (!this.audio || this.audio.state !== 'running') {
      this.deviceStatus.set(
        'To activate sound after reopening the app, turn sound off and on once.',
      );
      return;
    }
    const oscillator = this.audio.createOscillator(),
      gain = this.audio.createGain(),
      now = this.audio.currentTime;
    oscillator.frequency.value = 660;
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    oscillator.connect(gain);
    gain.connect(this.audio.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.17);
  }
  ngOnDestroy() {
    this.reset(0);
    this.refreshSubscription.unsubscribe();
    this.routeSubscription.unsubscribe();
    document.removeEventListener('visibilitychange', this.visibility);
  }
}
// A shared claim prevents two open tabs playing/announcing the same message. No message text is stored.
export async function claimAlert(employee: number, message: number): Promise<boolean> {
  const claim = () => {
    try {
      const key = 'safetymeet.chat.claims.' + employee,
        now = Date.now();
      const entries = JSON.parse(localStorage.getItem(key) ?? '[]') as [number, number][];
      const recent = entries.filter((x) => Array.isArray(x) && x[1] > now - 120000).slice(-60);
      if (recent.some((x) => x[0] === message)) return false;
      recent.push([message, now]);
      localStorage.setItem(key, JSON.stringify(recent));
      return true;
    } catch {
      return true;
    }
  };
  return navigator.locks
    ? navigator.locks.request('safetymeet.chat.alert.' + employee, () => claim())
    : claim();
}
