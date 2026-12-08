import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { Dashboard } from './features/dashboard/dashboard';


import { authGuard } from './core/auth';
import { Login } from './features/auth/login';
import { Account } from './features/auth/account';

// Each page's title (shown in the header and the browser tab) comes from its route.
const routes: Routes = [
  { path: 'facilities', title: 'Facilities & chat', canActivate: [authGuard], data: { roles: ['Administrator'] }, loadChildren: () => import('./features/facilities/facilities-module').then(m => m.FacilitiesModule) },
  { path: 'chat', title: 'Chat', canActivate: [authGuard], loadChildren: () => import('./features/facilities/chat-module').then(m => m.ChatModule) },
  { path: 'my-actions', title: 'My action items', canActivate: [authGuard], loadChildren: () => import('./features/my-work/my-work-module').then(m => m.MyWorkModule) },
  { path: 'incidents', title: 'Incidents', canActivate: [authGuard], loadChildren: () => import('./features/incidents/incidents-module').then(m => m.IncidentsModule) },
  { path: 'meeting-guests/:id', title: 'External guests', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/guests/meeting-guests-module').then(m => m.MeetingGuestsModule) },
  { path: 'guest', title: 'Meeting room', loadChildren: () => import('./features/guests/guest-room-module').then(m => m.GuestRoomModule) },
  { path: 'meeting-email/:id', title: 'Email delivery', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/email/email-module').then(m => m.MeetingEmailModule) },
  { path: 'insights', title: 'Insights', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/insights/insights-module').then(m => m.MeetingInsightsModule) },
  { path: 'meeting-report/:id', title: 'Meeting report', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-report/meeting-report-module').then(m => m.MeetingReportModule) },
  { path: 'attendance-report/:id', title: 'Attendance report', canActivate: [authGuard], loadChildren: () => import('./features/meetings/attendance-report/attendance-report-module').then(m => m.AttendanceReportModule) },
  { path: 'meeting-invitations/:id', title: 'Invitations', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/invitations/invitations-module').then(m => m.MeetingInvitationsModule) },
  { path: 'inbox', title: 'Inbox', canActivate: [authGuard], loadChildren: () => import('./features/invitations/invitations-module').then(m => m.InboxModule) },
  { path: 'meeting-actions/:id', title: 'Action items', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-actions/meeting-actions-module').then(m => m.MeetingActionsModule) },
  { path: 'meeting-minutes/:id', title: 'Minutes', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-minutes/meeting-minutes-module').then(m => m.MeetingMinutesModule) },
  { path: 'meeting-agenda/:id', title: 'Agenda', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-agenda/meeting-agenda-module').then(m => m.MeetingAgendaModule) },
  { path: 'employees', title: 'Employees', canActivate: [authGuard], data: { roles: ['Administrator'] }, loadChildren: () => import('./features/employees/employees-module').then(m => m.EmployeesModule) },
  { path: 'meeting-attendance/:id', title: 'Attendance', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-attendance/meeting-attendance-module').then(m => m.MeetingAttendanceModule) },
  { path: 'meeting-room/:id', title: 'Meeting room', canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-room/meeting-room-module').then(m => m.MeetingRoomModule) },
  { path: 'accounts', title: 'Employee accounts', canActivate: [authGuard], data: { roles: ['Administrator'] }, loadChildren: () => import('./features/auth/accounts-module').then(m => m.AccountsModule) },
  { path: 'login', title: 'Sign in', component: Login },
  { path: 'account', title: 'Account', component: Account, canActivate: [authGuard] },
  // Planning pages load on demand to keep the start-up bundle small.
  { path: 'plan-meeting', title: 'Plan a meeting', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/planning/plan-meeting-module').then(m => m.PlanMeetingModule) },
  { path: 'recurrence', title: 'Recurrence', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/meetings/meeting-recurrence/meeting-recurrence-module').then(m => m.MeetingRecurrenceModule) },
  { path: 'schedules', title: 'Schedules', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/meetings/meeting-schedules/meeting-schedules-module').then(m => m.MeetingSchedulesModule) },
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },

  {
    path: 'dashboard', title: 'Overview',
    component: Dashboard, canActivate: [authGuard]
  },

  {
  path: 'meeting-details/:id', title: 'Meeting details',
  canActivate: [authGuard], loadChildren: () => import('./features/meetings/meeting-details/meeting-details-module').then(m => m.MeetingDetailsModule)
  },

  { path: 'participants', title: 'Participants', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/participants/meeting-participants/meeting-participants-module').then(m => m.MeetingParticipantsModule) },

  { path: 'meetings', title: 'Meeting series', canActivate: [authGuard], data: { roles: ['Administrator', 'Organizer'] }, loadChildren: () => import('./features/meetings/meetings/meetings-module').then(m => m.MeetingsModule) }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
