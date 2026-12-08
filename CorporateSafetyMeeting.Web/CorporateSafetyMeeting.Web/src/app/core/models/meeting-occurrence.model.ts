export interface MeetingOccurrence {
  facilityId?:number|null; facilityPath?:string|null; facilityAncestorIds?:number[];
  meetingOccurrenceId: number;
  meetingSeriesId: number;
  /** IANA zone of the scheduled clock times, for example Asia/Kolkata. */
  timeZone?: string;
  /** Not started and past its latest allowed start: reschedule or cancel. */
  isOverdue?: boolean;
  /** UTC instants between which Start is allowed. */
  startAvailableFromUtc?: string | null;
  startAvailableUntilUtc?: string | null;
  meetingCode: string;
  meetingTitle?: string;

  occurrenceDate: string;

  scheduledStartDateTime: string;
  scheduledEndDateTime: string;

  actualStartDateTime: string | null;
  actualEndDateTime: string | null;

  meetingStatusId: number;
  statusName: string;

  meetingLink: string | null;
  physicalLocation: string | null;

  createdBy: number;
  createdOn: string;
  cancelledBy?: number | null;
  cancelledOn?: string | null;
  cancellationReason?: string | null;
  modifiedBy?: number | null;
  modifiedOn?: string | null;
  canManageParticipants?: boolean;
  allowedActions?: MeetingLifecycleAction[];
}

export type MeetingLifecycleAction = 'start' | 'end' | 'cancel' | 'reschedule';

/** Overview groups. today = scheduled today; week = today and the next 6 days; upcoming = in progress, today and later. */
export type MeetingOverviewView = 'today' | 'week' | 'upcoming' | 'active' | 'overdue' | 'past' | 'all';
export interface MeetingOverviewQuery { view: MeetingOverviewView; status?: string; search?: string; from?: string; to?: string; page: number; pageSize: number; today: string; }
export interface MeetingOverviewCounts { today: number; week: number; upcoming: number; active: number; overdue: number; past: number; all: number; }
export interface MeetingOverviewPage { today: string; view: MeetingOverviewView; counts: MeetingOverviewCounts; featured: MeetingOccurrence | null; items: MeetingOccurrence[]; total: number; page: number; pageSize: number; }
export interface MeetingLifecycleEvent {
  meetingAuditLogId: number;
  actionType: string;
  changedBy: number;
  changedByName: string;
  changedOn: string | null;
  remarks: string | null;
  oldValue: unknown;
  newValue: unknown;
}
