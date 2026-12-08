import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingAttendancePage } from './meeting-attendance';
import { RollCallPanel } from './roll-call-panel';

@NgModule({ declarations: [MeetingAttendancePage], imports: [RollCallPanel, CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingAttendancePage }])] })
export class MeetingAttendanceModule {}
