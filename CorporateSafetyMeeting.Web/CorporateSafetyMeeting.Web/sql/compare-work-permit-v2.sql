/*
    Run on a representative database copy with stable data, on the same day.
    Create the V2 procedure first. The baseline name below is the name from
    the most recent attached procedure; adjust it if your 400 ms copy uses
    another name. Use the same object schema and session settings for both.

    Enable Include Actual Execution Plan in SSMS (Ctrl+M). This script runs
    each procedure once, compares all returned columns in both directions,
    and reports row counts. Empty difference results indicate an exact
    unordered row-set match for these inputs and the captured data.

    Repeat with representative UnitId/ContractorId values and switch
    @CandidateFirst to compare both execution orders. Use comparable warm
    caches; do not clear server caches. A single elapsed-time measurement
    cannot establish whether V2 is faster. Compare CPU time, logical reads,
    actual plans, memory grants and spills as well.
*/
SET NOCOUNT ON;

DECLARE @BaselineProcedure NVARCHAR(257) = N'GetApprovedWorkerasFinalValidUpto_Dummyyy';
DECLARE @CandidateProcedure NVARCHAR(257) = N'GetApprovedWorkerasFinalValidUpto_Dummyyy_v2';
DECLARE @UnitId NUMERIC = 1;
DECLARE @ContractorId NUMERIC = 2410;
DECLARE @CandidateFirst BIT = 0;

DECLARE @Baseline TABLE
(
    WorkerId INT,
    WorkerName NVARCHAR(MAX),
    FinalValidity DATE
);

DECLARE @Candidate TABLE
(
    WorkerId INT,
    WorkerName NVARCHAR(MAX),
    FinalValidity DATE
);

SET STATISTICS IO ON;
SET STATISTICS TIME ON;

IF @CandidateFirst = 0
BEGIN
    PRINT 'Baseline procedure';
    INSERT INTO @Baseline
    EXEC @BaselineProcedure @UnitId = @UnitId, @ContractorId = @ContractorId;

    PRINT 'V2 procedure';
    INSERT INTO @Candidate
    EXEC @CandidateProcedure @UnitId = @UnitId, @ContractorId = @ContractorId;
END
ELSE
BEGIN
    PRINT 'V2 procedure';
    INSERT INTO @Candidate
    EXEC @CandidateProcedure @UnitId = @UnitId, @ContractorId = @ContractorId;

    PRINT 'Baseline procedure';
    INSERT INTO @Baseline
    EXEC @BaselineProcedure @UnitId = @UnitId, @ContractorId = @ContractorId;
END;

SET STATISTICS TIME OFF;
SET STATISTICS IO OFF;

SELECT 'Only in baseline' AS Difference, D.WorkerId, D.WorkerName, D.FinalValidity
FROM
(
    SELECT WorkerId, WorkerName, FinalValidity FROM @Baseline
    EXCEPT
    SELECT WorkerId, WorkerName, FinalValidity FROM @Candidate
) D;

SELECT 'Only in V2' AS Difference, D.WorkerId, D.WorkerName, D.FinalValidity
FROM
(
    SELECT WorkerId, WorkerName, FinalValidity FROM @Candidate
    EXCEPT
    SELECT WorkerId, WorkerName, FinalValidity FROM @Baseline
) D;

SELECT
    (SELECT COUNT(*) FROM @Baseline) AS BaselineRows,
    (SELECT COUNT(*) FROM @Candidate) AS CandidateRows;

/*
    Additional candidate indexes for the membership and validity checks.
    First inspect existing indexes using work-permit-performance-review.sql.
    Create only indexes justified by the actual plan and missing an existing
    equivalent. These suggestions do not replace the earlier permit indexes.
    Adjust dbo to the actual schema. Index creation is intentionally commented
    out: it has not been justified by a plan from your database.

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;

CREATE INDEX IX_ConAccessApproval_Approved_Contractor
    ON dbo.ConAccessCardSafetyApproval (ContractorId)
    WHERE IsApproved = 1;

CREATE INDEX IX_Employees_EmployeeCode_WorkPermitLookup
    ON dbo.employees (employeeCode);

CREATE INDEX IX_ContractorReInduction_Active_Contractor
    ON dbo.ContractorReInduction (ContractorId)
    INCLUDE (ReInductionValidUpTo)
    WHERE disabled = 'n';

CREATE INDEX IX_ContractorReHealth_Active_Contractor
    ON dbo.ContractorReHealthCheckupDate (ContractorId)
    INCLUDE (ReMedicalCheckDateValidUpTo)
    WHERE disabled = 'n';

    Do not replace the validity CASE with "both dates >= today" without
    reviewing NULL semantics: the existing CASE can accept a valid induction
    date with a NULL medical-validity date. Do not choose TOP (1), MIN or MAX
    per worker: the current procedure can return more than one validity date.
*/
