import { Component, OnInit, OnDestroy, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FacilityApi, errorText } from './facility-api';
export interface RetentionPolicy {
  enabled: boolean;
  days: number;
  includePrivate: boolean;
  version: number;
}
export interface RetentionChannel {
  id: number;
  name: string;
  active: boolean;
  facilityPath: string;
  policy: RetentionPolicy;
}
export interface RetentionOverview {
  channels: RetentionChannel[];
  pendingFiles: number;
  failedFiles: number;
}
export interface RetentionPreview {
  sourceId: number;
  sourceName: string;
  version: number;
  days: number;
  includePrivate: boolean;
  cutoff: string;
  expiresAt: string;
  eligible: number;
  protected: number;
  pinned: number;
  reported: number;
  acknowledgements: number;
  hasMore: boolean;
  token: string | null;
  batch: {
    messages: number;
    images: number;
    documents: number;
    bytes: number;
    revisions: number;
    reactions: number;
    notices: number;
    privateMessages: number;
  };
}
export interface RetentionRun {
  id: string;
  createdOn: string;
  actorName?: string;
  days: number;
  includePrivate: boolean;
  cutoff: string;
  reason: string;
  messages: number;
  attachments: number;
  bytes: number;
  pendingFiles?: number;
}
@Component({
  selector: 'app-chat-retention',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat-retention.html',
  styleUrl: './chat-retention.css',
})
export class ChatRetention implements OnInit, OnDestroy {
  private api = inject(FacilityApi);
  readonly overview = signal<RetentionOverview | null>(null);
  readonly selected = signal<number | null>(null);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly preview = signal<RetentionPreview | null>(null);
  readonly history = signal<RetentionRun[]>([]);
  readonly receipt = signal<RetentionRun | null>(null);
  readonly now = signal(Date.now());
  readonly expired = computed(
    () => !!this.preview() && Date.parse(this.preview()!.expiresAt) <= this.now(),
  );
  enabled = false;
  days = 365;
  includePrivate = false;
  policyReason = '';
  cleanupReason = '';
  confirmation = '';
  confirmed = false;
  private destroyed = false;
  private sequence = 0;
  private timer?: ReturnType<typeof setInterval>;
  channel() {
    return this.overview()?.channels.find((c) => c.id === this.selected());
  }
  dirty() {
    const p = this.channel()?.policy;
    return (
      !p ||
      p.enabled !== this.enabled ||
      p.days !== this.days ||
      p.includePrivate !== this.includePrivate
    );
  }
  ngOnInit() {
    void this.refresh();
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.sequence++;
    clearInterval(this.timer);
  }
  invalidate() {
    this.preview.set(null);
    this.confirmed = false;
    this.confirmation = '';
    this.cleanupReason = '';
    this.receipt.set(null);
  }
  private fail(e: unknown) {
    this.error.set(errorText(e));
    if ([401, 403, 404].includes((e as { status?: number }).status ?? 0)) {
      this.invalidate();
      this.history.set([]);
      this.overview.set(null);
    }
  }
  async refresh() {
    const seq = this.sequence;
    this.loading.set(true);
    try {
      const data = await this.api.get<RetentionOverview>('facility-chat/retention');
      if (this.destroyed || seq !== this.sequence) return;
      const before = this.channel()?.policy.version;
      this.overview.set(data);
      const current = this.channel();
      if (this.selected() && !current) {
        this.selected.set(null);
        this.invalidate();
        this.history.set([]);
      } else if (current && before !== undefined && before !== current.policy.version) {
        this.invalidate();
        this.setPolicy(current.policy);
        this.notice.set('The policy changed. Review its current settings.');
      }
      if (this.selected()) {
        const history = await this.api.get<RetentionRun[]>(
          'facility-chat/retention/' + this.selected() + '/history',
        );
        if (!this.destroyed && seq === this.sequence) this.history.set(history);
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.fail(e);
    } finally {
      if (seq === this.sequence) this.loading.set(false);
    }
  }
  private setPolicy(p: RetentionPolicy) {
    this.enabled = p.enabled;
    this.days = p.days;
    this.includePrivate = p.includePrivate;
    this.policyReason = '';
  }
  async select(id: number | null) {
    if (this.busy()) return;
    const seq = ++this.sequence;
    this.loading.set(false);
    this.selected.set(id);
    this.invalidate();
    this.history.set([]);
    this.error.set('');
    this.notice.set('');
    const c = this.channel();
    if (!c) return;
    this.setPolicy(c.policy);
    this.loading.set(true);
    try {
      const rows = await this.api.get<RetentionRun[]>('facility-chat/retention/' + id + '/history');
      if (!this.destroyed && seq === this.sequence) this.history.set(rows);
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.fail(e);
    } finally {
      if (seq === this.sequence) this.loading.set(false);
    }
  }
  async save() {
    const c = this.channel();
    if (
      !c ||
      this.busy() ||
      this.policyReason.trim().length < 3 ||
      !Number.isInteger(this.days) ||
      this.days < 1 ||
      this.days > 3650
    )
      return;
    this.busy.set(true);
    this.error.set('');
    this.invalidate();
    const seq = this.sequence;
    try {
      await this.api.save(
        'facility-chat/retention/' + c.id + '/policy',
        {
          version: c.policy.version,
          enabled: this.enabled,
          days: this.days,
          includePrivate: this.includePrivate,
          reason: this.policyReason,
        },
        'PUT',
      );
      if (!this.destroyed && seq === this.sequence) {
        this.notice.set(
          'Policy saved. No messages were removed. Preview a batch when you are ready.',
        );
        await this.refresh();
        this.policyReason = '';
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.fail(e);
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
  async buildPreview() {
    const c = this.channel();
    if (!c || this.busy() || this.dirty() || !c.policy.enabled) return;
    const seq = this.sequence;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.invalidate();
    try {
      const p = await this.api.save<RetentionPreview>(
        'facility-chat/retention/' + c.id + '/preview',
        {},
      );
      if (!this.destroyed && seq === this.sequence) this.preview.set(p);
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.fail(e);
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
  async apply() {
    const p = this.preview();
    if (
      !p?.token ||
      this.busy() ||
      this.expired() ||
      this.dirty() ||
      !this.confirmed ||
      this.confirmation !== 'REMOVE CONTENT' ||
      this.cleanupReason.trim().length < 3
    )
      return;
    this.busy.set(true);
    this.error.set('');
    const seq = this.sequence;
    try {
      const run = await this.api.save<RetentionRun>(
        'facility-chat/retention/' + p.sourceId + '/apply',
        {
          token: p.token,
          confirmed: this.confirmed,
          confirmation: this.confirmation,
          reason: this.cleanupReason,
        },
      );
      if (!this.destroyed && seq === this.sequence) {
        this.invalidate();
        this.receipt.set(run);
        this.notice.set('Cleanup recorded. File-removal progress is shown below.');
        await this.refresh();
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) {
        const code = (e as { status?: number }).status;
        this.fail(e);
        if (code === 409) this.invalidate();
      }
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
  async retryFiles() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.save('facility-chat/retention/files/retry', {});
      if (!this.destroyed) {
        this.notice.set('Pending file removals retried.');
        await this.refresh();
      }
    } catch (e) {
      if (!this.destroyed) this.fail(e);
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
}
