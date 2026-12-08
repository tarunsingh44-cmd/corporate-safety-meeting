/*
    Read-only metadata queries. Run in the database containing the procedure.
    The index proposals and execution examples below are commented out.
    Use the actual schemas reported below if they are not dbo.
*/

-- Inspect existing indexes before considering any additional ones.
SELECT
    S.name AS SchemaName,
    T.name AS TableName,
    I.name AS IndexName,
    I.type_desc,
    I.is_unique,
    I.is_disabled,
    I.filter_definition,
    IC.key_ordinal,
    IC.is_included_column,
    C.name AS ColumnName
FROM sys.tables T
INNER JOIN sys.schemas S ON S.schema_id = T.schema_id
INNER JOIN sys.indexes I ON I.object_id = T.object_id
INNER JOIN sys.index_columns IC
    ON IC.object_id = I.object_id AND IC.index_id = I.index_id
INNER JOIN sys.columns C
    ON C.object_id = IC.object_id AND C.column_id = IC.column_id
WHERE T.name IN
(
    'WorkPermit', 'WorkPermitCompletion',
    'WorkPermitAssociatedPermitsIdentified', 'WorkPermit_JobWorkerEmployees',
    'ContractorIdPass', 'ConAccessCardSafetyApproval',
    'ContractorReInduction', 'ContractorReHealthCheckupDate'
)
ORDER BY S.name, T.name, I.index_id, IC.is_included_column, IC.key_ordinal;

-- Check identifier types and nullability. Do not change NUMERIC parameters
-- to INT without checking the columns they are compared against.
SELECT
    S.name AS SchemaName,
    T.name AS TableName,
    C.name AS ColumnName,
    TYPE_NAME(C.user_type_id) AS DataType,
    C.max_length,
    C.precision,
    C.scale,
    C.is_nullable
FROM sys.tables T
INNER JOIN sys.schemas S ON S.schema_id = T.schema_id
INNER JOIN sys.columns C ON C.object_id = T.object_id
WHERE (T.name = 'WorkPermit' AND C.name IN ('WorkPermitId', 'UnitId'))
   OR (T.name = 'ContractorIdPass'
       AND C.name IN ('ContractorId', 'UnitId', 'ContractorName'))
   OR (T.name = 'WorkPermit_JobWorkerEmployees'
       AND C.name IN ('WorkPermitId', 'WorkerEmployeeid'))
ORDER BY S.name, T.name, C.column_id;

/*
    Candidate indexes: review existing equivalent indexes and the actual
    execution plan first. These are proposals, not a prescription to add all
    indexes. Index creation and maintenance also consume server resources.

    Required SET options for filtered indexes must also be compatible with
    sessions writing to these tables.

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;

CREATE INDEX IX_WorkPermitCompletion_Completed_Active
    ON dbo.WorkPermitCompletion (WorkPermitId)
    WHERE disabled = 'n' AND JobStatus = 'completed';

CREATE INDEX IX_WorkPermitAssociated_Type2_Active
    ON dbo.WorkPermitAssociatedPermitsIdentified (WorkPermitId)
    WHERE disabled = 'n' AND WorkPermitTypeId = 2;

-- Worker-led lookup for the correlated EXISTS in the type-2 block.
CREATE INDEX IX_WorkPermitWorkers_Worker_Permit
    ON dbo.WorkPermit_JobWorkerEmployees (WorkerEmployeeid, WorkPermitId)
    INCLUDE (disabled);

-- Permit-led lookup for the blocking-worker queries in both branches.
-- Consider only if the plan needs this access path and no equivalent exists.
CREATE INDEX IX_WorkPermitWorkers_Permit_Worker
    ON dbo.WorkPermit_JobWorkerEmployees (WorkPermitId, WorkerEmployeeid);

CREATE INDEX IX_WorkPermit_Unit_Disabled_Permit
    ON dbo.WorkPermit (UnitId, disabled, WorkPermitId)
    INCLUDE (WPStatusId, Entrystatus);
*/

/*
    Compare on a representative database copy with stable data. Enable
    Include Actual Execution Plan in SSMS (Ctrl+M). Use the same parameters
    and repeat for contractors/units with different data volumes. This
    executes the procedure, so do not run an expensive baseline repeatedly
    on a saturated production server.

SET STATISTICS IO ON;
SET STATISTICS TIME ON;

EXEC GetApprovedWorkerasFinalValidUpto_Dummy
    @UnitId = 1,
    @ContractorId = 2410;

SET STATISTICS TIME OFF;
SET STATISTICS IO OFF;

    Compare statement CPU time, elapsed time, logical reads, actual versus
    estimated rows, memory grants and sort/hash spills. The original and
    rewritten procedure must both have the type-2 logic enabled for a useful
    result/performance comparison. No performance claim is possible without
    these measurements.

    For result comparison, create the rewritten procedure under a temporary
    alternate name in the test database, then capture each result into a
    separate temp table with (WorkerId INT, WorkerName NVARCHAR(MAX),
    FinalValidity DATE). EXCEPT in BOTH directions must return no rows.

    Include workers with:
      - no permit;
      - a completed type-2 permit only;
      - a completed type-2 permit AND another blocking permit;
      - incomplete, disabled or non-type-2 permits;
      - disabled worker assignments;
      - expired or NULL validity values;
      - duplicate completion/association records;
      - supervisor eligibility;
      - a NULL WorkerEmployeeid on a blocking permit, if schema permits it.

    Existing semantics preserved by the rewrite:
      - Any enabled completed row qualifies; no latest-row rule is added.
      - Disabled assignments can still block workers in the exclusion query.
      - A NULL worker ID in the NOT IN exclusion set suppresses that branch.
      - Existing NOLOCK hints remain, so concurrent writes can affect results.
      - All qualifying permits for the unit are still materialized once.

    If WorkerEmployeeid is constrained NOT NULL, a correlated NOT EXISTS
    exclusion is a possible further optimization to measure. Do not silently
    make that change for nullable data: it changes the current result rules.
*/
