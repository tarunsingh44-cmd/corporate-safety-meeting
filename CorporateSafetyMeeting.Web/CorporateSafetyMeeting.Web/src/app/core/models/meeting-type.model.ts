export interface MeetingType {
  meetingTypeId: number;
  meetingTypeName: string;
  description?: string | null;
  isRecurringAllowed: string;
  isDeleted: string;
  createdOn: string;
  modifiedOn?: string | null;
}