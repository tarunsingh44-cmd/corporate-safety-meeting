import {NgModule} from '@angular/core';import {CommonModule} from '@angular/common';import {RouterModule} from '@angular/router';import {MeetingEmailPage} from './email';
@NgModule({declarations:[MeetingEmailPage],imports:[CommonModule,RouterModule.forChild([{path:'',component:MeetingEmailPage}])]})export class MeetingEmailModule{}
