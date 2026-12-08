namespace CorporateSafetyMeeting.API.Auth;

public enum MeetingResource { Series, Schedule, Recurrence, Participant, Occurrence }

// Declares that a route argument identifies a meeting record and what the caller must be allowed to do with the meeting
// it belongs to. MeetingAccessFilter resolves the record to its series or occurrence and checks access before the action
// runs (administrators always pass). Unknown records are reported as 404.
//   * On a controller it applies to every action that has the argument; on an action it replaces the controller's
//     declaration for the same argument.
//   * Series, Schedule and Recurrence require managing the series (its organizer). Participant and Occurrence take an
//     operation: "read" (anyone who can see the meeting), "manage" (its organizer), "start"/"end" (organizer or host).
// Services repeat their own checks after locking rows; this is the first gate, so a request for someone else's meeting
// is refused before any work is done.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
public sealed class MeetingScopeAttribute(MeetingResource resource, string argument = "id", string operation = "manage") : Attribute
{
    public MeetingResource Resource { get; } = resource;
    public string Argument { get; } = argument;
    public string Operation { get; } = operation;
}

// Request bodies that name the meeting series they change: the caller must manage that series.
public interface ISeriesScopedRequest
{
    long MeetingSeriesId { get; }
}

// Request bodies that name the meeting they act on, and what that requires (default: managing it).
public interface IOccurrenceScopedRequest
{
    long MeetingOccurrenceId { get; }
    string AccessOperation => "manage";
}
