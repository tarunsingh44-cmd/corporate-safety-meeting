import { AccessNotice } from './access-notice';
import { Observable } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter, Router } from '@angular/router';
import { AuthService } from './services/auth.service';
import { authGuard, safeReturnUrl, sessionInterceptor } from './auth';

const user = { username: 'owner', employeeId: 31, employeeName: 'Owner', employeeCode: 'EMP31', role: 'Administrator' };
const session = { setupRequired: false, setupAvailable: false, user: null, csrfToken: 'guest-token' };
const response = <T>(data: T) => ({ success: true, data });

describe('Authentication', () => {
  let auth: AuthService; let http: HttpTestingController; let client: HttpClient;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([sessionInterceptor])),
      provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService); http = TestBed.inject(HttpTestingController); client = TestBed.inject(HttpClient);
  });
  afterEach(() => { http.verify(); vi.restoreAllMocks(); });

  it('shares concurrent session initialization without exposing a password or bearer token', () => {
    let received = 0; auth.load().subscribe(() => received++); auth.load().subscribe(() => received++);
    http.expectOne('/api/auth/session').flush(response(session));
    expect(received).toBe(2); expect(auth.user()).toBeNull();
    auth.load().subscribe(); http.expectNone('/api/auth/session');
  });
  it('uses the anonymous CSRF token for login and the renewed token for workspace writes', () => {
    auth.login('owner', 'long password').subscribe();
    http.expectOne('/api/auth/session').flush(response(session));
    const login = http.expectOne('/api/auth/login');
    expect(login.request.headers.get('X-CSRF-TOKEN')).toBe('guest-token');
    login.flush(response({ user, csrfToken: 'owner-token' }));
    expect(auth.user()?.employeeId).toBe(31);
    client.post('/api/MeetingSeries', {}).subscribe();
    const write = http.expectOne('/api/MeetingSeries');
    expect(write.request.headers.get('X-CSRF-TOKEN')).toBe('owner-token'); write.flush(response({}));
  });
  it('does not send the CSRF token to external URLs', () => {
    client.post('https://example.invalid/service', {}).subscribe();
    const external = http.expectOne('https://example.invalid/service');
    expect(external.request.headers.has('X-CSRF-TOKEN')).toBe(false); external.flush({});
    http.expectNone('/api/auth/session');
  });
  it('clears expired sessions and redirects to sign-in with the current workspace route', () => {
    const router = TestBed.inject(Router); const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    client.get('/api/MeetingSeries').subscribe({ error: () => {} });
    http.expectOne('/api/auth/session').flush(response({ ...session, user }));
    http.expectOne('/api/MeetingSeries').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(auth.user()).toBeNull(); expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
  });
  it('keeps the session on a network failure during logout and clears it after successful logout', () => {
    auth.load().subscribe(); http.expectOne('/api/auth/session').flush(response({ ...session, user }));
    auth.logout().subscribe({ error: () => {} });
    http.expectOne('/api/auth/logout').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(auth.user()).toEqual(user);
    auth.logout().subscribe(); http.expectOne('/api/auth/logout').flush(response(null));
    expect(auth.user()).toBeNull(); expect(auth.session()).toBeNull();
  });
  it('clears local identity after a password change', () => {
    auth.changePassword('current password', 'new long password').subscribe();
    http.expectOne('/api/auth/session').flush(response({ ...session, user }));
    const change = http.expectOne('/api/auth/password');
    expect(change.request.body).toEqual({ currentPassword: 'current password', newPassword: 'new long password' });
    change.flush(response(null)); expect(auth.session()).toBeNull();
  });
  it('allows only local return routes and avoids sign-in loops', () => {
    for (const value of [null, 'https://example.invalid', '//example.invalid', '/\\example.invalid', '/login?returnUrl=/login'])
      expect(safeReturnUrl(value)).toBe('/dashboard');
    expect(safeReturnUrl('/participants?occurrenceId=42')).toBe('/participants?occurrenceId=42');
  });
});

 describe('Workspace route permissions', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] }));
  for (const item of [
    { role: 'Employee', path: '/accounts', roles: ['Administrator'], expected: '/dashboard' },
    { role: 'Employee', path: '/meetings', roles: ['Administrator','Organizer'], expected: '/dashboard' },
    { role: 'Organizer', path: '/meetings', roles: ['Administrator','Organizer'], expected: true },
    { role: 'Administrator', path: '/accounts', roles: ['Administrator'], expected: true },
    { role: 'Administrator', path: '/employees', roles: ['Administrator'], expected: true },
    { role: 'Organizer', path: '/employees', roles: ['Administrator'], expected: '/dashboard' },
    { role: 'Employee', path: '/employees', roles: ['Administrator'], expected: '/dashboard' },
    { role: 'Employee', path: '/dashboard', change: true, expected: '/account' },
    { role: 'Employee', path: '/accounts', change: true, expected: '/account' },
    { role: 'Employee', path: '/account', change: true, expected: true }
  ]) it('guards ' + item.role + ' ' + item.path + ' temporary=' + !!item.change, () => {
    let result: boolean | UrlTree | undefined;
    const guard = TestBed.runInInjectionContext(() => authGuard({ data: { roles: item.roles } } as unknown as ActivatedRouteSnapshot, { url: item.path } as RouterStateSnapshot)) as Observable<boolean | UrlTree>;
    guard.subscribe(value => result = value);
    TestBed.inject(HttpTestingController).expectOne('/api/auth/session').flush(response({ ...session, user: { ...user, role: item.role, mustChangePassword: !!item.change } }));
    expect(typeof result === 'boolean' ? result : TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(item.expected);
    // A role redirect is explained on the page the person lands on; other outcomes leave no message.
    const message = TestBed.inject(AccessNotice).message();
    if (item.expected === '/dashboard') expect(message).toContain(item.roles!.length === 1 ? 'available to administrators only' : 'available to administrators and organizers only');
    else expect(message).toBe('');
    TestBed.inject(HttpTestingController).verify();
  });
});
