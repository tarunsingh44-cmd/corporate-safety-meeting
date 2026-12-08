-- Baseline: the original SafetyMeet schema (24 tables) that every numbered update builds on.
-- Applied only to a brand-new, empty database by `npm run db:update` (scripts/db-migrate.mjs).
-- Existing databases already have it; the update tool records it as present without running it.
-- Generated with pg_dump --schema-only --no-owner --no-privileges. Do not edit: add a new numbered update instead.

--
-- PostgreSQL database dump
--

\restrict b7QbBaTe7gewpNaeYyugaePFWqVxaAb5zBMSVL1MbxcIZb2MXgz37VuB8hRqqQF

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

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

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ActionItemStatusMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ActionItemStatusMaster" (
    "ActionItemStatusId" integer NOT NULL,
    "StatusName" character varying(50) NOT NULL,
    "Description" character varying(250),
    "SortOrder" integer,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActionItemStatusMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: ActionItemStatusMaster_ActionItemStatusId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."ActionItemStatusMaster" ALTER COLUMN "ActionItemStatusId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."ActionItemStatusMaster_ActionItemStatusId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: AgendaStatusMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AgendaStatusMaster" (
    "AgendaStatusId" integer NOT NULL,
    "StatusName" character varying(50) NOT NULL,
    "Description" character varying(250),
    "SortOrder" integer,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgendaStatusMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: AgendaStatusMaster_AgendaStatusId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."AgendaStatusMaster" ALTER COLUMN "AgendaStatusId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."AgendaStatusMaster_AgendaStatusId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: AttendanceStatusMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AttendanceStatusMaster" (
    "AttendanceStatusId" integer NOT NULL,
    "StatusName" character varying(100) NOT NULL,
    "Description" character varying(300),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttendanceStatusMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: AttendanceStatusMaster_AttendanceStatusId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."AttendanceStatusMaster" ALTER COLUMN "AttendanceStatusId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."AttendanceStatusMaster_AttendanceStatusId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: Employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Employees" (
    "EmployeeId" integer NOT NULL,
    "EmployeeName" character varying(100) NOT NULL,
    "EmployeeCode" character varying(50) NOT NULL,
    "Email" character varying(255) NOT NULL,
    "PhoneNumber" character varying(20),
    "Department" character varying(100),
    "Designation" character varying(100),
    "Plant" character varying(100),
    "ReportingManager" character varying(100),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar NOT NULL
);


--
-- Name: Employees_EmployeeId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."Employees" ALTER COLUMN "EmployeeId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."Employees_EmployeeId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: InvitationStatusMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."InvitationStatusMaster" (
    "InvitationStatusId" integer NOT NULL,
    "StatusName" character varying(100) NOT NULL,
    "Description" character varying(300),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvitationStatusMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: InvitationStatusMaster_InvitationStatusId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."InvitationStatusMaster" ALTER COLUMN "InvitationStatusId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."InvitationStatusMaster_InvitationStatusId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingActionItem; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingActionItem" (
    "MeetingActionItemId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "MeetingAgendaId" bigint,
    "ActionDescription" text NOT NULL,
    "AssignedToEmployeeId" integer,
    "TargetDate" date,
    "ClosedBy" integer,
    "ClosedOn" timestamp without time zone,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone,
    "PriorityId" integer NOT NULL,
    "ActionItemStatusId" integer NOT NULL,
    CONSTRAINT "MeetingActionItem_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingActionItem_MeetingActionItemId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingActionItem" ALTER COLUMN "MeetingActionItemId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingActionItem_MeetingActionItemId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingAgenda; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingAgenda" (
    "MeetingAgendaId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "SequenceNo" integer NOT NULL,
    "AgendaTitle" character varying(300) NOT NULL,
    "AgendaDescription" text,
    "PresenterEmployeeId" integer,
    "EstimatedMinutes" integer,
    "Remarks" character varying(500),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "DeletedBy" integer,
    "DeletedOn" timestamp without time zone,
    "DeleteReason" character varying(500),
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone,
    "AgendaStatusId" integer NOT NULL,
    CONSTRAINT "MeetingAgenda_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingAgenda_MeetingAgendaId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingAgenda" ALTER COLUMN "MeetingAgendaId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingAgenda_MeetingAgendaId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingAttendance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingAttendance" (
    "MeetingAttendanceId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "EmployeeId" integer NOT NULL,
    "AttendanceStatusId" integer NOT NULL,
    "JoinTime" timestamp without time zone,
    "LeaveTime" timestamp without time zone,
    "DurationMinutes" integer,
    "Remarks" character varying(500),
    "ApprovedBy" integer,
    "ApprovedOn" timestamp without time zone,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: MeetingAttendance_MeetingAttendanceId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingAttendance" ALTER COLUMN "MeetingAttendanceId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingAttendance_MeetingAttendanceId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingAuditLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingAuditLog" (
    "MeetingAuditLogId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "EntityName" character varying(100) NOT NULL,
    "EntityId" bigint NOT NULL,
    "ActionType" character varying(50) NOT NULL,
    "OldValue" jsonb,
    "NewValue" jsonb,
    "ChangedBy" integer NOT NULL,
    "ChangedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "IPAddress" character varying(100),
    "Remarks" character varying(500)
);


--
-- Name: MeetingAuditLog_MeetingAuditLogId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingAuditLog" ALTER COLUMN "MeetingAuditLogId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingAuditLog_MeetingAuditLogId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingChecklist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingChecklist" (
    "MeetingChecklistId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "ChecklistName" character varying(300) NOT NULL,
    "IsCompleted" character(1) DEFAULT 'N'::bpchar,
    "VerifiedBy" integer,
    "VerifiedOn" timestamp without time zone,
    "Remarks" character varying(500),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingChecklist_IsCompleted_check" CHECK (("IsCompleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingChecklist_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingChecklist_MeetingChecklistId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingChecklist" ALTER COLUMN "MeetingChecklistId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingChecklist_MeetingChecklistId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingExternalParticipant; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingExternalParticipant" (
    "MeetingExternalParticipantId" bigint CONSTRAINT "MeetingExternalParticipant_MeetingExternalParticipantI_not_null" NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "ParticipantName" character varying(200) NOT NULL,
    "Organization" character varying(200),
    "Email" character varying(200) NOT NULL,
    "MobileNo" character varying(20),
    "InvitationStatusId" integer,
    "JoinTime" timestamp without time zone,
    "LeaveTime" timestamp without time zone,
    "Remarks" character varying(500),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingExternalParticipant_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingExternalParticipant_MeetingExternalParticipantId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingExternalParticipant" ALTER COLUMN "MeetingExternalParticipantId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingExternalParticipant_MeetingExternalParticipantId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingMinutes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingMinutes" (
    "MeetingMinutesId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "Summary" text,
    "Discussion" text,
    "Decision" text,
    "Conclusion" text,
    "PreparedBy" integer,
    "PreparedOn" timestamp without time zone,
    "ApprovedBy" integer,
    "ApprovedOn" timestamp without time zone,
    "VersionNo" integer DEFAULT 1,
    "IsFinal" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingMinutes_IsFinal_check" CHECK (("IsFinal" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingMinutes_MeetingMinutesId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingMinutes" ALTER COLUMN "MeetingMinutesId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingMinutes_MeetingMinutesId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingModeMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingModeMaster" (
    "MeetingModeId" integer NOT NULL,
    "MeetingModeName" character varying(50) NOT NULL,
    "Description" character varying(250),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingModeMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingModeMaster_MeetingModeId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingModeMaster" ALTER COLUMN "MeetingModeId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingModeMaster_MeetingModeId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingOccurrence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingOccurrence" (
    "MeetingOccurrenceId" bigint NOT NULL,
    "MeetingSeriesId" bigint NOT NULL,
    "MeetingCode" character varying(30) NOT NULL,
    "OccurrenceDate" date NOT NULL,
    "ScheduledStartDateTime" timestamp without time zone NOT NULL,
    "ScheduledEndDateTime" timestamp without time zone NOT NULL,
    "ActualStartDateTime" timestamp without time zone,
    "ActualEndDateTime" timestamp without time zone,
    "MeetingStatusId" integer NOT NULL,
    "MeetingLink" character varying(1000),
    "PhysicalLocation" character varying(300),
    "CancelledBy" integer,
    "CancelledOn" timestamp without time zone,
    "CancellationReason" character varying(500),
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone
);


--
-- Name: MeetingOccurrence_MeetingOccurrenceId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingOccurrence" ALTER COLUMN "MeetingOccurrenceId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingOccurrence_MeetingOccurrenceId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingParticipant; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingParticipant" (
    "MeetingParticipantId" bigint NOT NULL,
    "MeetingOccurrenceId" bigint NOT NULL,
    "EmployeeId" integer NOT NULL,
    "ParticipantRoleId" integer NOT NULL,
    "InvitationStatusId" integer NOT NULL,
    "AttendanceStatusId" integer,
    "IsRequired" character(1) DEFAULT 'Y'::bpchar NOT NULL,
    "JoinTime" timestamp without time zone,
    "LeaveTime" timestamp without time zone,
    "Remarks" character varying(500),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar NOT NULL,
    "DeletedBy" integer,
    "DeletedOn" timestamp without time zone,
    "DeleteReason" character varying(500),
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingParticipant_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingParticipant_IsRequired_check" CHECK (("IsRequired" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingParticipant_MeetingParticipantId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingParticipant" ALTER COLUMN "MeetingParticipantId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingParticipant_MeetingParticipantId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingRecurrence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingRecurrence" (
    "MeetingRecurrenceId" bigint NOT NULL,
    "MeetingSeriesId" bigint NOT NULL,
    "RecurrenceFrequencyId" integer NOT NULL,
    "RepeatInterval" integer DEFAULT 1 NOT NULL,
    "DaysOfWeek" character varying(100),
    "DayOfMonth" integer,
    "MonthOfYear" integer,
    "RecurrenceEndType" character varying(20),
    "EndDate" date,
    "TotalOccurrences" integer,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingRecurrence_RecurrenceEndType_check" CHECK ((("RecurrenceEndType")::text = ANY (ARRAY[('Never'::character varying)::text, ('Date'::character varying)::text, ('Occurrences'::character varying)::text])))
);


--
-- Name: MeetingRecurrence_MeetingRecurrenceId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingRecurrence" ALTER COLUMN "MeetingRecurrenceId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingRecurrence_MeetingRecurrenceId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingSchedule; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingSchedule" (
    "MeetingScheduleId" bigint NOT NULL,
    "MeetingSeriesId" bigint NOT NULL,
    "StartDate" date NOT NULL,
    "StartTime" time without time zone NOT NULL,
    "EndTime" time without time zone NOT NULL,
    "TimeZone" character varying(100) DEFAULT 'Asia/Kolkata'::character varying,
    "PhysicalLocation" character varying(250),
    "OnlineMeetingEnabled" character(1) DEFAULT 'N'::bpchar,
    "IsActive" character(1) DEFAULT 'Y'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MeetingSchedule_IsActive_check" CHECK (("IsActive" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingSchedule_OnlineMeetingEnabled_check" CHECK (("OnlineMeetingEnabled" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingSchedule_MeetingScheduleId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingSchedule" ALTER COLUMN "MeetingScheduleId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingSchedule_MeetingScheduleId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingSeries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingSeries" (
    "MeetingSeriesId" bigint NOT NULL,
    "MeetingCodePrefix" character varying(20) NOT NULL,
    "Title" character varying(300) NOT NULL,
    "MeetingTypeId" integer NOT NULL,
    "MeetingTemplateId" bigint,
    "Department" character varying(100),
    "MeetingModeId" integer NOT NULL,
    "Description" text,
    "IsRecurring" character(1) DEFAULT 'N'::bpchar NOT NULL,
    "IsActive" character(1) DEFAULT 'Y'::bpchar NOT NULL,
    "CreatedBy" integer NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedBy" integer,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingSeries_IsActive_check" CHECK (("IsActive" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingSeries_IsRecurring_check" CHECK (("IsRecurring" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingSeries_MeetingSeriesId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingSeries" ALTER COLUMN "MeetingSeriesId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingSeries_MeetingSeriesId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingStatusMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingStatusMaster" (
    "MeetingStatusId" integer NOT NULL,
    "StatusName" character varying(50) NOT NULL,
    "Description" character varying(250),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingStatusMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingStatusMaster_MeetingStatusId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingStatusMaster" ALTER COLUMN "MeetingStatusId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingStatusMaster_MeetingStatusId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingTemplate; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingTemplate" (
    "MeetingTemplateId" bigint NOT NULL,
    "MeetingTypeId" integer NOT NULL,
    "TemplateName" character varying(200) NOT NULL,
    "DefaultDurationMinutes" integer NOT NULL,
    "Description" text,
    "IsActive" character(1) DEFAULT 'Y'::bpchar,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingTemplate_IsActive_check" CHECK (("IsActive" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingTemplate_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingTemplate_MeetingTemplateId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingTemplate" ALTER COLUMN "MeetingTemplateId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingTemplate_MeetingTemplateId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: MeetingType; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MeetingType" (
    "MeetingTypeId" integer NOT NULL,
    "MeetingTypeName" character varying(150) NOT NULL,
    "Description" character varying(500),
    "IsRecurringAllowed" character(1) DEFAULT 'Y'::bpchar NOT NULL,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar NOT NULL,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "MeetingType_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar]))),
    CONSTRAINT "MeetingType_IsRecurringAllowed_check" CHECK (("IsRecurringAllowed" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: MeetingType_MeetingTypeId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."MeetingType" ALTER COLUMN "MeetingTypeId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."MeetingType_MeetingTypeId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ParticipantRoleMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ParticipantRoleMaster" (
    "ParticipantRoleId" integer NOT NULL,
    "RoleName" character varying(100) NOT NULL,
    "Description" character varying(300),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    "ModifiedOn" timestamp without time zone,
    CONSTRAINT "ParticipantRoleMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: ParticipantRoleMaster_ParticipantRoleId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."ParticipantRoleMaster" ALTER COLUMN "ParticipantRoleId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."ParticipantRoleMaster_ParticipantRoleId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: PriorityMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PriorityMaster" (
    "PriorityId" integer NOT NULL,
    "PriorityName" character varying(50) NOT NULL,
    "Description" character varying(250),
    "SortOrder" integer DEFAULT 1,
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriorityMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: PriorityMaster_PriorityId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."PriorityMaster" ALTER COLUMN "PriorityId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."PriorityMaster_PriorityId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: RecurrenceFrequencyMaster; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RecurrenceFrequencyMaster" (
    "RecurrenceFrequencyId" integer NOT NULL,
    "FrequencyName" character varying(100) NOT NULL,
    "Description" character varying(300),
    "IsDeleted" character(1) DEFAULT 'N'::bpchar,
    "CreatedOn" timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecurrenceFrequencyMaster_IsDeleted_check" CHECK (("IsDeleted" = ANY (ARRAY['Y'::bpchar, 'N'::bpchar])))
);


--
-- Name: RecurrenceFrequencyMaster_RecurrenceFrequencyId_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."RecurrenceFrequencyMaster" ALTER COLUMN "RecurrenceFrequencyId" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public."RecurrenceFrequencyMaster_RecurrenceFrequencyId_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ActionItemStatusMaster ActionItemStatusMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ActionItemStatusMaster"
    ADD CONSTRAINT "ActionItemStatusMaster_pkey" PRIMARY KEY ("ActionItemStatusId");


--
-- Name: AgendaStatusMaster AgendaStatusMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgendaStatusMaster"
    ADD CONSTRAINT "AgendaStatusMaster_pkey" PRIMARY KEY ("AgendaStatusId");


--
-- Name: AttendanceStatusMaster AttendanceStatusMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AttendanceStatusMaster"
    ADD CONSTRAINT "AttendanceStatusMaster_pkey" PRIMARY KEY ("AttendanceStatusId");


--
-- Name: Employees Employees_EmployeeCode_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Employees"
    ADD CONSTRAINT "Employees_EmployeeCode_key" UNIQUE ("EmployeeCode");


--
-- Name: Employees Employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Employees"
    ADD CONSTRAINT "Employees_pkey" PRIMARY KEY ("EmployeeId");


--
-- Name: InvitationStatusMaster InvitationStatusMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InvitationStatusMaster"
    ADD CONSTRAINT "InvitationStatusMaster_pkey" PRIMARY KEY ("InvitationStatusId");


--
-- Name: MeetingActionItem MeetingActionItem_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "MeetingActionItem_pkey" PRIMARY KEY ("MeetingActionItemId");


--
-- Name: MeetingAgenda MeetingAgenda_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAgenda"
    ADD CONSTRAINT "MeetingAgenda_pkey" PRIMARY KEY ("MeetingAgendaId");


--
-- Name: MeetingAttendance MeetingAttendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAttendance"
    ADD CONSTRAINT "MeetingAttendance_pkey" PRIMARY KEY ("MeetingAttendanceId");


--
-- Name: MeetingAuditLog MeetingAuditLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAuditLog"
    ADD CONSTRAINT "MeetingAuditLog_pkey" PRIMARY KEY ("MeetingAuditLogId");


--
-- Name: MeetingChecklist MeetingChecklist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingChecklist"
    ADD CONSTRAINT "MeetingChecklist_pkey" PRIMARY KEY ("MeetingChecklistId");


--
-- Name: MeetingExternalParticipant MeetingExternalParticipant_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingExternalParticipant"
    ADD CONSTRAINT "MeetingExternalParticipant_pkey" PRIMARY KEY ("MeetingExternalParticipantId");


--
-- Name: MeetingMinutes MeetingMinutes_MeetingOccurrenceId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingMinutes"
    ADD CONSTRAINT "MeetingMinutes_MeetingOccurrenceId_key" UNIQUE ("MeetingOccurrenceId");


--
-- Name: MeetingMinutes MeetingMinutes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingMinutes"
    ADD CONSTRAINT "MeetingMinutes_pkey" PRIMARY KEY ("MeetingMinutesId");


--
-- Name: MeetingModeMaster MeetingModeMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingModeMaster"
    ADD CONSTRAINT "MeetingModeMaster_pkey" PRIMARY KEY ("MeetingModeId");


--
-- Name: MeetingOccurrence MeetingOccurrence_MeetingCode_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "MeetingOccurrence_MeetingCode_key" UNIQUE ("MeetingCode");


--
-- Name: MeetingOccurrence MeetingOccurrence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "MeetingOccurrence_pkey" PRIMARY KEY ("MeetingOccurrenceId");


--
-- Name: MeetingParticipant MeetingParticipant_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "MeetingParticipant_pkey" PRIMARY KEY ("MeetingParticipantId");


--
-- Name: MeetingRecurrence MeetingRecurrence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingRecurrence"
    ADD CONSTRAINT "MeetingRecurrence_pkey" PRIMARY KEY ("MeetingRecurrenceId");


--
-- Name: MeetingSchedule MeetingSchedule_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSchedule"
    ADD CONSTRAINT "MeetingSchedule_pkey" PRIMARY KEY ("MeetingScheduleId");


--
-- Name: MeetingSeries MeetingSeries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "MeetingSeries_pkey" PRIMARY KEY ("MeetingSeriesId");


--
-- Name: MeetingStatusMaster MeetingStatusMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingStatusMaster"
    ADD CONSTRAINT "MeetingStatusMaster_pkey" PRIMARY KEY ("MeetingStatusId");


--
-- Name: MeetingTemplate MeetingTemplate_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingTemplate"
    ADD CONSTRAINT "MeetingTemplate_pkey" PRIMARY KEY ("MeetingTemplateId");


--
-- Name: MeetingType MeetingType_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingType"
    ADD CONSTRAINT "MeetingType_pkey" PRIMARY KEY ("MeetingTypeId");


--
-- Name: ParticipantRoleMaster ParticipantRoleMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ParticipantRoleMaster"
    ADD CONSTRAINT "ParticipantRoleMaster_pkey" PRIMARY KEY ("ParticipantRoleId");


--
-- Name: PriorityMaster PriorityMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PriorityMaster"
    ADD CONSTRAINT "PriorityMaster_pkey" PRIMARY KEY ("PriorityId");


--
-- Name: RecurrenceFrequencyMaster RecurrenceFrequencyMaster_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RecurrenceFrequencyMaster"
    ADD CONSTRAINT "RecurrenceFrequencyMaster_pkey" PRIMARY KEY ("RecurrenceFrequencyId");


--
-- Name: IX_ActionItemStatus_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_ActionItemStatus_Name" ON public."ActionItemStatusMaster" USING btree ("StatusName");


--
-- Name: IX_AgendaStatus_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AgendaStatus_Name" ON public."AgendaStatusMaster" USING btree ("StatusName");


--
-- Name: IX_AttendanceStatusMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AttendanceStatusMaster_Name" ON public."AttendanceStatusMaster" USING btree ("StatusName");


--
-- Name: IX_InvitationStatusMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_InvitationStatusMaster_Name" ON public."InvitationStatusMaster" USING btree ("StatusName");


--
-- Name: IX_MAI_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MAI_Occurrence" ON public."MeetingActionItem" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MAL_Entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MAL_Entity" ON public."MeetingAuditLog" USING btree ("EntityName", "EntityId");


--
-- Name: IX_MAL_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MAL_Occurrence" ON public."MeetingAuditLog" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MAT_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MAT_Occurrence" ON public."MeetingAttendance" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MA_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MA_Occurrence" ON public."MeetingAgenda" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MC_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MC_Occurrence" ON public."MeetingChecklist" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MEP_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MEP_Occurrence" ON public."MeetingExternalParticipant" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MP_Employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MP_Employee" ON public."MeetingParticipant" USING btree ("EmployeeId");


--
-- Name: IX_MP_Occurrence; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MP_Occurrence" ON public."MeetingParticipant" USING btree ("MeetingOccurrenceId");


--
-- Name: IX_MeetingModeMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_MeetingModeMaster_Name" ON public."MeetingModeMaster" USING btree ("MeetingModeName");


--
-- Name: IX_MeetingOccurrence_Code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingOccurrence_Code" ON public."MeetingOccurrence" USING btree ("MeetingCode");


--
-- Name: IX_MeetingOccurrence_Date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingOccurrence_Date" ON public."MeetingOccurrence" USING btree ("OccurrenceDate");


--
-- Name: IX_MeetingOccurrence_Series; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingOccurrence_Series" ON public."MeetingOccurrence" USING btree ("MeetingSeriesId");


--
-- Name: IX_MeetingOccurrence_Status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingOccurrence_Status" ON public."MeetingOccurrence" USING btree ("MeetingStatusId");


--
-- Name: IX_MeetingRecurrence_Series; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingRecurrence_Series" ON public."MeetingRecurrence" USING btree ("MeetingSeriesId");


--
-- Name: IX_MeetingSchedule_Series; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingSchedule_Series" ON public."MeetingSchedule" USING btree ("MeetingSeriesId");


--
-- Name: IX_MeetingSchedule_StartDate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingSchedule_StartDate" ON public."MeetingSchedule" USING btree ("StartDate");


--
-- Name: IX_MeetingSeries_IsRecurring; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingSeries_IsRecurring" ON public."MeetingSeries" USING btree ("IsRecurring");


--
-- Name: IX_MeetingSeries_Mode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingSeries_Mode" ON public."MeetingSeries" USING btree ("MeetingModeId");


--
-- Name: IX_MeetingSeries_Type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingSeries_Type" ON public."MeetingSeries" USING btree ("MeetingTypeId");


--
-- Name: IX_MeetingStatusMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_MeetingStatusMaster_Name" ON public."MeetingStatusMaster" USING btree ("StatusName");


--
-- Name: IX_MeetingTemplate_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_MeetingTemplate_Name" ON public."MeetingTemplate" USING btree ("TemplateName");


--
-- Name: IX_MeetingTemplate_Type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_MeetingTemplate_Type" ON public."MeetingTemplate" USING btree ("MeetingTypeId");


--
-- Name: IX_MeetingType_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_MeetingType_Name" ON public."MeetingType" USING btree ("MeetingTypeName");


--
-- Name: IX_ParticipantRoleMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_ParticipantRoleMaster_Name" ON public."ParticipantRoleMaster" USING btree ("RoleName");


--
-- Name: IX_PriorityMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_PriorityMaster_Name" ON public."PriorityMaster" USING btree ("PriorityName");


--
-- Name: IX_RecurrenceFrequencyMaster_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_RecurrenceFrequencyMaster_Name" ON public."RecurrenceFrequencyMaster" USING btree ("FrequencyName");


--
-- Name: UX_MP_OccurrenceEmployee; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UX_MP_OccurrenceEmployee" ON public."MeetingParticipant" USING btree ("MeetingOccurrenceId", "EmployeeId");


--
-- Name: MeetingActionItem FK_MAI_Agenda; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "FK_MAI_Agenda" FOREIGN KEY ("MeetingAgendaId") REFERENCES public."MeetingAgenda"("MeetingAgendaId");


--
-- Name: MeetingActionItem FK_MAI_Assigned; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "FK_MAI_Assigned" FOREIGN KEY ("AssignedToEmployeeId") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingActionItem FK_MAI_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "FK_MAI_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingActionItem FK_MAI_Priority; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "FK_MAI_Priority" FOREIGN KEY ("PriorityId") REFERENCES public."PriorityMaster"("PriorityId");


--
-- Name: MeetingActionItem FK_MAI_Status; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingActionItem"
    ADD CONSTRAINT "FK_MAI_Status" FOREIGN KEY ("ActionItemStatusId") REFERENCES public."ActionItemStatusMaster"("ActionItemStatusId");


--
-- Name: MeetingAuditLog FK_MAL_ChangedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAuditLog"
    ADD CONSTRAINT "FK_MAL_ChangedBy" FOREIGN KEY ("ChangedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingAuditLog FK_MAL_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAuditLog"
    ADD CONSTRAINT "FK_MAL_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingAttendance FK_MAT_Employee; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAttendance"
    ADD CONSTRAINT "FK_MAT_Employee" FOREIGN KEY ("EmployeeId") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingAttendance FK_MAT_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAttendance"
    ADD CONSTRAINT "FK_MAT_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingAttendance FK_MAT_Status; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAttendance"
    ADD CONSTRAINT "FK_MAT_Status" FOREIGN KEY ("AttendanceStatusId") REFERENCES public."AttendanceStatusMaster"("AttendanceStatusId");


--
-- Name: MeetingAgenda FK_MA_AgendaStatus; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAgenda"
    ADD CONSTRAINT "FK_MA_AgendaStatus" FOREIGN KEY ("AgendaStatusId") REFERENCES public."AgendaStatusMaster"("AgendaStatusId");


--
-- Name: MeetingAgenda FK_MA_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAgenda"
    ADD CONSTRAINT "FK_MA_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingAgenda FK_MA_Presenter; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingAgenda"
    ADD CONSTRAINT "FK_MA_Presenter" FOREIGN KEY ("PresenterEmployeeId") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingChecklist FK_MC_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingChecklist"
    ADD CONSTRAINT "FK_MC_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingExternalParticipant FK_MEP_CreatedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingExternalParticipant"
    ADD CONSTRAINT "FK_MEP_CreatedBy" FOREIGN KEY ("CreatedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingExternalParticipant FK_MEP_Invitation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingExternalParticipant"
    ADD CONSTRAINT "FK_MEP_Invitation" FOREIGN KEY ("InvitationStatusId") REFERENCES public."InvitationStatusMaster"("InvitationStatusId");


--
-- Name: MeetingExternalParticipant FK_MEP_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingExternalParticipant"
    ADD CONSTRAINT "FK_MEP_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingMinutes FK_MM_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingMinutes"
    ADD CONSTRAINT "FK_MM_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingParticipant FK_MP_Attendance; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_Attendance" FOREIGN KEY ("AttendanceStatusId") REFERENCES public."AttendanceStatusMaster"("AttendanceStatusId");


--
-- Name: MeetingParticipant FK_MP_CreatedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_CreatedBy" FOREIGN KEY ("CreatedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingParticipant FK_MP_Employee; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_Employee" FOREIGN KEY ("EmployeeId") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingParticipant FK_MP_Invitation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_Invitation" FOREIGN KEY ("InvitationStatusId") REFERENCES public."InvitationStatusMaster"("InvitationStatusId");


--
-- Name: MeetingParticipant FK_MP_Occurrence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_Occurrence" FOREIGN KEY ("MeetingOccurrenceId") REFERENCES public."MeetingOccurrence"("MeetingOccurrenceId");


--
-- Name: MeetingParticipant FK_MP_Role; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingParticipant"
    ADD CONSTRAINT "FK_MP_Role" FOREIGN KEY ("ParticipantRoleId") REFERENCES public."ParticipantRoleMaster"("ParticipantRoleId");


--
-- Name: MeetingOccurrence FK_MeetingOccurrence_CancelledBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "FK_MeetingOccurrence_CancelledBy" FOREIGN KEY ("CancelledBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingOccurrence FK_MeetingOccurrence_CreatedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "FK_MeetingOccurrence_CreatedBy" FOREIGN KEY ("CreatedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingOccurrence FK_MeetingOccurrence_ModifiedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "FK_MeetingOccurrence_ModifiedBy" FOREIGN KEY ("ModifiedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingOccurrence FK_MeetingOccurrence_Series; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "FK_MeetingOccurrence_Series" FOREIGN KEY ("MeetingSeriesId") REFERENCES public."MeetingSeries"("MeetingSeriesId");


--
-- Name: MeetingOccurrence FK_MeetingOccurrence_Status; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingOccurrence"
    ADD CONSTRAINT "FK_MeetingOccurrence_Status" FOREIGN KEY ("MeetingStatusId") REFERENCES public."MeetingStatusMaster"("MeetingStatusId");


--
-- Name: MeetingRecurrence FK_MeetingRecurrence_Frequency; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingRecurrence"
    ADD CONSTRAINT "FK_MeetingRecurrence_Frequency" FOREIGN KEY ("RecurrenceFrequencyId") REFERENCES public."RecurrenceFrequencyMaster"("RecurrenceFrequencyId");


--
-- Name: MeetingRecurrence FK_MeetingRecurrence_Series; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingRecurrence"
    ADD CONSTRAINT "FK_MeetingRecurrence_Series" FOREIGN KEY ("MeetingSeriesId") REFERENCES public."MeetingSeries"("MeetingSeriesId");


--
-- Name: MeetingSchedule FK_MeetingSchedule_Series; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSchedule"
    ADD CONSTRAINT "FK_MeetingSchedule_Series" FOREIGN KEY ("MeetingSeriesId") REFERENCES public."MeetingSeries"("MeetingSeriesId");


--
-- Name: MeetingSeries FK_MeetingSeries_CreatedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "FK_MeetingSeries_CreatedBy" FOREIGN KEY ("CreatedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingSeries FK_MeetingSeries_MeetingType; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "FK_MeetingSeries_MeetingType" FOREIGN KEY ("MeetingTypeId") REFERENCES public."MeetingType"("MeetingTypeId");


--
-- Name: MeetingSeries FK_MeetingSeries_Mode; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "FK_MeetingSeries_Mode" FOREIGN KEY ("MeetingModeId") REFERENCES public."MeetingModeMaster"("MeetingModeId");


--
-- Name: MeetingSeries FK_MeetingSeries_ModifiedBy; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "FK_MeetingSeries_ModifiedBy" FOREIGN KEY ("ModifiedBy") REFERENCES public."Employees"("EmployeeId");


--
-- Name: MeetingSeries FK_MeetingSeries_Template; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingSeries"
    ADD CONSTRAINT "FK_MeetingSeries_Template" FOREIGN KEY ("MeetingTemplateId") REFERENCES public."MeetingTemplate"("MeetingTemplateId");


--
-- Name: MeetingTemplate FK_MeetingTemplate_MeetingType; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MeetingTemplate"
    ADD CONSTRAINT "FK_MeetingTemplate_MeetingType" FOREIGN KEY ("MeetingTypeId") REFERENCES public."MeetingType"("MeetingTypeId");


--
-- PostgreSQL database dump complete
--

\unrestrict b7QbBaTe7gewpNaeYyugaePFWqVxaAb5zBMSVL1MbxcIZb2MXgz37VuB8hRqqQF

