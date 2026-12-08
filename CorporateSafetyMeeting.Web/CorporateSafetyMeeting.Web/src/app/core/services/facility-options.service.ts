import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
export interface FacilityChoice {
  id: number;
  name: string;
  path: string;
  active: boolean;
  ancestorIds: number[];
  typeName: string;
}
export interface FacilityChoices {
  structureVersion: number;
  facilities: FacilityChoice[];
}
export interface MeetingFacilityMappingRow {
  meetingSeriesId: number;
  title: string;
  department: string | null;
  facilityId: number | null;
  active: boolean;
  unmappedMeetings: number;
  token: string;
  matches: FacilityChoice[];
  selected?: boolean;
  selectedFacilityId?: number | null;
  includeExistingMeetings?: boolean;
}
export interface MeetingFacilityMapping {
  structureVersion: number;
  rows: MeetingFacilityMappingRow[];
}
@Injectable({ providedIn: 'root' })
export class FacilityOptionsService {
  private http = inject(HttpClient);
  get() {
    return this.http.get<ApiResponse<FacilityChoices>>(
      environment.apiUrl + '/facility-integration/options',
    );
  }
}
