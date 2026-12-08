/*
    Proposed replacement for the procedure in the supplied attachment.
    Validate against a database copy before applying to the live database.

    Only the type-2 block is rewritten. The initial worker/supervisor query,
    parameters, validity calculation and final result shape are preserved.

    The worker exclusion deliberately retains NOT IN, including its existing
    NULL behavior. The blocking assignment query deliberately has no filter
    on WorkPermit_JobWorkerEmployees.disabled, matching the original.

    No permanent indexes or server settings are changed by this script.
*/
ALTER PROCEDURE GetApprovedWorkerasFinalValidUpto_Dummy
    @UnitId NUMERIC,
    @ContractorId NUMERIC
AS
BEGIN
    SET NOCOUNT ON;
    SET ARITHABORT ON;

    DECLARE @TempCont TABLE
    (
        WorkerId INT,
        WorkerName NVARCHAR(MAX),
        FinalValidity DATE
    );

    -- Existing worker and supervisor selection.
    INSERT INTO @TempCont (WorkerId, WorkerName, FinalValidity)
    SELECT DISTINCT X.WorkerId, X.WorkerName, X.FinalValidUpto
    FROM
    (
        SELECT DISTINCT
            C.ContractorId AS WorkerId,
            CASE WHEN WorkmanMiddleName != ''
                THEN WorkmanFirstName + ' ' + WorkmanMiddleName + ' ' + WorkmanLastName
                ELSE WorkmanFirstName + ' ' + WorkmanLastName
            END AS WorkerName,
            rein.ReInductionValidUpTo,
            rehe.ReMedicalCheckDateValidUpTo,
            CASE WHEN CAST(rein.ReInductionValidUpTo AS DATE)
                           > CAST(rehe.ReMedicalCheckDateValidUpTo AS DATE)
                THEN rehe.ReMedicalCheckDateValidUpTo
                ELSE rein.ReInductionValidUpTo
            END AS FinalValidUpto
        FROM ContractorIdPass C WITH (NOLOCK)
        INNER JOIN ConAccessCardSafetyApproval CS WITH (NOLOCK)
            ON C.ContractorId = CS.ContractorId
        INNER JOIN ContractorReInduction rein WITH (NOLOCK)
            ON rein.ContractorId = C.ContractorId AND rein.disabled = 'n'
        INNER JOIN ContractorReHealthCheckupDate rehe WITH (NOLOCK)
            ON rehe.ContractorId = C.ContractorId AND rehe.disabled = 'n'
        WHERE C.UnitId = @UnitId
          AND C.disabled = 'n'
          AND C.ContractorName = @ContractorId
          AND IsSupervisor = 0
          AND CS.IsApproved = 1
          AND C.ContractorId NOT IN
          (
              SELECT WorkerEmployeeid
              FROM WorkPermit_JobWorkerEmployees
              WHERE WorkPermitId IN
              (
                  SELECT WorkPermitId
                  FROM WorkPermit
                  WHERE WPStatusId NOT IN (1, 6)
                    AND UnitId = @UnitId
                    AND disabled = 'n'
                    AND Entrystatus = 'complete'
              )
          )

        UNION ALL

        SELECT DISTINCT
            C.ContractorId AS WorkerId,
            C.EmployeerName AS WorkerName,
            rein.ReInductionValidUpTo,
            rehe.ReMedicalCheckDateValidUpTo,
            CASE WHEN CAST(rein.ReInductionValidUpTo AS DATE)
                           > CAST(rehe.ReMedicalCheckDateValidUpTo AS DATE)
                THEN rehe.ReMedicalCheckDateValidUpTo
                ELSE rein.ReInductionValidUpTo
            END AS FinalValidUpto
        FROM ContractorIdPass C WITH (NOLOCK)
        INNER JOIN employees E WITH (NOLOCK)
            ON C.ContractorAccessCardNo = E.employeeCode
        INNER JOIN ContractorReInduction rein WITH (NOLOCK)
            ON rein.ContractorId = C.ContractorId AND rein.disabled = 'n'
        INNER JOIN ContractorReHealthCheckupDate rehe WITH (NOLOCK)
            ON rehe.ContractorId = C.ContractorId AND rehe.disabled = 'n'
        WHERE IsSupervisor = 'True'
          AND C.ContractorName = @ContractorId
          AND C.UnitId = @UnitId
          AND C.disabled = 'n'
    ) AS X
    WHERE X.FinalValidUpto >= CAST(GETDATE() AS DATE);

    -- Build the qualifying permit set once. EXISTS avoids multiplying rows
    -- when a permit has several matching completion/association records.
    CREATE TABLE #CompletedType2WorkPermits
    (
        WorkPermitId INT NOT NULL PRIMARY KEY CLUSTERED
    );

    INSERT INTO #CompletedType2WorkPermits (WorkPermitId)
    SELECT DISTINCT W.WorkPermitId
    FROM WorkPermit W
    WHERE W.UnitId = @UnitId
      AND W.disabled = 'n'
      AND EXISTS
      (
          SELECT 1
          FROM WorkPermitCompletion WC
          WHERE WC.WorkPermitId = W.WorkPermitId
            AND WC.disabled = 'n'
            AND WC.JobStatus = 'completed'
      )
      AND EXISTS
      (
          SELECT 1
          FROM WorkPermitAssociatedPermitsIdentified WA
          WHERE WA.WorkPermitId = W.WorkPermitId
            AND WA.WorkPermitTypeId = 2
            AND WA.disabled = 'n'
      );

    -- Add eligible workers from completed type-2 permits, unless another
    -- blocking permit still holds them. No unit-wide worker temp table.
    INSERT INTO @TempCont (WorkerId, WorkerName, FinalValidity)
    SELECT DISTINCT X.WorkerId, X.WorkerName, X.FinalValidUpto
    FROM
    (
        SELECT
            C.ContractorId AS WorkerId,
            CASE WHEN WorkmanMiddleName != ''
                THEN WorkmanFirstName + ' ' + WorkmanMiddleName + ' ' + WorkmanLastName
                ELSE WorkmanFirstName + ' ' + WorkmanLastName
            END AS WorkerName,
            CASE WHEN CAST(rein.ReInductionValidUpTo AS DATE)
                           > CAST(rehe.ReMedicalCheckDateValidUpTo AS DATE)
                THEN rehe.ReMedicalCheckDateValidUpTo
                ELSE rein.ReInductionValidUpTo
            END AS FinalValidUpto
        FROM ContractorIdPass C WITH (NOLOCK)
        INNER JOIN ConAccessCardSafetyApproval CS WITH (NOLOCK)
            ON C.ContractorId = CS.ContractorId
        INNER JOIN ContractorReInduction rein WITH (NOLOCK)
            ON rein.ContractorId = C.ContractorId AND rein.disabled = 'n'
        INNER JOIN ContractorReHealthCheckupDate rehe WITH (NOLOCK)
            ON rehe.ContractorId = C.ContractorId AND rehe.disabled = 'n'
        WHERE C.UnitId = @UnitId
          AND C.disabled = 'n'
          AND C.ContractorName = @ContractorId
          AND IsSupervisor = 0
          AND CS.IsApproved = 1
          AND EXISTS
          (
              SELECT 1
              FROM WorkPermit_JobWorkerEmployees WPJ
              INNER JOIN #CompletedType2WorkPermits T
                  ON T.WorkPermitId = WPJ.WorkPermitId
              WHERE WPJ.WorkerEmployeeid = C.ContractorId
                AND WPJ.disabled = 'n'
          )
          AND C.ContractorId NOT IN
          (
              SELECT BusyWorker.WorkerEmployeeid
              FROM WorkPermit_JobWorkerEmployees BusyWorker
              INNER JOIN WorkPermit BusyPermit
                  ON BusyPermit.WorkPermitId = BusyWorker.WorkPermitId
              WHERE BusyPermit.UnitId = @UnitId
                AND BusyPermit.disabled = 'n'
                AND BusyPermit.Entrystatus = 'complete'
                AND BusyPermit.WPStatusId NOT IN (1, 6)
                AND NOT EXISTS
                (
                    SELECT 1
                    FROM #CompletedType2WorkPermits T
                    WHERE T.WorkPermitId = BusyPermit.WorkPermitId
                )
          )
    ) AS X
    WHERE X.FinalValidUpto >= CAST(GETDATE() AS DATE);

    DROP TABLE #CompletedType2WorkPermits;

    SELECT DISTINCT WorkerId, WorkerName, FinalValidity
    FROM @TempCont;
END;
