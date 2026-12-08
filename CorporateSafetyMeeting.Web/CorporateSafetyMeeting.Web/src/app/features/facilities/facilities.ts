import { Component, OnInit, signal, computed, inject } from '@angular/core';
import {
  FacilityChoices,
  MeetingFacilityMapping,
} from '../../core/services/facility-options.service';
import { FacilityApi, errorText } from './facility-api';
import {
  Catalog,
  AdminChat,
  Facility,
  Impact,
  Mapping,
  Audit,
  AccessPreview,
} from './facility-models';
@Component({
  selector: 'app-facilities',
  standalone: false,
  templateUrl: './facilities.html',
  styleUrl: './facilities.css',
})
export class Facilities implements OnInit {
  readonly labels: Record<string, string> = {
    read: 'Read messages',
    send: 'Send messages',
    reply: 'Reply to messages',
    upload: 'Share images & documents',
    mention: 'Mention colleagues',
    mentionAll: 'Notify everyone',
    react: 'React',
    editOwn: 'Edit own messages',
    deleteOwn: 'Remove own messages',
    pin: 'Pin messages',
    moderate: 'Review reports & remove messages',
    restrict: 'Restrict lower-ranked users',
    publish: 'Publish announcements',
    acknowledge: 'Acknowledge announcements',
    directMessage: 'Use private chat',
  };
  private api = inject(FacilityApi);
  readonly data = signal<Catalog | null>(null);
  readonly chat = signal<AdminChat>({ channels: [], restrictions: [] });
  readonly busy = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly tab = signal('Structure');
  readonly tabs = ['Structure', 'People', 'Meetings', 'Roles', 'Channels', 'Retention', 'History'];
  readonly search = signal('');
  readonly editor = signal('');
  readonly impact = signal<Impact | null>(null);
  readonly mapping = signal<Mapping | null>(null);
  readonly meetingMapping = signal<MeetingFacilityMapping | null>(null);
  readonly meetingChoices = signal<FacilityChoices | null>(null);
  readonly history = signal<Audit[]>([]);
  async previewMeetingMapping() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.meetingMapping.set(null);
    try {
      const [mapping, choices] = await Promise.all([
        this.api.get<MeetingFacilityMapping>('facility-integration/meeting-mapping'),
        this.api.get<FacilityChoices>('facility-integration/options'),
      ]);
      this.meetingChoices.set(choices);
      this.meetingMapping.set({
        ...mapping,
        rows: mapping.rows.map((r) => ({
          ...r,
          selected: false,
          selectedFacilityId: r.facilityId ?? (r.matches.length === 1 ? r.matches[0].id : null),
          includeExistingMeetings: false,
        })),
      });
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async applyMeetingMapping() {
    const preview = this.meetingMapping();
    if (this.busy() || !preview) return;
    const selected = preview.rows.filter((r) => r.selected);
    if (!selected.length || selected.some((r) => !r.selectedFacilityId)) {
      this.error.set('Select reviewed series and choose a facility for each.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.api.save<{ series: number; meetings: number }>(
        'facility-integration/meeting-mapping',
        {
          structureVersion: preview.structureVersion,
          rows: selected.map((r) => ({
            meetingSeriesId: r.meetingSeriesId,
            facilityId: r.selectedFacilityId,
            token: r.token,
            includeExistingMeetings: !!r.includeExistingMeetings,
          })),
        },
      );
      this.meetingMapping.set(null);
      this.success.set(
        result.series +
          ' series linked; ' +
          result.meetings +
          ' existing meetings mapped. New meetings will inherit the series facility.',
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  readonly preview = signal<AccessPreview | null>(null);
  // Form fields are shared by the small, explicitly labelled editors below.
  form: { [key: string]: any } = {};
  permissions: string[] = [];
  previewEmployee: number | null = null;
  previewChannel: number | null = null;
  readonly facilities = computed(
    () =>
      this.data()?.facilities.filter((f) =>
        this.path(f.id).toLowerCase().includes(this.search().trim().toLowerCase()),
      ) ?? [],
  );
  readonly activeFacilities = computed(() => this.data()?.facilities.filter((f) => f.active) ?? []);
  readonly employees = computed(() => this.data()?.employees.filter((e) => e.active) ?? []);
  readonly roles = computed(() => this.data()?.roles.filter((r) => r.active) ?? []);
  ngOnInit() {
    void this.load();
  }
  async load() {
    this.busy.set(true);
    this.error.set('');
    try {
      const [d, c] = await Promise.all([
        this.api.get<Catalog>('facilities'),
        this.api.get<AdminChat>('facility-chat/admin'),
      ]);
      this.data.set(d);
      this.chat.set(c);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  path(id: number | null): string {
    const all = this.data()?.facilities ?? [],
      seen = new Set<number>(),
      parts: string[] = [];
    let f = all.find((x) => x.id === id);
    while (f && !seen.has(f.id)) {
      seen.add(f.id);
      parts.unshift(f.name);
      f = all.find((x) => x.id === f!.parentId);
    }
    return parts.join(' / ') || 'All facilities';
  }
  person(id: number) {
    return (
      this.data()?.employees.find((e) => e.employeeId === id)?.employeeName ?? 'Former employee'
    );
  }
  roleName(id: number | null) {
    return this.data()?.roles.find((r) => r.id === id)?.name ?? 'Explicit grants only';
  }
  typeName(id: number) {
    return this.data()?.types.find((t) => t.id === id)?.name ?? '';
  }
  async chooseTab(tab: string) {
    this.tab.set(tab);
    this.editor.set('');
    this.mapping.set(null);
    this.error.set('');
    if (tab === 'History')
      try {
        this.history.set(await this.api.get<Audit[]>('facilities/history'));
      } catch (e) {
        this.error.set(errorText(e));
      }
  }
  async open(kind: string, row?: object) {
    if (this.busy()) return;
    this.error.set('');
    this.success.set('');
    this.impact.set(null);
    this.mapping.set(null);
    this.preview.set(null);
    this.form = {
      id: null,
      version: 1,
      name: '',
      code: '',
      active: true,
      typeId: null,
      parentId: null,
      facilityId: null,
      employeeId: null,
      roleId: null,
      isPrimary: true,
      includeDescendants: false,
      memberRoleId: null,
      kind: 'Discussion',
      rank: 0,
      expiresAt: '',
      reason: '',
      ...row,
    };
    this.permissions = [...(this.form['permissions'] ?? ['read'])];
    this.editor.set(kind);
    if ((kind === 'facility' || kind === 'status') && this.form['id']) {
      this.busy.set(true);
      try {
        this.impact.set(await this.api.get<Impact>('facilities/' + this.form['id'] + '/impact'));
      } catch (e) {
        this.error.set(errorText(e));
        this.editor.set('');
      } finally {
        this.busy.set(false);
      }
    }
  }
  togglePermission(p: string, checked: boolean) {
    this.permissions = checked
      ? [...new Set([...this.permissions, p])]
      : this.permissions.filter((x) => x !== p);
  }
  hasPermission(p: string) {
    return this.permissions.includes(p);
  }
  async save() {
    if (this.busy() || !this.data()) return;
    const kind = this.editor(),
      f = { ...this.form },
      id = f['id'];
    let path = '',
      method = id ? 'PUT' : 'POST',
      body: unknown = f;
    if (kind === 'type') path = 'facilities/types' + (id ? '/' + id : '');
    if (kind === 'facility') {
      path = 'facilities' + (id ? '/' + id : '');
      body = {
        ...f,
        structureVersion: this.impact()?.structureVersion ?? this.data()!.structureVersion,
      };
    }
    if (kind === 'status') {
      path = 'facilities/' + id + '/status';
      method = 'POST';
      body = {
        version: f['version'],
        active: !f['active'],
        structureVersion: this.impact()!.structureVersion,
      };
    }
    if (kind === 'assignment') {
      path = 'facilities/assignments';
      body = { ...f, structureVersion: this.data()!.structureVersion };
    }
    if (kind === 'role') {
      path = 'facilities/roles' + (id ? '/' + id : '');
      body = { ...f, permissions: this.permissions };
    }
    if (kind === 'grant') {
      path = 'facilities/grants';
      body = { ...f, expiresAt: f['expiresAt'] ? new Date(f['expiresAt']).toISOString() : null };
    }
    if (kind === 'channel') path = 'facility-chat/channels' + (id ? '/' + id : '');
    if (kind === 'restriction') {
      path = 'facility-chat/restrictions';
      body = {
        ...f,
        channelId: null,
        expiresAt: f['expiresAt'] ? new Date(f['expiresAt']).toISOString() : null,
      };
    }
    if (kind === 'removeAssignment') {
      path = 'facilities/assignments/' + id + '/remove';
      method = 'POST';
    }
    if (kind === 'revokeGrant') {
      path = 'facilities/grants/' + id + '/revoke';
      method = 'POST';
    }
    if (kind === 'removeRestriction') {
      path = 'facility-chat/restrictions/' + id + '/remove';
      method = 'POST';
    }
    if (path) await this.commit(path, body, method);
  }
  private async commit(path: string, body: unknown, method = 'POST') {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.save(path, body, method);
      this.editor.set('');
      this.mapping.set(null);
      this.success.set('Changes saved. Chat access now follows the updated settings.');
      await this.load();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async previewMapping() {
    this.busy.set(true);
    this.error.set('');
    this.editor.set('');
    try {
      this.mapping.set(await this.api.get<Mapping>('facilities/mapping'));
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
  async applyMapping() {
    const m = this.mapping();
    if (!m) return;
    const rows = m.rows
      .filter((r) => r.selected && r.matches.length === 1)
      .map((r) => ({
        employeeId: r.employeeId,
        sourceVersion: r.sourceVersion,
        facilityId: r.matches[0].id,
      }));
    if (!rows.length) {
      this.error.set('Select at least one reviewed match.');
      return;
    }
    await this.commit('facilities/mapping', { structureVersion: m.structureVersion, rows });
  }
  async checkAccess() {
    if (!this.previewEmployee || !this.previewChannel) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.preview.set(
        await this.api.get<AccessPreview>(
          'facility-chat/admin/access?employee=' +
            this.previewEmployee +
            '&channel=' +
            this.previewChannel,
        ),
      );
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
