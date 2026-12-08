-- Starter lookup values (statuses, modes, roles, priorities, frequencies and standard meeting types).
-- Applied only to a brand-new database, right after 000-baseline.sql. Existing rows are never changed.
-- Organizations can rename, add or retire values afterwards from the database or future admin screens.

--
-- PostgreSQL database dump
--

\restrict dyP8hfNOjNhasUZzosLCJBHxwdZz6ypYSNunRUa5dKEAGv0BsTikgH1M8QkV8Fw

-- Dumped from database version 18.3
-- Dumped by pg_dump version 18.3

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Data for Name: ActionItemStatusMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."ActionItemStatusMaster" ("ActionItemStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Open', 'New Action Item', 1, 'N', '2026-07-19 19:25:17.107898') ON CONFLICT DO NOTHING;
INSERT INTO public."ActionItemStatusMaster" ("ActionItemStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'In Progress', 'Work in Progress', 2, 'N', '2026-07-19 19:25:17.107898') ON CONFLICT DO NOTHING;
INSERT INTO public."ActionItemStatusMaster" ("ActionItemStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Completed', 'Completed', 3, 'N', '2026-07-19 19:25:17.107898') ON CONFLICT DO NOTHING;
INSERT INTO public."ActionItemStatusMaster" ("ActionItemStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Cancelled', 'Cancelled', 4, 'N', '2026-07-19 19:25:17.107898') ON CONFLICT DO NOTHING;
INSERT INTO public."ActionItemStatusMaster" ("ActionItemStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'Overdue', 'Past Due Date', 5, 'N', '2026-07-19 19:25:17.107898') ON CONFLICT DO NOTHING;


--
-- Data for Name: AgendaStatusMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."AgendaStatusMaster" ("AgendaStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Pending', 'Not Started', 1, 'N', '2026-07-19 19:25:25.931336') ON CONFLICT DO NOTHING;
INSERT INTO public."AgendaStatusMaster" ("AgendaStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'In Progress', 'Currently Discussing', 2, 'N', '2026-07-19 19:25:25.931336') ON CONFLICT DO NOTHING;
INSERT INTO public."AgendaStatusMaster" ("AgendaStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Completed', 'Completed', 3, 'N', '2026-07-19 19:25:25.931336') ON CONFLICT DO NOTHING;
INSERT INTO public."AgendaStatusMaster" ("AgendaStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Skipped', 'Skipped During Meeting', 4, 'N', '2026-07-19 19:25:25.931336') ON CONFLICT DO NOTHING;
INSERT INTO public."AgendaStatusMaster" ("AgendaStatusId", "StatusName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'Deferred', 'Deferred to Future Meeting', 5, 'N', '2026-07-19 19:25:25.931336') ON CONFLICT DO NOTHING;


--
-- Data for Name: AttendanceStatusMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."AttendanceStatusMaster" ("AttendanceStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Present', 'Present in Meeting', 'N', '2026-07-19 19:18:05.164007') ON CONFLICT DO NOTHING;
INSERT INTO public."AttendanceStatusMaster" ("AttendanceStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Absent', 'Did Not Attend', 'N', '2026-07-19 19:18:05.164007') ON CONFLICT DO NOTHING;
INSERT INTO public."AttendanceStatusMaster" ("AttendanceStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Late', 'Joined Late', 'N', '2026-07-19 19:18:05.164007') ON CONFLICT DO NOTHING;
INSERT INTO public."AttendanceStatusMaster" ("AttendanceStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Excused', 'Excused Absence', 'N', '2026-07-19 19:18:05.164007') ON CONFLICT DO NOTHING;


--
-- Data for Name: InvitationStatusMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."InvitationStatusMaster" ("InvitationStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (6, 'Pending', 'Invitation Sent', 'N', '2026-07-19 19:17:54.204731') ON CONFLICT DO NOTHING;
INSERT INTO public."InvitationStatusMaster" ("InvitationStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (7, 'Accepted', 'Invitation Accepted', 'N', '2026-07-19 19:17:54.204731') ON CONFLICT DO NOTHING;
INSERT INTO public."InvitationStatusMaster" ("InvitationStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (8, 'Declined', 'Invitation Declined', 'N', '2026-07-19 19:17:54.204731') ON CONFLICT DO NOTHING;
INSERT INTO public."InvitationStatusMaster" ("InvitationStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (9, 'Tentative', 'Tentative Response', 'N', '2026-07-19 19:17:54.204731') ON CONFLICT DO NOTHING;
INSERT INTO public."InvitationStatusMaster" ("InvitationStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (10, 'Expired', 'Invitation Expired', 'N', '2026-07-19 19:17:54.204731') ON CONFLICT DO NOTHING;


--
-- Data for Name: MeetingModeMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."MeetingModeMaster" ("MeetingModeId", "MeetingModeName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Online', 'Video Conference', 'N', '2026-07-19 19:14:33.72417', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingModeMaster" ("MeetingModeId", "MeetingModeName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Physical', 'Physical Meeting', 'N', '2026-07-19 19:14:33.72417', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingModeMaster" ("MeetingModeId", "MeetingModeName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Hybrid', 'Physical + Online', 'N', '2026-07-19 19:14:33.72417', NULL) ON CONFLICT DO NOTHING;


--
-- Data for Name: MeetingStatusMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Draft', 'Meeting Draft', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Scheduled', 'Meeting Scheduled', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Active', 'Meeting Started', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Completed', 'Meeting Completed', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'Cancelled', 'Meeting Cancelled', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingStatusMaster" ("MeetingStatusId", "StatusName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (6, 'Closed', 'Meeting Closed', 'N', '2026-07-19 19:15:12.827281', NULL) ON CONFLICT DO NOTHING;


--
-- Data for Name: MeetingType; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Safety Committee Meeting', 'Periodic safety committee meeting', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Incident Review Meeting', 'Meeting conducted after an incident', 'N', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Toolbox Talk', 'Short daily or shift safety briefing', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Near Miss Discussion', 'Review of reported near miss cases', 'N', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'CAPA Review', 'Review corrective and preventive actions', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (6, 'Audit Review', 'Internal or external audit review', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (7, 'Emergency Preparedness', 'Emergency response and mock drill planning', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."MeetingType" ("MeetingTypeId", "MeetingTypeName", "Description", "IsRecurringAllowed", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (8, 'Management Review', 'Top management safety review meeting', 'Y', 'N', '2026-07-19 19:13:39.683573', NULL) ON CONFLICT DO NOTHING;


--
-- Data for Name: MeetingTemplate; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: ParticipantRoleMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Host', 'Meeting Creator', 'N', '2026-07-19 19:15:45.843537', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Co Host', 'Can Start/End Meeting', 'N', '2026-07-19 19:15:45.843537', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Presenter', 'Agenda Presenter', 'N', '2026-07-19 19:15:45.843537', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Participant', 'Regular Participant', 'N', '2026-07-19 19:15:45.843537', NULL) ON CONFLICT DO NOTHING;
INSERT INTO public."ParticipantRoleMaster" ("ParticipantRoleId", "RoleName", "Description", "IsDeleted", "CreatedOn", "ModifiedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'Observer', 'View Only', 'N', '2026-07-19 19:15:45.843537', NULL) ON CONFLICT DO NOTHING;


--
-- Data for Name: PriorityMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."PriorityMaster" ("PriorityId", "PriorityName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Low', 'Low Priority', 1, 'N', '2026-07-19 19:25:10.116853') ON CONFLICT DO NOTHING;
INSERT INTO public."PriorityMaster" ("PriorityId", "PriorityName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Medium', 'Medium Priority', 2, 'N', '2026-07-19 19:25:10.116853') ON CONFLICT DO NOTHING;
INSERT INTO public."PriorityMaster" ("PriorityId", "PriorityName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'High', 'High Priority', 3, 'N', '2026-07-19 19:25:10.116853') ON CONFLICT DO NOTHING;
INSERT INTO public."PriorityMaster" ("PriorityId", "PriorityName", "Description", "SortOrder", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Critical', 'Critical Priority', 4, 'N', '2026-07-19 19:25:10.116853') ON CONFLICT DO NOTHING;


--
-- Data for Name: RecurrenceFrequencyMaster; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (1, 'Daily', 'Occurs Every Day', 'N', '2026-07-19 19:18:18.275054') ON CONFLICT DO NOTHING;
INSERT INTO public."RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (2, 'Weekly', 'Occurs Every Week', 'N', '2026-07-19 19:18:18.275054') ON CONFLICT DO NOTHING;
INSERT INTO public."RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (3, 'Monthly', 'Occurs Every Month', 'N', '2026-07-19 19:18:18.275054') ON CONFLICT DO NOTHING;
INSERT INTO public."RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (4, 'Quarterly', 'Occurs Every Quarter', 'N', '2026-07-19 19:18:18.275054') ON CONFLICT DO NOTHING;
INSERT INTO public."RecurrenceFrequencyMaster" ("RecurrenceFrequencyId", "FrequencyName", "Description", "IsDeleted", "CreatedOn") OVERRIDING SYSTEM VALUE VALUES (5, 'Yearly', 'Occurs Every Year', 'N', '2026-07-19 19:18:18.275054') ON CONFLICT DO NOTHING;


--
-- Name: ActionItemStatusMaster_ActionItemStatusId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ActionItemStatusMaster_ActionItemStatusId_seq"', 5, true);


--
-- Name: AgendaStatusMaster_AgendaStatusId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."AgendaStatusMaster_AgendaStatusId_seq"', 5, true);


--
-- Name: AttendanceStatusMaster_AttendanceStatusId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."AttendanceStatusMaster_AttendanceStatusId_seq"', 4, true);


--
-- Name: InvitationStatusMaster_InvitationStatusId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."InvitationStatusMaster_InvitationStatusId_seq"', 10, true);


--
-- Name: MeetingModeMaster_MeetingModeId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."MeetingModeMaster_MeetingModeId_seq"', 3, true);


--
-- Name: MeetingStatusMaster_MeetingStatusId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."MeetingStatusMaster_MeetingStatusId_seq"', 6, true);


--
-- Name: MeetingTemplate_MeetingTemplateId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."MeetingTemplate_MeetingTemplateId_seq"', 1, false);


--
-- Name: MeetingType_MeetingTypeId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."MeetingType_MeetingTypeId_seq"', 8, true);


--
-- Name: ParticipantRoleMaster_ParticipantRoleId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."ParticipantRoleMaster_ParticipantRoleId_seq"', 5, true);


--
-- Name: PriorityMaster_PriorityId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."PriorityMaster_PriorityId_seq"', 4, true);


--
-- Name: RecurrenceFrequencyMaster_RecurrenceFrequencyId_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public."RecurrenceFrequencyMaster_RecurrenceFrequencyId_seq"', 6, true);


--
-- PostgreSQL database dump complete
--

\unrestrict dyP8hfNOjNhasUZzosLCJBHxwdZz6ypYSNunRUa5dKEAGv0BsTikgH1M8QkV8Fw

