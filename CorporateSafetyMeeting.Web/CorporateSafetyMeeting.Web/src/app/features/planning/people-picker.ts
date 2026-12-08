import { Component, computed, input, model, signal } from '@angular/core';
import { FacilityChoice } from '../../core/services/facility-options.service';

export interface PickerPerson { employeeId: number; employeeName: string; employeeCode: string; facilityIds?: number[]; }

// Choose many employees at once: search, filter by facility, tick, or select everyone shown.
// People in `unavailable` are listed with a note (for example "Host" or "Already in this meeting") and cannot be ticked.
@Component({
  selector: 'app-people-picker',
  standalone: true,
  template: `
    <div class="picker-bar">
      <label class="visually-hidden" [for]="key() + '-search'">Search people</label>
      <input [id]="key() + '-search'" type="search" placeholder="Search name or employee code" [value]="search()" (input)="search.set($any($event.target).value)">
      @if (facilities().length) {
        <label class="visually-hidden" [for]="key() + '-facility'">Facility</label>
        <select [id]="key() + '-facility'" (change)="facility.set(+$any($event.target).value || null)">
          <option value="">All facilities</option>
          @for (f of activeFacilities(); track f.id) { <option [value]="f.id">{{ f.path }}</option> }
        </select>
      }
    </div>
    <div class="picker-tools">
      <button type="button" class="btn btn-secondary" (click)="selectShown()" [disabled]="!choosable().length">Select all shown ({{ choosable().length }})</button>
      <button type="button" class="btn btn-secondary" (click)="selected.set([])" [disabled]="!selected().length">Clear</button>
      <span class="picked" role="status">{{ selected().length }} selected</span>
    </div>
    <ul class="people" [attr.aria-label]="label()">
      @for (p of visible(); track p.employeeId) {
        <li [class.off]="unavailable().has(p.employeeId)">
          <label>
            <input type="checkbox" [checked]="chosen().has(p.employeeId)" [disabled]="unavailable().has(p.employeeId)" (change)="toggle(p.employeeId, $any($event.target).checked)">
            <span><strong>{{ p.employeeName || 'Unnamed employee' }}</strong> <small>{{ p.employeeCode }}</small></span>
            @if (unavailable().get(p.employeeId); as note) { <em>{{ note }}</em> }
          </label>
        </li>
      } @empty {
        <li class="none">{{ people().length ? 'No one matches this search.' : 'No active employees.' }}</li>
      }
    </ul>`,
  styles: `
    :host{display:block}
    .picker-bar{display:flex;gap:10px;flex-wrap:wrap}.picker-bar input{flex:1 1 220px}.picker-bar select{flex:0 1 260px}
    .picker-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0}.picker-tools .btn{min-height:36px;padding:6px 12px}
    .picked{margin-left:auto;font-size:.8125rem;font-weight:600;color:#216640;background:#e5f3eb;padding:3px 10px;border-radius:999px}
    .people{list-style:none;margin:0;padding:0;border:1px solid var(--border,#dce3e8);border-radius:10px;max-height:20rem;overflow:auto}
    .people li{border-bottom:1px solid #edf1f4}.people li:last-child{border:0}.people li:has(input:checked){background:#f5fbf8}
    .people label{display:flex;align-items:center;gap:12px;padding:10px 14px;cursor:pointer;font-weight:400;min-height:48px}
    .people label span{flex:1;min-width:0}.people small{color:#617581;margin-left:6px}
    .people em{font-style:normal;font-size:.75rem;font-weight:600;padding:3px 9px;border-radius:6px;background:#eef1f5;color:#536579}
    .off{opacity:.7}.off label{cursor:default}.none{padding:16px;color:#617581}`,
})
export class PeoplePicker {
  readonly people = input.required<PickerPerson[]>();
  readonly facilities = input<FacilityChoice[]>([]);
  readonly unavailable = input<Map<number, string>>(new Map());
  readonly label = input('Employees');
  readonly key = input('people'); // Prefix for the ids of the inner search and facility fields.
  readonly selected = model<number[]>([]);

  readonly search = signal('');
  readonly facility = signal<number | null>(null);
  readonly chosen = computed(() => new Set(this.selected()));
  readonly activeFacilities = computed(() => this.facilities().filter(f => f.active));
  readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    const root = this.facility();
    const within = root === null ? null : new Set(this.facilities().filter(f => f.active && (f.id === root || f.ancestorIds.includes(root))).map(f => f.id));
    return this.people().filter(p => (!text || `${p.employeeName} ${p.employeeCode}`.toLowerCase().includes(text))
      && (!within || p.facilityIds?.some(id => within.has(id))));
  });
  readonly choosable = computed(() => this.visible().filter(p => !this.unavailable().has(p.employeeId)));

  toggle(id: number, on: boolean): void {
    this.selected.update(list => on ? (list.includes(id) ? list : [...list, id]) : list.filter(x => x !== id));
  }
  selectShown(): void {
    const ids = new Set(this.selected());
    for (const p of this.choosable()) ids.add(p.employeeId);
    this.selected.set([...ids]);
  }
}
