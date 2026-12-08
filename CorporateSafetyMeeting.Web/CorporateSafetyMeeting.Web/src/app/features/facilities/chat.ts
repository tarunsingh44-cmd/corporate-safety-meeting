import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ChatAlertState } from '../../core/services/chat-alert-state';
import { ChatActivityClient } from './chat-activity';
import { MessageAction } from './chat-message';
import { Component, OnInit, OnDestroy, signal, computed, inject, effect } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { FacilityApi, errorText } from './facility-api';
import {
  Channel,
  Channels,
  Conversation,
  ChatMessage,
  ChatAttachment,
  Audience,
  Notice,
  Moderation,
  Report,
  Restriction,
} from './facility-models';
import { AuthService } from '../../core/services/auth.service';
@Component({
  selector: 'app-facility-chat',
  standalone: false,
  templateUrl: './chat.html',
  styleUrl: './chat.css',
})
export class FacilityChat implements OnInit, OnDestroy {
  private api = inject(FacilityApi);
  private route = inject(ActivatedRoute);
  private routeSubscription?: Subscription;
  private alertState = inject(ChatAlertState);
  private alertView = effect(() =>
    this.alertState.activeChannel.set(
      !this.showNotices() && this.conversation() ? this.selected() : null,
    ),
  );
  readonly auth = inject(AuthService);
  readonly liveActivity = new ChatActivityClient(() => ({
    channelId:
      this.conversation()?.channel.id === this.selected() && this.can('read')
        ? this.selected()
        : null,
    employeeId: this.employee(),
    visible: document.visibilityState !== 'hidden' && !this.showNotices(),
    canType:
      !this.busy() &&
      !this.pending() &&
      (this.canCompose() || (!!this.editing() && !!this.can('editOwn'))),
  }));
  toggleNotices() {
    this.showNotices.update((v) => !v);
    void this.liveActivity.sync(true);
  }
  composerChanged(value: string) {
    this.body = value;
    this.liveActivity.input(!!value.trim());
  }
  private hub?: HubConnection;
  private timer?: ReturnType<typeof setInterval>;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private sequence = 0;
  private refreshing = false;
  private refreshAgain = false;
  readonly channels = signal<Channel[]>([]);
  readonly employee = signal(0);
  readonly selected = signal<number | null>(null);
  readonly conversation = signal<Conversation | null>(null);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly status = signal('Connecting…');
  readonly notice = signal('');
  readonly notices = signal<Notice[]>([]);
  readonly showNotices = signal(false);
  readonly moderation = signal<Moderation | null>(null);
  readonly showTools = signal(false);
  readonly showGroups = signal(false);
  groupEditorId: number | null = null;
  editGroups(id: number | null = null) {
    this.groupEditorId = id;
    this.showGroups.set(true);
  }
  async groupChanged() {
    await this.refresh();
  }
  async openGroup(id: number) {
    this.showGroups.set(false);
    await this.refresh();
    await this.select(id);
  }
  readonly channelSearch = signal('');
  readonly channelGroups = computed(() => {
    const groups = new Map<string, Channel[]>();
    for (const c of this.channels().filter((c) =>
      (c.name + ' ' + c.facilityPath).toLowerCase().includes(this.channelSearch().toLowerCase()),
    )) {
      const k =
        c.kind === 'Direct'
          ? 'Direct messages'
          : c.kind === 'Group'
            ? 'Private groups'
            : c.facilityPath;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    return [...groups].map(([name, channels]) => ({ name, channels }));
  });
  readonly noticeCount = computed(
    () =>
      this.notices().filter((n) => !n.seenOn || (n.requiresAcknowledgement && !n.acknowledgedOn))
        .length,
  );
  readonly files = signal<ChatAttachment[]>([]);
  readonly uploadStatus = signal('');
  readonly reply = signal<ChatMessage | null>(null);
  readonly editing = signal<ChatMessage | null>(null);
  readonly audience = signal<Audience | null>(null);
  readonly thread = signal<number | null>(null);
  readonly older = signal(false);
  readonly activity = signal(false);
  readonly pending = signal<Record<string, unknown> | null>(null);
  readonly action = signal<{
    kind: string;
    message?: ChatMessage;
    report?: Report;
    restriction?: Restriction;
  } | null>(null);
  readonly emojis = ['👍', '✅', '❤️', '👀'];
  body = '';
  query = '';
  mentionId: number | null = null;
  mentionIds: number[] = [];
  mentionEveryone = false;
  requiresAcknowledgement = false;
  directEmployee: number | null = null;
  restrictEmployee: number | null = null;
  restrictKind = 'ReadOnly';
  restrictExpiry = '';
  reason = '';
  removeReported = false;
  can(p: string) {
    return (
      this.conversation()?.permissions.includes('read') &&
      this.conversation()?.permissions.includes(p)
    );
  }
  canCompose() {
    return this.can(
      this.reply()
        ? 'reply'
        : this.conversation()?.channel.kind === 'Announcements'
          ? 'publish'
          : 'send',
    );
  }
  needsAudience() {
    return (
      !this.editing() &&
      (this.mentionEveryone ||
        (this.conversation()?.channel.kind === 'Announcements' && !this.reply()))
    );
  }
  image(id: string) {
    return this.api.image(id);
  }
  memberName(id: number) {
    return (
      this.conversation()?.members.find((p) => p.employeeId === id)?.employeeName ?? 'Colleague'
    );
  }
  async ngOnInit() {
    await this.refresh();
    if (this.destroyed) return;
    this.routeSubscription = this.route.queryParamMap.subscribe((params) => {
      const id = Number(params.get('channel'));
      if (Number.isSafeInteger(id) && id > 0 && id !== this.selected()) {
        if (this.channels().some((c) => c.id === id)) void this.select(id);
        else this.notice.set('This conversation is unavailable or your access changed.');
      }
    });
    this.hub = new HubConnectionBuilder()
      .withUrl('/facilityChatHub')
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.None)
      .build();
    this.liveActivity.attach(this.hub);
    this.hub.on('AccessChanged', () => {
      this.liveActivity.reset();
      this.scheduleRefresh();
    });
    this.hub.on('ChatChanged', () => this.scheduleRefresh());
    this.hub.onreconnecting(() => {
      this.liveActivity.reset();
      this.status.set('Reconnecting…');
    });
    this.hub.onreconnected(() => {
      this.status.set('Live');
      void this.liveActivity.sync(true);
      this.scheduleRefresh();
    });
    this.hub.onclose(() => {
      this.liveActivity.reset();
      if (!this.destroyed) this.status.set('Live updates paused · refreshing every 15 seconds');
    });
    await this.connect();
    this.timer = setInterval(() => {
      if (!this.destroyed) {
        void this.refresh();
        if (this.hub?.state === 'Disconnected') void this.connect();
      }
    }, 15000);
  }
  private async connect() {
    try {
      await this.hub?.start();
      if (!this.destroyed) {
        this.status.set('Live');
        void this.liveActivity.sync(true);
      } else await this.hub?.stop();
    } catch {
      if (!this.destroyed) this.status.set('Live updates paused · refreshing every 15 seconds');
    }
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.routeSubscription?.unsubscribe();
    this.alertState.activeChannel.set(null);
    this.sequence++;
    clearInterval(this.timer);
    clearTimeout(this.refreshTimer);
    this.liveActivity.destroy();
    void this.hub?.stop();
  }
  private scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => void this.refresh(), 150);
  }
  async refresh() {
    if (this.destroyed) return;
    if (this.refreshing) {
      this.refreshAgain = true;
      return;
    }
    this.refreshing = true;
    try {
      const [list, notices] = await Promise.all([
        this.api.get<Channels>('facility-chat/channels'),
        this.api.get<Notice[]>('facility-chat/notices'),
      ]);
      if (this.destroyed) return;
      this.employee.set(list.employeeId);
      this.channels.set(list.channels);
      this.alertState.refresh.next();
      this.notices.set(notices);
      if (this.selected() && !list.channels.some((c) => c.id === this.selected())) {
        this.clearSelection();
        this.notice.set('Your access changed. Choose an available channel.');
      }
      if (this.selected()) {
        if (this.older()) {
          this.activity.set(true);
          const c = list.channels.find((c) => c.id === this.selected())!;
          this.reconcileRights(c.permissions);
          this.conversation.update((v) =>
            v ? { ...v, permissions: c.permissions, restriction: c.restriction } : v,
          );
        } else await this.loadMessages(false);
      }
    } catch (e) {
      if (!this.destroyed) {
        this.error.set(errorText(e));
        const code = (e as { status?: number }).status;
        if (code === 401 || code === 403) {
          this.clearSelection();
          this.channels.set([]);
          this.notices.set([]);
        }
      }
    } finally {
      this.refreshing = false;
      if (this.refreshAgain && !this.destroyed) {
        this.refreshAgain = false;
        this.scheduleRefresh();
      }
    }
  }
  private reconcileRights(permissions: string[]) {
    const previous = this.conversation()?.permissions;
    if (previous && previous.join(',') !== permissions.join(',')) {
      this.liveActivity.stopTyping();
      this.moderation.set(null);
      this.action.set(null);
      if (this.editing() && !permissions.includes('editOwn')) {
        this.editing.set(null);
        this.body = '';
      }
    }
  }
  private clearDraft() {
    this.liveActivity.stopTyping();
    this.body = '';
    this.reply.set(null);
    this.editing.set(null);
    this.files.set([]);
    this.mentionIds = [];
    this.mentionEveryone = false;
    this.requiresAcknowledgement = false;
    this.audience.set(null);
    this.pending.set(null);
  }
  back() {
    if (!this.busy() && !this.pending()) this.clearSelection();
  }
  private clearSelection() {
    this.sequence++;
    this.loading.set(false);
    this.selected.set(null);
    this.conversation.set(null);
    void this.liveActivity.sync();
    this.clearDraft();
    this.moderation.set(null);
    this.action.set(null);
    this.showTools.set(false);
  }
  async select(id: number) {
    if (this.busy() || this.pending()) return;
    this.sequence++;
    this.selected.set(id);
    this.conversation.set(null);
    void this.liveActivity.sync();
    this.query = '';
    this.thread.set(null);
    this.older.set(false);
    this.activity.set(false);
    this.clearDraft();
    this.error.set('');
    this.notice.set('');
    this.moderation.set(null);
    this.action.set(null);
    this.showNotices.set(false);
    this.showTools.set(false);
    await this.loadMessages(true);
  }
  async loadMessages(scroll = false, more = false) {
    const id = this.selected();
    if (!id) return;
    const seq = ++this.sequence;
    this.loading.set(true);
    const params = new URLSearchParams();
    if (this.query.trim()) params.set('q', this.query.trim());
    if (this.thread()) params.set('thread', String(this.thread()));
    if (more && this.conversation()?.nextBefore)
      params.set('before', String(this.conversation()!.nextBefore));
    try {
      const page = await this.api.get<Conversation>(
        'facility-chat/channels/' + id + '/messages?' + params,
      );
      if (this.destroyed || seq !== this.sequence || id !== this.selected()) return;
      if (more) {
        page.messages = [...page.messages, ...(this.conversation()?.messages ?? [])];
        this.older.set(true);
      } else {
        this.older.set(false);
        this.activity.set(false);
      }
      this.reconcileRights(page.permissions);
      this.conversation.set(page);
      void this.liveActivity.sync();
      if (scroll)
        setTimeout(() => {
          if (this.selected() === id) {
            const el = document.getElementById('chat-messages');
            if (el) el.scrollTop = el.scrollHeight;
          }
        }, 30);
    } catch (e) {
      if (seq === this.sequence && !this.destroyed) {
        this.error.set(errorText(e));
        if ([403, 404].includes((e as { status: number }).status)) this.clearSelection();
      }
    } finally {
      if (seq === this.sequence) this.loading.set(false);
    }
  }
  async search() {
    this.older.set(false);
    await this.loadMessages();
  }
  async viewThread(id: number | null) {
    this.thread.set(id);
    this.query = '';
    await this.loadMessages(true);
  }
  startReply(m: ChatMessage) {
    if (this.pending() || this.busy()) return;
    this.reply.set(m);
    this.editing.set(null);
    this.requiresAcknowledgement = false;
    this.audience.set(null);
    document.getElementById('chat-body')?.focus();
  }
  startEdit(m: ChatMessage) {
    if (this.pending() || this.busy()) return;
    this.clearDraft();
    this.editing.set(m);
    this.body = m.body;
    document.getElementById('chat-body')?.focus();
  }
  addMention() {
    if (this.mentionId && !this.mentionIds.includes(this.mentionId) && this.mentionIds.length < 20)
      this.mentionIds.push(this.mentionId);
    this.mentionId = null;
  }
  removeMention(id: number) {
    this.mentionIds = this.mentionIds.filter((x) => x !== id);
  }
  async reviewAudience() {
    if (!this.selected()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.audience.set(
        await this.api.get<Audience>('facility-chat/channels/' + this.selected() + '/audience'),
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async send() {
    this.liveActivity.stopTyping();
    if (this.busy() || !this.selected() || (!this.canCompose() && !this.editing())) return;
    const id = this.selected(),
      edit = this.editing();
    this.busy.set(true);
    this.error.set('');
    try {
      if (edit)
        await this.api.save(
          'facility-chat/messages/' + edit.id,
          { body: this.body, version: edit.version },
          'PUT',
        );
      else {
        if (!this.pending())
          this.pending.set({
            clientId: crypto.randomUUID(),
            body: this.body,
            replyToId: this.reply()?.id ?? null,
            mentionIds: this.mentionIds,
            mentionEveryone: this.mentionEveryone,
            requiresAcknowledgement: this.requiresAcknowledgement,
            audienceToken: this.audience()?.token,
            attachmentIds: this.files().map((f) => f.id),
          });
        await this.api.save('facility-chat/channels/' + id + '/messages', this.pending());
      }
      this.clearDraft();
      this.older.set(false);
      await this.loadMessages(true);
      await this.refresh();
    } catch (e) {
      this.error.set(errorText(e));
      const code = (e as { status?: number }).status;
      if (code && code >= 400 && code < 500) this.pending.set(null);
    } finally {
      this.busy.set(false);
    }
  }
  discard() {
    this.pending.set(null);
    this.audience.set(null);
    this.notice.set('Draft unlocked. Check the conversation before sending again.');
    void this.loadMessages();
  }
  cancelDraft() {
    if (!this.busy()) {
      this.clearDraft();
    }
  }
  async upload(event: Event, document = false) {
    const input = event.target as HTMLInputElement;
    const selected = Array.from(input.files ?? []);
    input.value = '';
    if (this.busy() || this.pending() || !this.selected()) return;
    const channel = this.selected();
    if (this.files().length + selected.length > 3) {
      this.error.set('Attach up to three files per message.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      for (const file of selected) {
        if (file.size > 10 * 1024 * 1024) throw new Error('Choose files up to 10 MB each.');
        if (document && !/\.(pdf|docx|xlsx|pptx)$/i.test(file.name))
          throw new Error('Choose a PDF, DOCX, XLSX or PPTX document.');
        this.uploadStatus.set(document ? 'Checking document before sharing…' : 'Processing image…');
        const form = new FormData();
        form.append('file', file);
        this.files.update((v) => v);
        const image = await this.api.save<ChatAttachment>(
          'facility-chat/channels/' + channel + (document ? '/documents' : '/images'),
          form,
        );
        if (this.destroyed || this.selected() !== channel) return;
        this.files.update((v) => [...v, image]);
      }
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.uploadStatus.set('');
      this.busy.set(false);
    }
  }
  removeFile(id: string) {
    this.files.update((files) => files.filter((f) => f.id !== id));
  }
  async markRead() {
    const last = this.conversation()?.messages.at(-1);
    if (!last || this.older() || this.query || this.thread()) return;
    await this.mutate('facility-chat/channels/' + this.selected() + '/read', { through: last.id });
  }
  async mutate(path: string, body: unknown) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.save(path, body);
      await this.loadMessages();
      await this.refresh();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  messageAction(e: MessageAction) {
    const m = e.message;
    switch (e.kind) {
      case 'reply':
        this.startReply(m);
        break;
      case 'edit':
        this.startEdit(m);
        break;
      case 'thread':
        void this.viewThread(m.replyToId ?? m.id);
        break;
      case 'react':
        void this.react(m, e.emoji!);
        break;
      case 'pin':
        void this.pin(m);
        break;
      case 'acknowledge':
        void this.acknowledge(m);
        break;
      default:
        this.openAction(e.kind, m);
    }
  }
  react(m: ChatMessage, emoji: string) {
    return this.mutate('facility-chat/messages/' + m.id + '/reaction', {
      emoji,
      active: !m.reactions.find((r) => r.emoji === emoji)?.mine,
    });
  }
  pin(m: ChatMessage) {
    return this.mutate('facility-chat/messages/' + m.id + '/pin', {
      active: !m.pinned,
      version: m.version,
    });
  }
  acknowledge(m: ChatMessage) {
    return this.mutate('facility-chat/messages/' + m.id + '/acknowledge', {});
  }
  async direct() {
    if (!this.directEmployee || !this.selected() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const c = await this.api.save<Channel>(
        'facility-chat/channels/' + this.selected() + '/direct',
        { employeeId: this.directEmployee },
      );
      await this.refresh();
      this.busy.set(false);
      this.directEmployee = null;
      await this.select(c.id);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  openAction(kind: string, message?: ChatMessage, report?: Report, restriction?: Restriction) {
    this.reason = '';
    this.removeReported = false;
    this.action.set({ kind, message, report, restriction });
  }
  async applyAction() {
    const a = this.action();
    if (!a || this.busy()) return;
    let path = '',
      body: Record<string, unknown> = { reason: this.reason };
    if (a.kind === 'remove' || a.kind === 'report') {
      path = 'facility-chat/messages/' + a.message!.id + '/' + a.kind;
      body['version'] = a.message!.version;
    }
    if (a.kind === 'resolve') {
      path = 'facility-chat/reports/' + a.report!.id + '/resolve';
      body = { ...body, version: a.report!.version, removeMessage: this.removeReported };
    }
    if (a.kind === 'unrestrict') {
      path = 'facility-chat/restrictions/' + a.restriction!.id + '/remove';
      body['version'] = a.restriction!.version;
    }
    if (a.kind === 'restrict') {
      path = 'facility-chat/restrictions';
      body = {
        ...body,
        employeeId: this.restrictEmployee,
        channelId: this.selected(),
        kind: this.restrictKind,
        expiresAt: this.restrictExpiry ? new Date(this.restrictExpiry).toISOString() : null,
      };
    }
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.save(path, body);
      this.action.set(null);
      await this.loadMessages();
      if (this.moderation()) await this.loadModeration();
      await this.refresh();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async loadModeration() {
    this.error.set('');
    try {
      this.moderation.set(
        await this.api.get<Moderation>('facility-chat/channels/' + this.selected() + '/moderation'),
      );
    } catch (e) {
      this.error.set(errorText(e));
    }
  }
}
