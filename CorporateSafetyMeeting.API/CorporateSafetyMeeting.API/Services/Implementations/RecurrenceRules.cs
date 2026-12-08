using System.ComponentModel.DataAnnotations;
using CorporateSafetyMeeting.API.Common;
using CorporateSafetyMeeting.API.DTOs.Requests;
using CorporateSafetyMeeting.API.Models;

namespace CorporateSafetyMeeting.API.Services.Implementations;

internal static class RecurrenceRules
{
    public const int MaximumOccurrences = 1000;

    public static string Validate(CreateMeetingRecurrenceRequest request, string frequencyName)
    {
        // Validate persisted legacy configurations too, not only newly bound HTTP requests.
        var errors = new List<ValidationResult>();
        if (!Validator.TryValidateObject(request, new ValidationContext(request), errors, true))
            throw new RequestValidationException(string.Join(" ", errors.Select(error => error.ErrorMessage)));

        var frequency = frequencyName.Trim().ToUpperInvariant();
        if (frequency is not ("DAILY" or "WEEKLY" or "MONTHLY" or "QUARTERLY" or "YEARLY"))
            throw new RequestValidationException("The selected recurrence frequency is not supported.");
        if (frequency == "WEEKLY") ParseWeekdays(request.DaysOfWeek);
        else if (!string.IsNullOrWhiteSpace(request.DaysOfWeek))
            throw new RequestValidationException("Days of week are only allowed for weekly recurrence.");
        if (frequency is "DAILY" or "WEEKLY" && request.DayOfMonth is not null)
            throw new RequestValidationException("A day of month is only allowed for monthly, quarterly or yearly recurrence.");
        if (frequency != "YEARLY" && request.MonthOfYear is not null)
            throw new RequestValidationException("A month of year is only allowed for yearly recurrence.");
        return frequency;
    }

    public static int[] ParseWeekdays(string? value)
    {
        var names = Enum.GetNames<DayOfWeek>();
        var tokens = (value ?? "").Split(',', StringSplitOptions.TrimEntries);
        if (tokens.Any(token => !names.Contains(token, StringComparer.OrdinalIgnoreCase)))
            throw new RequestValidationException("Weekly recurrence requires comma-separated weekday names, such as Monday,Wednesday.");
        // Monday = 0 through Sunday = 6. Do not accept numeric enum values.
        return tokens.Select(token => ((int)Enum.Parse<DayOfWeek>(token, true) + 6) % 7)
            .Distinct().Order().ToArray();
    }

    public static string NormalizeWeekdays(string value) => string.Join(',',
        ParseWeekdays(value).Select(day => ((DayOfWeek)((day + 1) % 7)).ToString()));

    // A "Never" series is a rolling window: dates from windowStart (normally today) to one year after it.
    // Dates before windowStart are skipped without counting toward the generation limit, so the pattern stays
    // anchored on the schedule start however long the series has been running.
    public static List<DateOnly> Dates(DateOnly start, CreateMeetingRecurrenceRequest request, string frequencyName, DateOnly? windowStart = null)
    {
        var frequency = Validate(request, frequencyName);
        var from = request.RecurrenceEndType == "Never" && windowStart > start ? windowStart.Value : start;
        var end = request.RecurrenceEndType switch
        {
            "Date" => request.EndDate!.Value,
            "Never" => from.Year >= 9998 ? DateOnly.MaxValue : from.AddYears(1),
            _ => DateOnly.MaxValue
        };
        if (end < start) throw new RequestValidationException("Recurrence end date must not be before the schedule start date.");

        var target = request.RecurrenceEndType == "Occurrences" ? request.TotalOccurrences : null;
        var weekdays = frequency == "WEEKLY" ? ParseWeekdays(request.DaysOfWeek) : [];
        var weekStart = start.DayNumber - ((int)start.DayOfWeek + 6) % 7;
        var result = new List<DateOnly>();

        // Every period after the first contributes at least one date, so the loop ends at the end date, the
        // occurrence target or the generation limit. The period cap only guards against malformed data.
        for (long period = 0; period <= 200_000; period++)
        {
            var candidates = new List<long>();
            if (frequency == "DAILY")
                candidates.Add(start.DayNumber + period * request.RepeatInterval);
            else if (frequency == "WEEKLY")
                candidates.AddRange(weekdays.Select(day => weekStart + period * 7 * request.RepeatInterval + day));
            else
            {
                long year;
                int month;
                if (frequency == "YEARLY")
                {
                    year = start.Year + period * request.RepeatInterval;
                    month = request.MonthOfYear ?? start.Month;
                }
                else
                {
                    var monthIndex = (start.Year - 1L) * 12 + start.Month - 1
                        + period * request.RepeatInterval * (frequency == "QUARTERLY" ? 3 : 1);
                    year = monthIndex / 12 + 1;
                    month = (int)(monthIndex % 12) + 1;
                }
                if (year > 9999) break;
                var day = Math.Min(request.DayOfMonth ?? start.Day, DateTime.DaysInMonth((int)year, month));
                candidates.Add(new DateOnly((int)year, month, day).DayNumber);
            }

            foreach (var dayNumber in candidates)
            {
                if (dayNumber < from.DayNumber) continue;
                if (dayNumber > end.DayNumber) return Finish(result, target);
                if (result.Count == MaximumOccurrences)
                    throw new RequestValidationException($"Generation is limited to {MaximumOccurrences} intended dates. Shorten the date range.");
                result.Add(DateOnly.FromDayNumber((int)dayNumber));
                if (target.HasValue && result.Count == target) return result;
            }
        }
        return Finish(result, target);
    }

    private static List<DateOnly> Finish(List<DateOnly> dates, int? target)
    {
        if (target.HasValue && dates.Count != target)
            throw new RequestValidationException("The requested occurrence count exceeds the supported calendar range.");
        return dates;
    }

    public static CreateMeetingRecurrenceRequest FromEntity(MeetingRecurrence value) => new()
    {
        MeetingSeriesId = value.MeetingSeriesId, RecurrenceFrequencyId = value.RecurrenceFrequencyId,
        RepeatInterval = value.RepeatInterval, DaysOfWeek = value.DaysOfWeek, DayOfMonth = value.DayOfMonth,
        MonthOfYear = value.MonthOfYear, RecurrenceEndType = value.RecurrenceEndType,
        EndDate = value.EndDate, TotalOccurrences = value.TotalOccurrences
    };
}
