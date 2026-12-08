import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MeetingRoom } from './meeting-room';
import { RoomWidgetsModule } from './room-widgets-module';

@NgModule({ declarations: [MeetingRoom], imports: [CommonModule, FormsModule, RoomWidgetsModule, RouterModule.forChild([{ path: '', component: MeetingRoom }])] })
export class MeetingRoomModule {}
