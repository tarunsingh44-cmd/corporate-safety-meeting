import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin } from 'rxjs';
import { AccountsService, EmployeeAccount } from '../../core/services/accounts.service';
import { MeetingLookupService } from '../../core/services/meeting-lookup.service';
import { EmployeeLookup } from '../../core/models/meeting-recurrence.model';
import { ActivatedRoute } from '@angular/router';

@Component({ selector: 'app-accounts', standalone: false, templateUrl: './accounts.html', styleUrl: './accounts.css' })
export class Accounts implements OnInit {
  private readonly service = inject(AccountsService);
  private readonly lookup = inject(MeetingLookupService);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private requestedEmployee = 0;
  readonly accounts = signal<EmployeeAccount[]>([]);
  readonly employees = signal<EmployeeLookup[]>([]);
  readonly availableEmployees = computed(() => this.employees().filter(e => !this.accounts().some(a => a.employeeId === e.employeeId)));
  readonly busy = signal(false); readonly ready = signal(false);
  readonly error = signal(''); readonly success = signal(''); readonly search = signal('');
  readonly visible = computed(() => this.accounts().filter(a => [a.username, a.employeeName, a.employeeCode, a.role].join(' ').toLowerCase().includes(this.search().toLowerCase().trim())));
  readonly mode = signal<'create' | 'edit' | 'reset' | null>(null);
  readonly selected = signal<EmployeeAccount | null>(null);
  employeeId: number | null = null; username = ''; role = 'Employee'; enabled = true; password = ''; confirmation = '';

  ngOnInit(): void {
    this.requestedEmployee = Number(this.route.snapshot.queryParamMap.get('employeeId'));
    this.load();
  }
  load(): void {
    if (this.busy()) return;
    this.busy.set(true); this.ready.set(false); this.error.set('');
    forkJoin({ accounts: this.service.list(), employees: this.lookup.getEmployees() })
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
        next: result => {
          if (!result.accounts.success || !result.employees.success) { this.error.set('Unable to load account choices. Please retry.'); return; }
          this.accounts.set(result.accounts.data ?? []); this.employees.set(result.employees.data ?? []); this.ready.set(true);
          this.busy.set(false); this.openRequestedEmployee();
        }, error: e => this.error.set(e.error?.message || 'Unable to load accounts. Please retry.')
      });
  }
  private openRequestedEmployee(): void {
    const id = this.requestedEmployee; this.requestedEmployee = 0;
    if (!id) return;
    const employee = this.employees().find(e => e.employeeId === id);
    if (!Number.isSafeInteger(id) || !employee) { this.error.set('This employee is unavailable. Restore an archived employee before managing their login.'); return; }
    const account = this.accounts().find(a => a.employeeId === id);
    if (account?.id === 1) { this.search.set(account.username); return; }
    if (account) { this.open('edit', account); return; }
    this.open('create'); this.employeeId = id;
  }
  open(mode: 'create' | 'edit' | 'reset', account?: EmployeeAccount): void {
    if (this.busy() || !this.ready() || account?.id === 1) return;
    this.mode.set(mode); this.selected.set(account ?? null); this.error.set(''); this.success.set('');
    this.employeeId = null; this.username = ''; this.role = account?.role ?? 'Employee'; this.enabled = account?.enabled ?? true;
    this.password = ''; this.confirmation = '';
  }
  close(): void { if (!this.busy()) { this.mode.set(null); this.selected.set(null); this.password = ''; this.confirmation = ''; } }
  save(): void {
    if (this.busy() || !this.ready() || !this.mode()) return;
    if (this.mode() !== 'edit' && (this.password.length < 12 || this.password.length > 128 || this.password !== this.confirmation)) {
      this.error.set('Enter matching temporary passwords of 12–128 characters.'); return;
    }
    if (this.mode() === 'create' && (!this.availableEmployees().some(e => e.employeeId === this.employeeId) || !/^[a-zA-Z0-9._-]{3,64}$/.test(this.username))) {
      this.error.set('Select an available employee and a valid username.'); return;
    }
    const action = this.mode() === 'create' ? this.service.create({ employeeId: this.employeeId!, username: this.username, role: this.role, temporaryPassword: this.password }) :
      this.mode() === 'reset' ? this.service.reset(this.selected()!.id, this.password) : this.service.update(this.selected()!.id, this.role, this.enabled);
    this.busy.set(true); this.error.set('');
    action.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        this.busy.set(false);
        if (!result.success) { this.error.set(result.message || 'Unable to save account.'); return; }
        this.success.set(result.message || 'Account updated.'); this.close(); this.load();
      }, error: e => { this.busy.set(false); this.password = ''; this.confirmation = ''; this.error.set(e.error?.message || 'Unable to save account. Please retry.'); }
    });
  }
}
