export interface CreateMeetingParticipant {
  meetingOccurrenceId: number;
  employeeId: number;
  participantRoleId: number;
  invitationStatusId: number;
  attendanceStatusId?: number | null;
  isRequired: string;
  remarks?: string | null;
  createdBy: number;
  modifiedBy?: number;
}
// comment this
