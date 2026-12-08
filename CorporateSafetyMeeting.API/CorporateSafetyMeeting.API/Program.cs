using CorporateSafetyMeeting.API.Data;
using Microsoft.EntityFrameworkCore;
using CorporateSafetyMeeting.API.Services.Interfaces;
using CorporateSafetyMeeting.API.Services.Implementations;
using CorporateSafetyMeeting.API.Common;
using Microsoft.AspNetCore.Mvc;
using CorporateSafetyMeeting.API.Auth;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.DataProtection;

var builder = WebApplication.CreateBuilder(args);

// The connection string is never stored in appsettings.json. Development: .NET user-secrets
// (run "node scripts/setup-db-role.mjs" in the web project). Other environments: the
// ConnectionStrings__DefaultConnection environment variable, using the least-privileged safetymeet_app login.
if (string.IsNullOrWhiteSpace(builder.Configuration.GetConnectionString("DefaultConnection")))
    throw new InvalidOperationException("Database connection is not configured. In development run \"node scripts/setup-db-role.mjs\" " +
        "from the web project to store it in user-secrets; otherwise set the ConnectionStrings__DefaultConnection environment variable.");

// Controllers
builder.Services.AddControllers(options => { options.Filters.Add<AuditActorFilter>(-3000); options.Filters.Add<MeetingAccessFilter>(); options.Filters.Add<ApiValidationFilter>(); }).ConfigureApiBehaviorOptions(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .SelectMany(entry => entry.Value!.Errors.Select(error =>
                string.IsNullOrWhiteSpace(error.ErrorMessage)
                    ? $"Invalid value for {entry.Key}." : error.ErrorMessage))
            .Distinct().ToList();
        return new BadRequestObjectResult(new ApiResponse<object>
        {
            Success = false, Message = string.Join(" ", errors), Errors = errors
        });
    };
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularPolicy", policy =>
    {
        policy
            .WithOrigins(
                "http://localhost:4200",
                "https://localhost:4200"
            )
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

// Swagger
builder.Services.AddDbContext<AuthDbContext>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddSingleton<SetupKey>();
builder.Services.AddSingleton<SignInThrottle>();
// Keys protect sign-in cookies, CSRF tokens and queued guest-invitation links. Keep them in a fixed folder so a
// restart (or hosting as a service/IIS without a user profile) does not sign everyone out or break queued emails.
// Override with DataProtection:KeysDirectory; on Windows the key files are encrypted with DPAPI.
var keyDirectory = builder.Configuration["DataProtection:KeysDirectory"] is { Length: > 0 } configuredKeys ? configuredKeys
    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SafetyMeet", "DataProtection-Keys");
var dataProtection = builder.Services.AddDataProtection().SetApplicationName("CorporateSafetyMeeting")
    .PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
if (OperatingSystem.IsWindows()) dataProtection.ProtectKeysWithDpapi();
// The Angular dev/LAN server proxies every request from this machine. Trust X-Forwarded-For only from
// loopback (the defaults), so sign-in limits apply to each user's real device address.
builder.Services.Configure<ForwardedHeadersOptions>(options => options.ForwardedHeaders = ForwardedHeaders.XForwardedFor);
builder.Services.AddSingleton<AuthPasswords>();
builder.Services.AddScoped<SessionEvents>();
builder.Services.AddScoped<GuestIdentityStore>();
builder.Services.AddScoped<GuestSessionEvents>();
builder.Services.AddScoped<MeetingGuestService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<MeetingAccess>();
builder.Services.AddAuthentication(options =>
{
    options.DefaultScheme = "AppOrGuest";
    options.DefaultSignInScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    options.DefaultSignOutScheme = CookieAuthenticationDefaults.AuthenticationScheme;
}).AddPolicyScheme("AppOrGuest", null, options =>
{
    options.ForwardDefaultSelector = context => context.Request.Path.StartsWithSegments("/guestHub") || context.Request.Path.StartsWithSegments("/api/guest-access")
        ? "Guest" : CookieAuthenticationDefaults.AuthenticationScheme;
}).AddCookie(options =>
{
    options.Cookie.Name = "csm.session";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
    options.EventsType = typeof(SessionEvents);
}).AddCookie("Guest", options =>
{
    options.Cookie.Name = "csm.guest";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = false;
    options.EventsType = typeof(GuestSessionEvents);
});
builder.Services.AddAuthorization(options =>
{
    // Every endpoint states who may call it: Administrator, Workspace (any signed-in employee), Planner (administrators and
    // organizers), Room or GuestOnly. Endpoints that forget fall back to administrators only.
    var administrator = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireRole("Administrator")
        .RequireClaim("password_change_required", "false").Build();
    options.FallbackPolicy = administrator;
    options.AddPolicy("Administrator", administrator);
    options.AddPolicy("Workspace", policy => policy.RequireAuthenticatedUser().RequireRole("Administrator", "Organizer", "Employee").RequireClaim("password_change_required", "false"));
    options.AddPolicy("Planner", policy => policy.RequireAuthenticatedUser().RequireRole("Administrator", "Organizer").RequireClaim("password_change_required", "false"));
    options.AddPolicy("Room", policy => policy.RequireAuthenticatedUser().RequireRole("Administrator", "Organizer", "Employee", "Guest").RequireClaim("password_change_required", "false"));
    options.AddPolicy("GuestOnly", policy => policy.RequireAuthenticatedUser().RequireRole("Guest"));
});
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "csm.antiforgery";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.AddRateLimiter(options =>
{
    // Counted per client IP, so one noisy device cannot block sign-in for everyone else.
    options.AddPolicy("credentials", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    options.OnRejected = async (context, token) => {
        context.HttpContext.Response.StatusCode = 429;
        context.HttpContext.Response.Headers.RetryAfter = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(new ApiResponse<object> {
            Success = false, Message = "Too many sign-in attempts. Try again in a minute."
        }, token);
    };
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// PostgreSQL
builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(
        builder.Configuration.GetConnectionString("DefaultConnection")));

// SignalR
builder.Services.AddSignalR(options => { options.MaximumReceiveMessageSize = 98304; options.MaximumParallelInvocationsPerClient = 1; });
builder.Services.AddSingleton<RoomRuntime>();
builder.Services.AddSingleton<WebRtcConfiguration>();
builder.Services.AddScoped<MeetingRoomService>();
builder.Services.AddHostedService<CorporateSafetyMeeting.API.SignalR.RoomMaintenance>();

builder.Services.AddScoped<IMeetingSeriesService, MeetingSeriesService>();
builder.Services.AddScoped<IMeetingScheduleService, MeetingScheduleService>();
builder.Services.AddScoped<IMeetingParticipantService, MeetingParticipantService>();
builder.Services.AddScoped<IMeetingRecurrenceService, MeetingRecurrenceService>();
builder.Services.AddScoped<IMeetingOccurrenceService, MeetingOccurrenceService>();
builder.Services.AddScoped<IMeetingAttendanceService, MeetingAttendanceService>();
builder.Services.AddScoped<MeetingAttendanceReviewService>();
builder.Services.AddScoped<AttendanceCorrectionService>();
builder.Services.AddScoped<AttendanceReportService>();
builder.Services.AddScoped<MeetingReportService>();
builder.Services.AddScoped<MeetingInsightsService>();
builder.Services.AddScoped<MeetingEmailService>();
builder.Services.AddHostedService<MeetingEmailWorker>();
builder.Services.AddScoped<EmployeeService>();
builder.Services.AddScoped<IncidentService>();
builder.Services.AddScoped<MeetingPlannerService>();
builder.Services.AddScoped<MyWorkService>();
builder.Services.AddScoped<RollCallService>();
builder.Services.AddDbContext<FacilityDbContext>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<FacilityService>();
builder.Services.AddScoped<FacilityIntegrationService>();
builder.Services.AddScoped<FacilityChatAccess>();
builder.Services.AddScoped<FacilityChatService>();
builder.Services.AddSingleton<CorporateSafetyMeeting.API.SignalR.FacilityChatConnections>();
builder.Services.AddHostedService<CorporateSafetyMeeting.API.SignalR.FacilityChatWorker>();
builder.Services.AddScoped<MeetingInvitationService>();
builder.Services.AddScoped<AutomaticReminderService>();
builder.Services.AddScoped<AutomaticReminderDispatcher>();
builder.Services.AddHostedService<AutomaticReminderWorker>();
builder.Services.AddScoped<RecurrenceExtender>();
builder.Services.AddHostedService<MeetingClockWorker>();
builder.Services.AddScoped<IMeetingAgendaService, MeetingAgendaService>();
builder.Services.AddScoped<IMeetingMinutesService, MeetingMinutesService>();
builder.Services.AddScoped<IMeetingActionItemService, MeetingActionItemService>();
builder.Services.AddScoped<IMeetingModeMasterService, MeetingModeMasterService>();
builder.Services.AddScoped<IMeetingTypeService, MeetingTypeService>();
builder.Services.AddScoped<IMeetingLookupService, MeetingLookupService>();


MeetingLifecycle.EnforceStartWindow = builder.Configuration.GetValue("Meetings:EnforceStartWindow", true);
MeetingLifecycle.SkipPastOccurrences = builder.Configuration.GetValue("Meetings:SkipPastOccurrences", true);
var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var authDb = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
    // Escape hatch for emergencies only; a database without every update fails in unpredictable places.
    if (!app.Configuration.GetValue("Database:SkipSchemaCheck", false) && await SchemaCheck.MissingAsync(authDb) is { Length: > 0 } missing)
        throw new InvalidOperationException(SchemaCheck.Message(missing));
    if (!await authDb.Accounts.AnyAsync()) app.Services.GetRequiredService<SetupKey>().Initialize();
}

app.UseForwardedHeaders();
app.UseExceptionHandler(error => error.Run(async context => {
    context.Response.StatusCode = 500;
    await context.Response.WriteAsJsonAsync(new ApiResponse<object> {
        Success = false, Message = "The request could not be completed. Please try again."
    });
}));

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseCors("AngularPolicy");

// Browsers send Origin on WebSocket upgrades; CORS alone does not protect that transport.
app.Use(async (context, next) =>
{
    if ((context.Request.Path.StartsWithSegments("/callHub") || context.Request.Path.StartsWithSegments("/guestHub") || context.Request.Path.StartsWithSegments("/facilityChatHub")) && context.Request.Headers.TryGetValue("Origin", out var origin))
    {
        var allowed = builder.Configuration.GetSection("Room:AllowedOrigins").Get<string[]>() ?? ["http://localhost:4200", "https://localhost:4200"];
        if (!allowed.Contains(origin.ToString(), StringComparer.OrdinalIgnoreCase))
        {
            context.Response.StatusCode = 403;
            await context.Response.WriteAsJsonAsync(new ApiResponse<object> { Success = false, Message = "Room connection origin is not allowed." });
            return;
        }
    }
    await next();
});
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.Use(async (context, next) =>
{
    context.Response.Headers.CacheControl = "no-store";
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    if (context.Request.Path.StartsWithSegments("/api") &&
        !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method) && !HttpMethods.IsOptions(context.Request.Method))
    {
        try { await context.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context); }
        catch (AntiforgeryValidationException)
        {
            context.Response.StatusCode = 403;
            await context.Response.WriteAsJsonAsync(new ApiResponse<object> {
                Success = false, Message = "Your security token expired. Reload the page and try again."
            });
            return;
        }
    }
    await next();
});

app.MapControllers();

// SignalR Hub
app.MapHub<CorporateSafetyMeeting.API.SignalR.CallHub>("/callHub", options => options.CloseOnAuthenticationExpiration = true);
app.MapHub<CorporateSafetyMeeting.API.SignalR.CallHub>("/guestHub", options => options.CloseOnAuthenticationExpiration = true);
app.MapHub<CorporateSafetyMeeting.API.SignalR.FacilityChatHub>("/facilityChatHub", options => options.CloseOnAuthenticationExpiration = true);

app.Run();
