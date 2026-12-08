import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingInsights } from './insights';
@NgModule({declarations:[MeetingInsights],imports:[CommonModule,FormsModule,RouterModule.forChild([{path:'',component:MeetingInsights}])]})
export class MeetingInsightsModule {}
