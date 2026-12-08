export interface MeetingMode {
  meetingModeId: number;
  meetingModeName: string;
  description?: string | null;
  isDeleted: string;
  createdOn: string;
  modifiedOn?: string | null;
}