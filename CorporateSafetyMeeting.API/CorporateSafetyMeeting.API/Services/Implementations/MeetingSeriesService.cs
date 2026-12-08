using CorporateSafetyMeeting.API.Data;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.DTOs.Responses;
using CorporateSafetyMeeting.API.Models;
using CorporateSafetyMeeting.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using CorporateSafetyMeeting.API.Common;

namespace CorporateSafetyMeeting.API.Services.Implementations
{
    public class MeetingSeriesService : IMeetingSeriesService
    {
        private readonly ApplicationDbContext _context;
        private readonly FacilityIntegrationService _facilities;
        private readonly CorporateSafetyMeeting.API.Auth.MeetingAccess _access;

        public MeetingSeriesService(ApplicationDbContext context, CorporateSafetyMeeting.API.Auth.MeetingAccess access, FacilityIntegrationService facilities)
        {
            _context = context;
            _facilities = facilities;
            _access = access;
        }

        public async Task<MeetingSeriesResponse> CreateAsync(CreateMeetingSeriesRequest request)
        {
            await using var transaction=await AmbientTransaction.BeginAsync(_context);
            await WriteLocks.SharedAsync(_context);
            await ValidateReferencesAsync(request, request.MeetingTemplateId, validateTemplateActivity: true);
            var entity = new MeetingSeries
            {
                MeetingCodePrefix = request.MeetingCodePrefix.Trim(),
                Title = request.Title.Trim(),
                MeetingTypeId = request.MeetingTypeId,
                MeetingTemplateId = request.MeetingTemplateId,
                Department = NormalizeOptionalText(request.Department),
                MeetingModeId = request.MeetingModeId,
                Description = NormalizeOptionalText(request.Description),
                IsRecurring = request.IsRecurring,
                CreatedBy = request.CreatedBy,
                CreatedOn = DateTime.UtcNow,
                IsActive = request.IsActive
            };

            await _facilities.SetSeriesFacility(entity,request,true);
            _context.MeetingSeries.Add(entity);
            await _context.SaveChangesAsync();

            if(entity.FacilityId.HasValue)await _facilities.Audit(_context,"SeriesFacilityAssigned","MeetingSeries",entity.MeetingSeriesId,new{entity.FacilityId});
            await transaction.CommitAsync();
            return (await GetByIdAsync(entity.MeetingSeriesId))!;
        }

        public async Task<List<MeetingSeriesResponse>> GetAllAsync(bool includeInactive = false)
        {
            await using var read = await _context.Database.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead);
            var rows=await _context.MeetingSeries
                .Where(x => _access.ManagedSeries().Contains(x.MeetingSeriesId))
                .Where(x => includeInactive || x.IsActive == 'Y')
                .OrderByDescending(x => x.IsActive).ThenByDescending(x => x.CreatedOn)
                .Select(x => new MeetingSeriesResponse
                {
                    MeetingSeriesId = x.MeetingSeriesId,
                    MeetingCodePrefix = x.MeetingCodePrefix,
                    Title = x.Title,
                    MeetingTypeId = x.MeetingTypeId,
                    MeetingModeId = x.MeetingModeId,
                    MeetingTemplateId = x.MeetingTemplateId,
                    Department = x.Department,
                    FacilityId = x.FacilityId,
                    Description = x.Description,
                    IsRecurring = x.IsRecurring,
                    IsActive = x.IsActive
                })
                .ToListAsync();
            await FacilityIntegrationService.EnrichSeries(_context,rows);
            await read.CommitAsync();
            return rows;
        }

        public async Task<MeetingSeriesResponse?> GetByIdAsync(long id)
        {
            await using var read = await AmbientTransaction.BeginAsync(_context, System.Data.IsolationLevel.RepeatableRead);
            var row = await _context.MeetingSeries
                .Where(x => x.MeetingSeriesId == id)
                .Select(x => new MeetingSeriesResponse
                {
                    MeetingSeriesId = x.MeetingSeriesId,
                    MeetingCodePrefix = x.MeetingCodePrefix,
                    Title = x.Title,
                    MeetingTypeId = x.MeetingTypeId,
                    MeetingModeId = x.MeetingModeId,
                    MeetingTemplateId = x.MeetingTemplateId,
                    Department = x.Department,
                    FacilityId = x.FacilityId,
                    Description = x.Description,
                    IsRecurring = x.IsRecurring,
                    IsActive = x.IsActive
                })
                .FirstOrDefaultAsync();
            if(row is not null) await FacilityIntegrationService.EnrichSeries(_context,[row]);
            await read.CommitAsync();
            return row;
        }

        public async Task<bool> UpdateAsync(long id, CreateMeetingSeriesRequest request)
        {
            await using var transaction=await _context.Database.BeginTransactionAsync();
            await WriteLocks.SharedAsync(_context);
            var entity=(await MeetingSeriesLock.AcquireAsync(_context,id)).SingleOrDefault();

            if (entity == null)
                return false;

            await _facilities.SetSeriesFacility(entity,request,false);
            var templateId = request.MeetingTemplateIdSpecified ? request.MeetingTemplateId : entity.MeetingTemplateId;
            await ValidateReferencesAsync(request, templateId,
                validateTemplateActivity: request.MeetingTemplateIdSpecified && templateId != entity.MeetingTemplateId);

            entity.MeetingCodePrefix = request.MeetingCodePrefix.Trim();
            entity.Title = request.Title.Trim();
            entity.MeetingTypeId = request.MeetingTypeId;
            if (request.MeetingTemplateIdSpecified) entity.MeetingTemplateId = request.MeetingTemplateId;
            if (request.DepartmentSpecified) entity.Department = NormalizeOptionalText(request.Department);
            entity.MeetingModeId = request.MeetingModeId;
            if (request.DescriptionSpecified) entity.Description = NormalizeOptionalText(request.Description);
            entity.IsRecurring = request.IsRecurring;
            entity.IsActive = request.IsActive;
            entity.ModifiedBy = request.CreatedBy;
            entity.ModifiedOn = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            await transaction.CommitAsync();
            return true;
        }

        private static string? NormalizeOptionalText(string? value) =>
            string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        private async Task ValidateReferencesAsync(CreateMeetingSeriesRequest request, long? templateId, bool validateTemplateActivity)
        {
            var type = await _context.MeetingTypes.AsNoTracking()
                .FirstOrDefaultAsync(x => x.MeetingTypeId == request.MeetingTypeId && x.IsDeleted == 'N');
            if (type is null)
                throw new RequestValidationException("Select an active meeting type.");
            if (request.IsRecurring == 'Y' && type.IsRecurringAllowed != 'Y')
                throw new RequestValidationException("Recurring meetings are not allowed for the selected meeting type.");
            if (!await _context.MeetingModesMasters.AnyAsync(x => x.MeetingModeId == request.MeetingModeId && x.IsDeleted == 'N'))
                throw new RequestValidationException("Select an active meeting mode.");

            // These tables exist in PostgreSQL but do not yet have mapped entities or lookup APIs.
            // Parameterized scalar queries validate the current schema without introducing new layers.
            if (!await _context.Database.SqlQuery<int>($"""
                SELECT "EmployeeId" AS "Value" FROM "Employees"
                WHERE "EmployeeId" = {request.CreatedBy} AND "IsDeleted" = 'N'
                """).AnyAsync())
                throw new RequestValidationException("CreatedBy must identify an active employee.");

            if (templateId.HasValue && !await _context.Database.SqlQuery<long>($"""
                SELECT "MeetingTemplateId" AS "Value" FROM "MeetingTemplate"
                WHERE "MeetingTemplateId" = {templateId.Value} AND "MeetingTypeId" = {request.MeetingTypeId}
                  AND (NOT {validateTemplateActivity} OR ("IsActive" = 'Y' AND "IsDeleted" = 'N'))
                """).AnyAsync())
                throw new RequestValidationException("Select a valid template for the meeting type, or explicitly clear the template.");
        }

        // Reactivates a deactivated series. Its meetings were never removed; generation and editing work again.
        public async Task<bool?> RestoreAsync(long id)
        {
            await using var transaction = await _context.Database.BeginTransactionAsync();
            await WriteLocks.SharedAsync(_context);
            var entity = (await MeetingSeriesLock.AcquireAsync(_context, id)).SingleOrDefault();
            if (entity == null) return null;
            if (entity.IsActive == 'Y') return false;
            entity.IsActive = 'Y';
            entity.ModifiedBy = _access.EmployeeId;
            entity.ModifiedOn = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return true;
        }

        public async Task<bool> DeleteAsync(long id)
        {
            await using var transaction=await _context.Database.BeginTransactionAsync();
            await WriteLocks.SharedAsync(_context);
            var entity=(await MeetingSeriesLock.AcquireAsync(_context,id)).SingleOrDefault();

            if (entity == null)
                return false;

            entity.IsActive = 'N';
            entity.ModifiedOn = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            await transaction.CommitAsync();
            return true;
        }
    }
}
