namespace CorporateSafetyMeeting.API.Common;

public sealed class RequestValidationException(string message) : Exception(message);
