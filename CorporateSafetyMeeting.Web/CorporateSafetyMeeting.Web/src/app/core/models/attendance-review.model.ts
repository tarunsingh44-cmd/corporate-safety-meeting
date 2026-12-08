export interface AttendanceReviewVisit {
  meetingAttendanceId: number; joinedOn: string; leftOn: string | null;
  lastSeenOn: string; closeReason: string | null; durationSeconds: number;
}
export interface AttendanceReviewRecord {
  meetingAttendanceId: number; employeeId: number; attendanceStatusId: number; statusName: string;
  source: 'Room' | 'Manual'; joinTime: string | null; leaveTime: string | null;
  durationMinutes: number | null; visits: AttendanceReviewVisit[];
}
export interface AttendanceReviewPerson {
  employeeId: number; employeeName: string; employeeCode: string; employeeActive: boolean;
  roleName: string | null; assignment: 'Assigned' | 'Removed' | 'Unassigned'; isRequired: boolean;
  isYou: boolean; needsReview: boolean; records: AttendanceReviewRecord[];
  correction?: AttendanceCorrection | null; sourceToken?: string | null;
}
export interface AttendanceReview {
  meetingOccurrenceId: number; meetingCode: string; meetingTitle: string; statusName: string;
  canReviewAll: boolean; asOf: string;
  summary: { assigned: number; recorded: number; notRecorded: number; openVisits: number; needsReview: number };
  people: AttendanceReviewPerson[];
  canCorrect?: boolean; correctionMessage?: string; maxDurationMinutes?: number; reviewedCount?: number;
  correctionStatuses?: { attendanceStatusId: number; statusName: string }[];
}
export interface AttendanceCorrection {
  id: number; revision: number; version: string; state: 'Approved' | 'Withdrawn';
  attendanceStatusId: number; statusName: string; durationMinutes: number | null;
  reason: string; changedByName: string; changedOn: string; sourceChanged: boolean;
}
export interface AttendanceCorrectionRequest {
  version: string | null; sourceToken: string; reason: string; confirmed: boolean;
  attendanceStatusId: number | null; durationMinutes: number | null;
}
export interface AttendanceCorrectionHistory {
  id: number; revision: number; state: string; statusName: string; durationMinutes: number | null;
  reason: string; changedByName: string; changedOn: string;
}
export interface AttendanceCorrectionHistoryPage { items: AttendanceCorrectionHistory[]; nextBeforeId: number | null; }
