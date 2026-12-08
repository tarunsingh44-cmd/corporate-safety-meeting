import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, map, of, switchMap, throwError } from 'rxjs';
import { AuthService } from './services/auth.service';
import { AccessNotice } from './access-notice';
import { environment } from '../../environments/environment';

export function safeReturnUrl(value: string | null): string {
  return value?.startsWith('/') && !value.startsWith('//') && !/[\\\r\n]/.test(value) &&
    !/^\/(login|setup)(\/|\?|$)/.test(value) ? value : '/dashboard';
}

export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService); const router = inject(Router); const notice = inject(AccessNotice);
  const login = () => router.createUrlTree(['/login'], { queryParams: { returnUrl: safeReturnUrl(state.url) } });
  return auth.load(true).pipe(map(session => {
    if (!session.user) return login();
    if (session.user.mustChangePassword && !/^\/account(?:\?|$)/.test(state.url)) return router.createUrlTree(['/account']);
    const roles = route.data?.['roles'] as string[] | undefined;
    if (!roles || roles.includes(session.user.role)) return true;
    notice.deny(state.url, roles, '/dashboard'); // Explain the redirect instead of silently changing pages.
    return router.createUrlTree(['/dashboard']);
  }), catchError(() => { auth.clear(); return of(login()); }));
};

export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(`${environment.apiUrl}/`)) return next(request);
  const auth = inject(AuthService); const router = inject(Router);
  return auth.load().pipe(switchMap(session => next(/^(GET|HEAD|OPTIONS)$/.test(request.method) ? request :
    request.clone({ setHeaders: { 'X-CSRF-TOKEN': session.csrfToken } }))), catchError(error => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        auth.clear();
        void router.navigate(['/login'], { queryParams: { returnUrl: safeReturnUrl(router.url) } });
      }
      if (error instanceof HttpErrorResponse && error.status === 403 && auth.user()?.mustChangePassword) void router.navigate(['/account']);
      return throwError(() => error);
    }));
};
