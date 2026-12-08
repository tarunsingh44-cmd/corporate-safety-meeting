import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingDetails } from './meeting-details';

@NgModule({ declarations: [MeetingDetails], imports: [CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: MeetingDetails }])] })
export class MeetingDetailsModule {}
