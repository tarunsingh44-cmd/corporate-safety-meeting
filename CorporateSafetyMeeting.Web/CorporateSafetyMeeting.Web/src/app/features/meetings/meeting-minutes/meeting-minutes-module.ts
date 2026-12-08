import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingMinutesPage } from './meeting-minutes';
@NgModule({ declarations: [MeetingMinutesPage], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingMinutesPage }])] })
export class MeetingMinutesModule {}
