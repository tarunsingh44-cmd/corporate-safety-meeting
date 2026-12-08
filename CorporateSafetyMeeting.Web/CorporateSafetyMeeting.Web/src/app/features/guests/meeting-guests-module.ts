import {NgModule} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';import {RouterModule} from '@angular/router';import {MeetingGuests} from './meeting-guests';
@NgModule({declarations:[MeetingGuests],imports:[CommonModule,FormsModule,RouterModule.forChild([{path:'',component:MeetingGuests}])]})export class MeetingGuestsModule{}
