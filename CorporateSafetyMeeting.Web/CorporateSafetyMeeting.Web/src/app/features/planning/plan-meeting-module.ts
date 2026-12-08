import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PeoplePicker } from './people-picker';
import { PlanMeetingPage } from './plan-meeting';
@NgModule({ declarations: [PlanMeetingPage], imports: [CommonModule, FormsModule, PeoplePicker,
  RouterModule.forChild([{ path: '', component: PlanMeetingPage }])] })
export class PlanMeetingModule {}
