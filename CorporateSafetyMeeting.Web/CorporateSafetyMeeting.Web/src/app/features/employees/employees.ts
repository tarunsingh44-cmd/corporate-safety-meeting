import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import {
  FacilityChoices,
  FacilityOptionsService,
} from '../../core/services/facility-options.service';
import {
  EmployeeInput,
  EmployeeRecord,
  EmployeesService,
} from '../../core/services/employees.service';

const emptyForm = (): EmployeeInput => ({
  employeeName: '',
  employeeCode: '',
  email: '',
  phoneNumber: '',
  department: '',
  designation: '',
  plant: '',
  reportingManager: '',
});

@Component({
  selector: 'app-employees',
  standalone: false,
  templateUrl: './employees.html',
  styleUrl: './employees.css',
})
export class EmployeesPage implements OnInit {
  private readonly service = inject(EmployeesService);
  private readonly facilityApi = inject(FacilityOptionsService);
  readonly facilities = signal<FacilityChoices | null>(null);
  readonly facilityFilter = signal<number | null>(null);
  readonly filteredFacilityIds = computed(
    () =>
      new Set(
        this.facilities()
          ?.facilities.filter(
            (f) => f.id === this.facilityFilter() || f.ancestorIds.includes(this.facilityFilter()!),
          )
          .map((f) => f.id) ?? [],
      ),
  );
  readonly formFacilities = computed(
    () =>
      this.facilities()?.facilities.filter(
        (f) => f.active || f.id === this.selected()?.primaryFacilityId,
      ) ?? [],
  );
  private readonly destroy = inject(DestroyRef);
  private readonly router = inject(Router);
  readonly employees = signal<EmployeeRecord[]>([]);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly search = signal('');
  readonly filter = signal<'active' | 'archived' | 'all'>('active');
  readonly editing = signal(false);
  readonly selected = signal<EmployeeRecord | null>(null);
  readonly confirmation = signal<{ employee: EmployeeRecord; active: boolean } | null>(null);
  readonly saved = signal<EmployeeRecord | null>(null);
  readonly activeCount = computed(() => this.employees().filter((e) => e.isActive).length);
  readonly needsLogin = computed(
    () => this.employees().filter((e) => e.isActive && e.accountId === null).length,
  );
  readonly archivedCount = computed(() => this.employees().filter((e) => !e.isActive).length);
  readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.employees().filter(
      (e) =>
        (!this.facilityFilter() ||
          e.facilityIds?.some((id) => this.filteredFacilityIds().has(id))) &&
        (this.filter() === 'all' || e.isActive === (this.filter() === 'active')) &&
        [e.employeeName, e.employeeCode, e.email, e.department, e.designation, e.plant, e.username]
          .join(' ')
          .toLowerCase()
          .includes(text),
    );
  });
  form = emptyForm();
  ngOnInit(): void {
    this.load();
  }
  load(): void {
    if (this.busy() || this.editing() || this.confirmation()) return;
    this.busy.set(true);
    this.ready.set(false);
    this.error.set('');
    forkJoin({ people: this.service.list(), facilities: this.facilityApi.get() })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (result) => {
          const response = result.people;
          if (!result.facilities.success || !result.facilities.data) {
            this.error.set('Unable to load facility choices. Refresh employees.');
            return;
          }
          this.facilities.set(result.facilities.data);
          if (!response.success) {
            this.error.set(response.message || 'Unable to load employees.');
            return;
          }
          this.employees.set(response.data ?? []);
          this.ready.set(true);
        },
        error: (e) =>
          this.error.set(e.error?.message || 'Unable to load employees. Check the API and retry.'),
      });
  }
  open(employee?: EmployeeRecord): void {
    if (
      this.busy() ||
      !this.ready() ||
      this.editing() ||
      this.confirmation() ||
      (employee && !employee.isActive)
    )
      return;
    this.selected.set(employee ?? null);
    this.form = employee
      ? this.profile(employee)
      : {
          ...emptyForm(),
          primaryFacilityId: null,
          facilityVersion: this.facilities()?.structureVersion,
          keepPreviousFacility: false,
        };
    this.error.set('');
    this.success.set('');
    this.saved.set(null);
    this.editing.set(true);
  }
  cancel(): void {
    if (this.busy()) return;
    this.editing.set(false);
    this.selected.set(null);
    this.confirmation.set(null);
    this.error.set('');
    this.form = emptyForm();
  }
  private profile(e: EmployeeInput): EmployeeInput {
    return {
      primaryFacilityId: e.primaryFacilityId ?? null,
      facilityVersion: e.facilityVersion,
      keepPreviousFacility: e.keepPreviousFacility ?? false,
      employeeName: e.employeeName.trim(),
      employeeCode: e.employeeCode.trim(),
      email: e.email.trim(),
      phoneNumber: e.phoneNumber?.trim() || null,
      department: e.department?.trim() || null,
      designation: e.designation?.trim() || null,
      plant: e.plant?.trim() || null,
      reportingManager: e.reportingManager?.trim() || null,
    };
  }
  private replace(employee: EmployeeRecord): void {
    this.employees.update((rows) =>
      [...rows.filter((e) => e.employeeId !== employee.employeeId), employee].sort(
        (a, b) => a.employeeName.localeCompare(b.employeeName) || a.employeeId - b.employeeId,
      ),
    );
  }
  save(createLogin = false): void {
    if (this.busy() || !this.ready() || !this.editing()) return;
    const body = this.profile(this.form);
    if (
      !body.employeeName ||
      !body.email ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,49}$/.test(body.employeeCode)
    ) {
      this.error.set(
        'Enter a name, email and employee code. Codes use letters, numbers, dots, underscores or hyphens.',
      );
      return;
    }
    const selected = this.selected();
    const action = selected
      ? this.service.update(selected.employeeId, body, selected.version)
      : this.service.create(body);
    this.busy.set(true);
    this.error.set('');
    action
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!response.success || !response.data) {
            this.error.set(response.message || 'Unable to save this employee.');
            return;
          }
          this.replace(response.data);
          this.facilities.update((f) =>
            f
              ? { ...f, structureVersion: response.data!.facilityVersion ?? f.structureVersion }
              : null,
          );
          this.editing.set(false);
          this.selected.set(null);
          this.form = emptyForm();
          this.saved.set(response.data);
          this.success.set(response.message || 'Employee saved.');
          this.filter.set('active');
          this.search.set('');
          if (createLogin && response.data.accountId === null)
            void this.router.navigate(['/accounts'], {
              queryParams: { employeeId: response.data.employeeId },
            });
        },
        error: (e) =>
          this.error.set(
            e.error?.message ||
              'Unable to save this employee. Your entries are still here; please retry.',
          ),
      });
  }
  ask(employee: EmployeeRecord, active: boolean): void {
    if (
      this.busy() ||
      !this.ready() ||
      this.editing() ||
      this.confirmation() ||
      employee.isOwner ||
      employee.isActive === active
    )
      return;
    this.error.set('');
    this.success.set('');
    this.saved.set(null);
    this.confirmation.set({ employee, active });
  }
  confirm(): void {
    const action = this.confirmation();
    if (!action || this.busy() || action.employee.isOwner) return;
    this.busy.set(true);
    this.error.set('');
    this.service
      .changeStatus(action.employee.employeeId, action.active, action.employee.version)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!response.success || !response.data) {
            this.error.set(response.message || 'Unable to change employee status.');
            return;
          }
          this.replace(response.data);
          this.confirmation.set(null);
          this.success.set(response.message || 'Employee updated.');
          this.saved.set(response.data.isActive ? response.data : null);
          if (action.active) {
            this.filter.set('active');
            this.search.set('');
          }
        },
        error: (e) =>
          this.error.set(e.error?.message || 'Unable to change employee status. Please retry.'),
      });
  }
  loginStatus(employee: EmployeeRecord): string {
    return employee.accountId === null
      ? 'No login'
      : !employee.isActive || !employee.accountEnabled
        ? 'Sign-in disabled'
        : employee.mustChangePassword
          ? 'Password change required'
          : 'Sign-in enabled';
  }
}
