import { Injectable, signal } from '@angular/core';

const PAGES: Record<string, string> = {
  employees: 'Employees', accounts: 'Employee accounts', facilities: 'Facilities', meetings: 'Meeting series', schedules: 'Schedules',
  recurrence: 'Recurrence', participants: 'Participants', 'plan-meeting': 'Plan a meeting', insights: 'Insights',
  'meeting-invitations': 'Invitations', 'meeting-guests': 'External guests', 'meeting-email': 'Email delivery',
};

// Explains a redirect: someone opened a page their role cannot use and was taken to Overview instead.
// Shown once, on the page they land on; it disappears when they move on or close it.
@Injectable({ providedIn: 'root' })
export class AccessNotice {
  readonly message = signal('');
  private shownOn = '';

  deny(url: string, roles: string[], landing: string): void {
    const segment = url.replace(/^\//, '').split(/[/?#]/)[0];
    const page = PAGES[segment] ?? 'That page';
    const who = roles.length === 1 && roles[0] === 'Administrator' ? 'administrators'
      : roles.includes('Administrator') && roles.includes('Organizer') && roles.length === 2 ? 'administrators and organizers'
      : roles.map(r => r.toLowerCase() + 's').join(' and ');
    this.message.set(`${page} is available to ${who} only, so you were taken to ${landing === '/dashboard' ? 'Overview' : 'this page'}. Ask an administrator if you need access.`);
    this.shownOn = landing;
  }
  // Called on every navigation: keeps the notice on the landing page, clears it anywhere else.
  navigated(url: string): void { if (this.message() && !url.startsWith(this.shownOn)) this.clear(); }
  clear(): void { this.message.set(''); this.shownOn = ''; }
}
