namespace CorporateSafetyMeeting.API.Common;

public sealed class RequestConflictException(string message) : Exception(message);
