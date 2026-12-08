import { SetupTabs } from '../setup-tabs';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingSchedules } from './meeting-schedules';
@NgModule({ declarations: [MeetingSchedules], imports: [SetupTabs, CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingSchedules }])] })
export class MeetingSchedulesModule {}
