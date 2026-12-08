import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { safeReturnUrl } from '../../core/auth';

@Component({ selector: 'app-login', standalone: false, templateUrl: './login.html', styleUrl: './login.css' })
export class Login implements OnInit {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly busy = signal(false);
  readonly ready = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly showPassword = signal(false);
  username = ''; password = ''; confirmPassword = ''; setupKey = ''; displayName = ''; email = ''; employeeCode = '';

  ngOnInit(): void { this.load(); }
  load(): void {
    this.busy.set(true); this.error.set('');
    this.auth.load(true).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: session => { this.ready.set(true); if (session.user) void this.router.navigateByUrl(this.returnUrl()); },
      error: () => { this.ready.set(false); this.error.set('Unable to connect to sign-in. Check that the API is running, then retry.'); }
    });
  }
  submit(): void {
    if (this.busy() || !this.ready()) return;
    const setup = this.auth.session()?.setupRequired;
    if (setup && this.password !== this.confirmPassword) { this.error.set('The passwords do not match.'); return; }
    this.error.set(''); this.busy.set(true);
    const action: Observable<unknown> = setup ? this.auth.setup({ setupKey: this.setupKey, username: this.username, password: this.password,
      displayName: this.displayName, email: this.email, employeeCode: this.employeeCode || undefined }) :
      this.auth.login(this.username, this.password);
    action.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.password = ''; this.confirmPassword = ''; this.setupKey = ''; this.showPassword.set(false);
        if (setup) { this.message.set('Your administrator account is ready. Sign in to open your workspace.'); this.load(); }
        else void this.router.navigateByUrl(this.returnUrl());
      },
      error: error => {
        this.password = ''; this.confirmPassword = ''; this.showPassword.set(false);
        this.error.set(error.error?.message || 'Unable to sign in. Please try again.');
        if (error.status === 403) this.auth.load(true).subscribe({ error: () => {} });
      }
    });
  }
  private returnUrl(): string { if (this.auth.user()?.mustChangePassword) return '/account'; return safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')); }
}
