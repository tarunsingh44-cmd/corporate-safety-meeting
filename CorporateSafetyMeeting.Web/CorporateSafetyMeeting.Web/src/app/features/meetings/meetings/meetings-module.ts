import { SetupTabs } from '../setup-tabs';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Meetings } from './meetings';
@NgModule({ declarations: [Meetings], imports: [SetupTabs, CommonModule, FormsModule,
  RouterModule.forChild([{ path: '', component: Meetings }])] })
export class MeetingsModule {}
