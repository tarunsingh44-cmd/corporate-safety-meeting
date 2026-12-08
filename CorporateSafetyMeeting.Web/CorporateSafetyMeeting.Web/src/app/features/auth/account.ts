import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';

@Component({ selector: 'app-account', standalone: false, templateUrl: './account.html' })
export class Account {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly busy = signal(false); readonly error = signal('');
  currentPassword = ''; newPassword = ''; confirmation = '';
  save(): void {
    if (this.busy()) return;
    if (this.newPassword !== this.confirmation) { this.error.set('The new passwords do not match.'); return; }
    this.busy.set(true); this.error.set('');
    this.auth.changePassword(this.currentPassword, this.newPassword).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.currentPassword = ''; this.newPassword = ''; this.confirmation = ''; void this.router.navigate(['/login']); },
      error: error => {
        this.currentPassword = '';
        this.error.set(error.error?.message || 'Unable to change your password.');
        if (error.status === 401) { this.auth.clear(); void this.router.navigate(['/login']); }
      }
    });
  }
}
