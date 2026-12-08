export interface MeetingSeries {
  facilityId?:number|null; facilityPath?:string|null; facilityActive?:boolean; facilityVersion?:number; version?:string;
  meetingSeriesId: number;
  meetingCodePrefix: string;
  title: string;
  meetingTypeId: number;
  meetingModeId: number;
  meetingTemplateId?: number | null;
  department?: string | null;
  description?: string | null;
  isRecurring: string;
  isActive: string;
}
