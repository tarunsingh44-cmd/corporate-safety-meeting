export interface Versioned {
  id: number;
  version: number;
  active: boolean;
}
export interface FacilityType extends Versioned {
  code: string;
  name: string;
}
export interface Facility extends FacilityType {
  parentId: number | null;
  typeId: number;
}
export interface Employee {
  employeeId: number;
  employeeName: string;
  employeeCode: string;
  active: boolean;
  canSignIn: boolean;
  plant: string;
  department: string;
}
export interface Assignment extends Versioned {
  employeeId: number;
  facilityId: number;
  isPrimary: boolean;
}
export interface ChatRole extends Versioned {
  name: string;
  permissions: string[];
  rank: number;
}
export interface Grant extends Versioned {
  employeeId: number;
  facilityId: number;
  roleId: number;
  includeDescendants: boolean;
  expiresAt: string | null;
}
export interface Catalog {
  structureVersion: number;
  types: FacilityType[];
  facilities: Facility[];
  employees: Employee[];
  assignments: Assignment[];
  roles: ChatRole[];
  grants: Grant[];
  permissions: string[];
}
export interface Channel extends Versioned {
  name: string;
  facilityId: number;
  kind: string;
  includeDescendants: boolean;
  memberRoleId: number | null;
  facilityPath: string;
  permissions: string[];
  restriction: string | null;
  unread: number;
}
export interface Restriction extends Versioned {
  employeeName?: string;
  employeeId: number;
  facilityId: number | null;
  channelId: number | null;
  kind: string;
  reason: string;
  expiresAt: string | null;
}
export interface AdminChat {
  channels: Channel[];
  restrictions: Restriction[];
}
export interface Mapping {
  structureVersion: number;
  rows: {
    employeeId: number;
    employeeName: string;
    employeeCode: string;
    plant: string;
    department: string;
    sourceVersion: string;
    matches: { id: number; path: string }[];
    status: string;
    selected?: boolean;
  }[];
}
export interface Impact {
  structureVersion: number;
  facilities: { id: number; name: string; active: boolean }[];
  employees: number;
  roleGrants: number;
  channels: number;
}
export interface Audit {
  id: number;
  actorId: number;
  action: string;
  entity: string;
  entityId: number;
  createdOn: string;
}
export interface AccessPreview {
  canRead: boolean;
  permissions: string[];
  rank: number;
  explanation: string;
}
export interface ChatAttachment {
  kind?: 'Image' | 'Document';
  contentType?: string;
  scanStatus?: string;
  scannedOn?: string;
  id: string;
  name: string;
  size: number;
  width: number;
  height: number;
}
export interface ChatMessage {
  purgedOn?: string | null;
  id: number;
  channelId: number;
  senderId: number;
  senderName: string;
  body: string;
  replyToId: number | null;
  mentionIds: number[];
  mentionEveryone: boolean;
  requiresAcknowledgement: boolean;
  pinned: boolean;
  deleted: boolean;
  version: number;
  createdOn: string;
  editedOn: string | null;
  isMine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  parent: { id: number; senderName: string; body: string } | null;
  attachments: ChatAttachment[];
  reactions: { emoji: string; count: number; mine: boolean }[];
  acknowledged: boolean;
  canAcknowledge: boolean;
  acknowledgementTotal: number | null;
  acknowledgementCount: number | null;
}
export interface Member {
  employeeId: number;
  employeeName: string;
  employeeCode: string;
}
export interface Conversation {
  channel: Channel;
  permissions: string[];
  restriction: string | null;
  messages: ChatMessage[];
  pins: ChatMessage[];
  hasMore: boolean;
  nextBefore: number | null;
  members: Member[];
  memberCount: number;
}
export interface Channels {
  employeeId: number;
  channels: Channel[];
  editMinutes: number;
}
export interface Notice {
  id: number;
  messageId: number;
  channelId: number;
  kind: string;
  seenOn: string | null;
  body: string;
  requiresAcknowledgement: boolean;
  acknowledgedOn: string | null;
}
export interface Audience {
  count: number;
  token: string;
  people: Member[];
}
export interface Report {
  id: number;
  messageId: number;
  reporterId: number;
  reason: string;
  snapshotBody: string;
  resolvedOn: string | null;
  resolution: string | null;
  version: number;
}
export interface Moderation {
  reports: Report[];
  restrictions: Restriction[];
}
