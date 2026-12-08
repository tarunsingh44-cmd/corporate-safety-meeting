export interface MeetingParticipant {

  meetingParticipantId: number;

  meetingOccurrenceId: number;

  meetingCode: string;
  meetingTitle: string;
  employeeName: string;
  employeeCode: string;
  participantRoleName: string;
  invitationStatusName: string;
  attendanceStatusName: string | null;

  employeeId: number;

  participantRoleId: number;

  invitationStatusId: number;

  attendanceStatusId?: number | null;

  isRequired: string;

  joinTime?: string | null;

  leaveTime?: string | null;

  remarks?: string | null;

  isDeleted: string;

  createdBy: number;

  createdOn: string;

  modifiedBy?: number | null;

  modifiedOn?: string | null;

  deletedBy?: number | null;
  deletedOn?: string | null;
  deleteReason?: string | null;
}

export interface NamedMeetingLookup { id: number; name: string; }
