import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnDestroy,
  OnChanges,
  SimpleChanges,
  signal,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FacilityApi, errorText } from './facility-api';
import { Channel, Member } from './facility-models';

export interface GroupSummary {
  id: number;
  name: string;
  active: boolean;
  version: number;
  role: string;
  sourceName: string;
}
export interface GroupDetail extends GroupSummary {
  sourceChannelId: number;
  canManage: boolean;
  members: {
    employeeId: number;
    employeeName: string;
    role: string;
    available: boolean;
    joinedOn: string;
  }[];
}
@Component({
  selector: 'app-chat-groups',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat-groups.html',
  styleUrl: './chat-groups.css',
})
export class ChatGroups implements OnInit, OnDestroy, OnChanges {
  private api = inject(FacilityApi);
  @Input() channels: Channel[] = [];
  @Input() employeeId = 0;
  @Input() initialGroup: number | null = null;
  @Output() closePanel = new EventEmitter<void>();
  @Output() changed = new EventEmitter<number | null>();
  @Output() openConversation = new EventEmitter<number>();
  readonly groups = signal<GroupSummary[]>([]);
  readonly detail = signal<GroupDetail | null>(null);
  readonly candidates = signal<Member[]>([]);
  readonly candidateCount = signal(0);
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly creating = signal(false);
  readonly selected = signal<number | null>(null);
  readonly pending = signal<{
    action: string;
    employeeId?: number;
    role?: string;
    label: string;
  } | null>(null);
  name = '';
  sourceId: number | null = null;
  memberIds: number[] = [];
  memberSearch = '';
  historyConfirmed = false;
  private destroyed = false;
  private sequence = 0;
  private timer?: ReturnType<typeof setInterval>;
  sources() {
    return this.channels.filter(
      (c) =>
        ['Discussion', 'Announcements'].includes(c.kind) &&
        c.permissions.includes('directMessage') &&
        c.permissions.includes('send'),
    );
  }
  visibleCandidates() {
    return this.candidates().filter(
      (p) =>
        p.employeeId !== this.employeeId &&
        (p.employeeName + ' ' + p.employeeCode)
          .toLowerCase()
          .includes(this.memberSearch.toLowerCase()),
    );
  }
  async ngOnInit() {
    await this.refresh();
    if (this.initialGroup && !this.destroyed) await this.select(this.initialGroup);
    if (this.destroyed) return;
    this.timer = setInterval(() => {
      if (!this.busy() && !this.loading()) void this.refresh();
    }, 15000);
  }
  ngOnChanges(changes: SimpleChanges) {
    if (changes['initialGroup'] && !changes['initialGroup'].firstChange && this.initialGroup)
      void this.select(this.initialGroup);
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.sequence++;
    clearInterval(this.timer);
  }
  private handle(e: unknown) {
    this.error.set(errorText(e));
    if ([401, 403, 404].includes((e as { status?: number }).status ?? 0)) {
      this.detail.set(null);
      this.pending.set(null);
      this.candidates.set([]);
    }
  }
  async refresh() {
    const seq = this.sequence;
    try {
      const groups = await this.api.get<GroupSummary[]>('facility-chat/groups');
      if (this.destroyed || seq !== this.sequence) return;
      this.groups.set(groups);
      const id = this.selected();
      if (id && !groups.some((g) => g.id === id)) {
        this.sequence++;
        this.selected.set(null);
        this.detail.set(null);
        this.pending.set(null);
        this.candidates.set([]);
        this.error.set('This group is unavailable or your access changed.');
        return;
      }
      if (id) {
        const d = await this.api.get<GroupDetail>('facility-chat/groups/' + id);
        if (this.destroyed || seq !== this.sequence || id !== this.selected()) return;
        const old = this.detail();
        if (old && old.version !== d.version) {
          this.pending.set(null);
          this.historyConfirmed = false;
          this.candidates.set([]);
          if (this.name === old.name) this.name = d.name;
        }
        if (!d.canManage) {
          if (this.pending()?.action !== 'leave') this.pending.set(null);
          this.candidates.set([]);
        }
        this.detail.set(d);
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.handle(e);
    }
  }
  async select(id: number) {
    if (this.busy()) return;
    const seq = ++this.sequence;
    this.creating.set(false);
    this.selected.set(id);
    this.detail.set(null);
    this.pending.set(null);
    this.candidates.set([]);
    this.error.set('');
    this.success.set('');
    this.loading.set(true);
    try {
      const d = await this.api.get<GroupDetail>('facility-chat/groups/' + id);
      if (!this.destroyed && seq === this.sequence) {
        this.detail.set(d);
        this.name = d.name;
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.handle(e);
    } finally {
      if (seq === this.sequence) this.loading.set(false);
    }
  }
  startCreate() {
    if (this.busy()) return;
    this.sequence++;
    this.loading.set(false);
    this.creating.set(true);
    this.selected.set(null);
    this.detail.set(null);
    this.pending.set(null);
    this.candidates.set([]);
    this.memberIds = [];
    this.name = '';
    this.sourceId = null;
    this.memberSearch = '';
    this.historyConfirmed = false;
    this.error.set('');
    this.success.set('');
  }
  async loadCandidates(source: number | null) {
    const seq = ++this.sequence;
    this.candidates.set([]);
    this.memberIds = [];
    this.historyConfirmed = false;
    this.error.set('');
    if (!source) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    try {
      const r = await this.api.get<{ people: Member[]; count: number }>(
        'facility-chat/groups/candidates/' + source,
      );
      if (!this.destroyed && seq === this.sequence) {
        this.candidates.set(r.people);
        this.candidateCount.set(r.count);
      }
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) this.handle(e);
    } finally {
      if (seq === this.sequence) this.loading.set(false);
    }
  }
  toggleMember(id: number) {
    this.memberIds = this.memberIds.includes(id)
      ? this.memberIds.filter((v) => v !== id)
      : [...this.memberIds, id];
  }
  async create() {
    if (
      this.busy() ||
      !this.sourceId ||
      !this.name.trim() ||
      !this.historyConfirmed ||
      !this.memberIds.length ||
      this.memberIds.length > 49
    )
      return;
    this.busy.set(true);
    this.error.set('');
    try {
      const g = await this.api.save<GroupSummary>('facility-chat/groups', {
        name: this.name,
        sourceChannelId: this.sourceId,
        employeeIds: this.memberIds,
        shareHistoryConfirmed: this.historyConfirmed,
      });
      if (!this.destroyed) {
        this.changed.emit(g.id);
        this.openConversation.emit(g.id);
      }
    } catch (e) {
      if (!this.destroyed) this.handle(e);
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
  async showAdd() {
    const d = this.detail();
    if (!d?.canManage || !d.active || this.busy()) return;
    this.pending.set(null);
    this.memberSearch = '';
    await this.loadCandidates(d.sourceChannelId);
  }
  availableToAdd() {
    const members = new Set(this.detail()?.members.map((m) => m.employeeId));
    return this.visibleCandidates().filter((p) => !members.has(p.employeeId));
  }
  prepare(action: string, label: string, employeeId?: number, role?: string) {
    this.pending.set({ action, label, employeeId, role });
    this.historyConfirmed = false;
    this.error.set('');
  }
  cancel() {
    this.pending.set(null);
    this.historyConfirmed = false;
  }
  async apply() {
    const d = this.detail(),
      p = this.pending();
    if (!d || !p || this.busy() || (p.action === 'add' && !this.historyConfirmed)) return;
    this.busy.set(true);
    this.error.set('');
    const seq = this.sequence;
    try {
      await this.api.save('facility-chat/groups/' + d.id + '/change', {
        action: p.action,
        employeeId: p.employeeId,
        role: p.role,
        name: this.name,
        version: d.version,
        shareHistoryConfirmed: this.historyConfirmed,
      });
      if (this.destroyed || seq !== this.sequence) return;
      this.pending.set(null);
      this.candidates.set([]);
      this.success.set('Group updated.');
      if (p.action === 'leave') {
        this.selected.set(null);
        this.detail.set(null);
      }
      this.changed.emit(null);
      await this.refresh();
    } catch (e) {
      if (!this.destroyed && seq === this.sequence) {
        this.handle(e);
        this.pending.set(null);
        await this.refresh();
      }
    } finally {
      if (!this.destroyed) this.busy.set(false);
    }
  }
}
