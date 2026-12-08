import {NgModule} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';
import {MediaTileComponent} from './media-tile';import {RoomDevices} from './room-devices';import {RoomChat} from './room-chat';
@NgModule({declarations:[MediaTileComponent,RoomDevices,RoomChat],imports:[CommonModule,FormsModule],exports:[MediaTileComponent,RoomDevices,RoomChat]})
export class RoomWidgetsModule{}
