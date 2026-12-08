import { computed, signal } from '@angular/core';
import type { HubConnection } from '@microsoft/signalr';
export interface ChatActivityContext {
  channelId: number | null;
  employeeId: number;
  visible: boolean;
  canType: boolean;
}
interface ActivityFrame {
  channelId: number;
  available: boolean;
  viewerCount: number;
  people: { employeeId: number; employeeName: string; typingForMilliseconds: number }[];
}
type ActivityHub = Pick<HubConnection, 'state' | 'invoke' | 'on' | 'off'>;

export class ChatActivityClient {
  private hub?: ActivityHub;
  private wanted: number | null = null;
  private advertised: number | null | undefined;
  private syncing = false;
  private resync = false;
  private disposed = false;
  private generation = 0;
  private lastTyping = Number.NEGATIVE_INFINITY;
  private pulse?: ReturnType<typeof setInterval>;
  private idle?: ReturnType<typeof setTimeout>;
  private expiry?: ReturnType<typeof setTimeout>;
  private typingExpiry?: ReturnType<typeof setTimeout>;
  private clock = signal(Date.now());
  readonly snapshot = signal<
    | (Omit<ActivityFrame, 'people'> & {
        people: { employeeId: number; employeeName: string; typingUntil: number }[];
      })
    | null
  >(null);
  readonly viewers = computed(
    () => this.snapshot()?.people.filter((p) => p.employeeId !== this.context().employeeId) ?? [],
  );
  readonly typing = computed(() => this.viewers().filter((p) => p.typingUntil > this.clock()));
  readonly viewingLabel = computed(() => {
    const frame = this.snapshot();
    if (!frame) return 'Activity unavailable';
    const others = Math.max(0, frame.viewerCount - 1),
      names = this.viewers()
        .slice(0, 3)
        .map((p) => p.employeeName)
        .join(', ');
    return others === 0
      ? 'Only you have this chat open'
      : names +
          (others > 3 ? ' and ' + (others - 3) + ' more' : '') +
          ' · ' +
          others +
          ' ' +
          (others === 1 ? 'colleague here' : 'colleagues here');
  });
  readonly typingLabel = computed(() => {
    const people = this.typing(),
      names = people
        .slice(0, 3)
        .map((p) => p.employeeName)
        .join(', ');
    return !people.length
      ? ''
      : names +
          (people.length > 3 ? ' and others' : '') +
          (people.length === 1 ? ' is typing…' : ' are typing…');
  });
  constructor(private context: () => ChatActivityContext) {}
  private receive = (frame: ActivityFrame) => {
    const current = this.context();
    if (
      this.disposed ||
      this.hub?.state !== 'Connected' ||
      !current.visible ||
      frame.channelId !== current.channelId
    )
      return;
    if (!frame.available) {
      this.clearDisplay();
      return;
    }
    const now = Date.now();
    this.clock.set(now);
    this.snapshot.set({
      ...frame,
      people: frame.people.map((p) => ({
        ...p,
        typingUntil: now + Math.max(0, Math.min(6000, p.typingForMilliseconds)),
      })),
    });
    clearTimeout(this.expiry);
    this.expiry = setTimeout(() => this.clearDisplay(), 22000);
    this.expireTyping();
  };
  private expireTyping() {
    clearTimeout(this.typingExpiry);
    const now = Date.now();
    this.clock.set(now);
    const times =
      this.snapshot()
        ?.people.map((p) => p.typingUntil)
        .filter((t) => t > now) ?? [];
    if (times.length)
      this.typingExpiry = setTimeout(
        () => this.expireTyping(),
        Math.max(1, Math.min(...times) - now),
      );
  }
  private visibility = () => {
    if (!this.context().visible) this.stopTyping();
    void this.sync(true);
  };
  private pageHide = () => {
    this.stopTyping();
    this.clearDisplay();
    void this.hub?.invoke('ViewChannel', null).catch(() => {});
  };
  attach(hub: ActivityHub) {
    this.hub = hub;
    hub.on('ActivityChanged', this.receive);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pagehide', this.pageHide);
    this.pulse = setInterval(() => void this.sync(true), 10000);
  }
  private clearDisplay() {
    this.snapshot.set(null);
    clearTimeout(this.expiry);
    clearTimeout(this.typingExpiry);
  }
  reset() {
    this.stopTyping();
    this.advertised = undefined;
    this.clearDisplay();
  }
  async sync(force = false) {
    if (this.disposed) return;
    const current = this.context(),
      desired = current.visible ? current.channelId : null;
    if (desired !== this.wanted) {
      this.stopTyping();
      this.wanted = desired;
      this.clearDisplay();
    }
    if (!this.hub || this.hub.state !== 'Connected') {
      this.reset();
      return;
    }
    if (this.syncing) {
      this.resync = true;
      return;
    }
    this.syncing = true;
    try {
      if (this.advertised !== desired || force) {
        await this.hub.invoke('ViewChannel', desired);
        this.advertised = desired;
      }
    } catch {
      this.advertised = undefined;
      this.clearDisplay();
    } finally {
      this.syncing = false;
      if (this.resync && !this.disposed) {
        this.resync = false;
        void this.sync(true);
      }
    }
  }
  input(hasText: boolean) {
    const current = this.context();
    if (!hasText || !current.canType || !current.visible) {
      this.stopTyping();
      return;
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stopTyping(), 3000);
    if (Date.now() - this.lastTyping < 2000) return;
    this.lastTyping = Date.now();
    const id = current.channelId,
      generation = this.generation;
    void this.sync().then(() => {
      const now = this.context();
      if (
        !this.disposed &&
        id &&
        this.advertised === id &&
        now.channelId === id &&
        now.visible &&
        now.canType &&
        generation === this.generation &&
        this.hub?.state === 'Connected'
      )
        void this.hub.invoke('SetTyping', id, true).catch(() => {});
    });
  }
  stopTyping() {
    this.generation++;
    clearTimeout(this.idle);
    this.lastTyping = Number.NEGATIVE_INFINITY;
    if (this.advertised && this.hub?.state === 'Connected')
      void this.hub.invoke('SetTyping', this.advertised, false).catch(() => {});
  }
  destroy() {
    this.stopTyping();
    this.disposed = true;
    this.clearDisplay();
    clearInterval(this.pulse);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('pagehide', this.pageHide);
    this.hub?.off('ActivityChanged', this.receive);
    if (this.hub?.state === 'Connected') void this.hub.invoke('ViewChannel', null).catch(() => {});
  }
}
