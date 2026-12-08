import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export type SetupStep = 'series' | 'schedules' | 'recurrence' | 'participants';

// The four "Meeting setup" pages in their natural order, with a reminder that Plan a meeting does all of it at once.
@Component({
  selector: 'app-setup-tabs',
  standalone: true,
  imports: [RouterLink],
  template: `
    <nav class="setup-tabs" aria-label="Meeting setup steps">
      <p class="setup-intro"><strong>Meeting setup</strong> <span>For most meetings, <a routerLink="/plan-meeting">Plan a meeting</a> does all four steps on one page.</span></p>
      <ol>
        @for (step of steps; track step.key) {
          <li><a [routerLink]="step.path" [class.current]="step.key === current()" [attr.aria-current]="step.key === current() ? 'page' : null">
            <span class="number" aria-hidden="true">{{ $index + 1 }}</span><span><b>{{ step.label }}</b><small>{{ step.hint }}</small></span></a></li>
        }
      </ol>
    </nav>`,
  styles: [`
    .setup-tabs{background:#fff;border:1px solid var(--border);border-radius:var(--radius);box-shadow:var(--shadow);padding:16px 18px;margin-bottom:26px}
    .setup-intro{margin:0 0 12px;font-size:.875rem}.setup-intro strong{color:var(--ink);margin-right:6px}
    ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
    ol a{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;text-decoration:none;color:var(--ink);border:1px solid transparent;height:100%}
    ol a:hover{background:var(--canvas)}
    ol a.current{background:var(--accent-soft);border-color:#bfe0d3}
    .number{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:#eef2f6;color:#4b5d72;font-size:.8125rem;font-weight:700;flex-shrink:0}
    ol a.current .number{background:var(--accent);color:#fff}
    b{display:block;font-size:.875rem;font-weight:650}small{display:block;font-size:.75rem;line-height:1.4}
    @media(max-width:900px){ol{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:480px){small{display:none}}`]
})
export class SetupTabs {
  readonly current = input.required<SetupStep>();
  readonly steps = [
    { key: 'series', path: '/meetings', label: 'Series', hint: 'Title, type and format' },
    { key: 'schedules', path: '/schedules', label: 'Dates & place', hint: 'When and where it happens' },
    { key: 'recurrence', path: '/recurrence', label: 'Repeat & create', hint: 'Repeat rule, then create the meetings' },
    { key: 'participants', path: '/participants', label: 'People', hint: 'Who attends each meeting' },
  ] as const;
}
