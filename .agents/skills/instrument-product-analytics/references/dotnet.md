> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# .NET

Canonical URL: https://posthog.com/docs/libraries/dotnet

## On this page

- [Installation](#installation)
- [Working with .NET Feature Management](#working-with-net-feature-management)
- [Using the core package without ASP.NET Core](#using-the-core-package-without-aspnet-core)
- [Debug mode](#debug-mode)
- [Identifying users](#identifying-users)
- [Capturing events](#capturing-events)
- [Request context](#request-context)
- [Error tracking](#error-tracking)
- [Logs](#logs)
- [Person profiles and properties](#person-profiles-and-properties)
- [Alias](#alias)
- [Group analytics](#group-analytics)
- [Feature flags](#feature-flags)
- [Experiments (A/B tests)](#experiments-ab-tests)
- [Prompt management](#prompt-management)
- [AI observability](#ai-observability)
- [Transactional emails](#transactional-emails)
- [GeoIP properties](#geoip-properties)
- [Serverless environments (Azure Functions/Render/Lambda/...)](#serverless-environments-azure-functionsrenderlambda)

This is an optional library you can install if you're working with .NET Core. It uses an internal queue to make calls fast and non-blocking. It also batches requests and flushes asynchronously, making it perfect to use in any part of your web app or other server side application that needs performance.

## Installation

The `PostHog` package supports any .NET platform that targets .NET Standard 2.1 or .NET 8+, including MAUI, Blazor, and console applications. The `PostHog.AspNetCore` package provides additional conveniences for ASP.NET Core applications such as streamlined registration, request-scoped caching, and integration with [.NET Feature Management](https://learn.microsoft.com/en-us/azure/azure-app-configuration/feature-management-dotnet-reference).

> **Note:** We actively test with ASP.NET Core. Other platforms should work but haven't been specifically tested. If you encounter issues, please [report them on GitHub](https://github.com/PostHog/posthog-dotnet/issues).

> **Not supported:** Classic UWP (requires .NET Standard 2.0 only). Microsoft has [deprecated UWP](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/migrate-to-windows-app-sdk/migrate-to-windows-app-sdk-ovw) in favor of the Windows App SDK. For Unity projects, see our dedicated [Unity SDK](https://posthog.com/docs/libraries/unity.md).

```bash
dotnet add package PostHog.AspNetCore --version 2.10.0
```

In your `Program.cs` (or `Startup.cs` for ASP.NET Core 2.x) file, add the following code:

```csharp
using PostHog;

var builder = WebApplication.CreateBuilder(args);

// Add PostHog to the dependency injection container as a singleton.
builder.AddPostHog();
```

Make sure to configure PostHog with your project token, instance address, and optional personal API key. For example, in `appsettings.json`:

```json
{
  "PostHog": {
    "ProjectToken": "<ph_project_token>",
    "HostUrl": "https://us.i.posthog.com"
  }
}
```

> **Note:** If the host is not specified, the default host `https://us.i.posthog.com` is used.

Use a secrets manager to store your personal API key. For example, when developing locally you can use the `UserSecrets` feature of the `dotnet` CLI:

```bash
dotnet user-secrets init
dotnet user-secrets set "PostHog:PersonalApiKey" "phx_..."
```

You can find your project token and instance address in the [project settings](https://app.posthog.com/project/settings) page in PostHog.

## Working with .NET Feature Management

`PostHog.AspNetCore` supports [.NET Feature Management](https://learn.microsoft.com/en-us/azure/azure-app-configuration/feature-management-dotnet-reference). This enables you to use the <feature /\> tag helper and the `FeatureGateAttribute` in your ASP.NET Core applications to gate access to certain features using PostHog feature flags.

To use feature flags with the .NET Feature Management library, you'll need to implement the `IPostHogFeatureFlagContextProvider` interface. The quickest way to do that is to inherit from the `PostHogFeatureFlagContextProvider` class and override the `GetDistinctId` and `GetFeatureFlagOptionsAsync` methods.

```csharp
public class MyFeatureFlagContextProvider(IHttpContextAccessor httpContextAccessor)
    : PostHogFeatureFlagContextProvider
{
    protected override string? GetDistinctId()
        => httpContextAccessor.HttpContext?.User.Identity?.Name;

    protected override ValueTask<FeatureFlagOptions> GetFeatureFlagOptionsAsync()
    {
        // In a real app, you might get this information from a
        // database or other source for the current user.
        return ValueTask.FromResult(
            new FeatureFlagOptions
            {
                PersonProperties = new Dictionary<string, object?>
                {
                    ["email"] = "some-test@example.com"
                },
                OnlyEvaluateLocally = true
            });
    }
}
```

Then, register your implementation in `Program.cs` (or `Startup.cs`):

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.AddPostHog(options => {
    options.UseFeatureManagement<MyFeatureFlagContextProvider>();
});
```

With this in place, you can now use `feature` tag helpers in your Razor views:

```html
<feature name="awesome-new-feature">
    <p>This is the new feature!</p>
</feature>
<feature name="awesome-new-feature" negate="true">
    <p>Sorry, no awesome new feature for you.</p>
</feature>
```

Multivariate feature flags are also supported:

```html
<feature name="awesome-new-feature" value="variant-a">
    <p>This is the new feature variant A!</p>
</feature>
<feature name="awesome-new-feature" value="variant-b">
    <p>This is the new feature variant B!</p>
</feature>
```

You can also use the `FeatureGateAttribute` to gate access to controllers or actions:

```csharp
[FeatureGate("awesome-new-feature")]
public class NewFeatureController : Controller
{
    public IActionResult Index()
    {
        return View();
    }
}
```

## Using the core package without ASP.NET Core

If you're not using ASP.NET Core (for example, in a console application, MAUI app, or Blazor WebAssembly), install the `PostHog` package instead of `PostHog.AspNetCore`. This package has no ASP.NET Core dependencies and can be used in any .NET project targeting .NET Standard 2.1 or .NET 8+.

```bash
dotnet add package PostHog --version 2.23.0
```

The `PostHogClient` class must be implemented as a singleton in your project. For `PostHog.AspNetCore`, this is handled by the `builder.AddPostHog();` method. For the `PostHog` package, you can do the following if you're using dependency injection:

```csharp
builder.Services.AddPostHog();
```

If you're not using a `builder` (such as in a console application), you can do the following:

```csharp
using PostHog;

var services = new ServiceCollection();
services.AddPostHog();
var serviceProvider = services.BuildServiceProvider();
var posthog = serviceProvider.GetRequiredService<IPostHogClient>();
```

The `AddPostHog` methods accept an optional `Action<PostHogOptions>` parameter that you can use to configure the client.

If you're not using dependency injection, you can create a static instance of the `PostHogClient` class and use that everywhere in your project:

```csharp
using PostHog;

public static readonly PostHogClient PostHog = new(new PostHogOptions {
    ProjectToken = "<ph_project_token>",
    HostUrl = new Uri("https://us.i.posthog.com"),
    PersonalApiKey = Environment.GetEnvironmentVariable(
      "PostHog__PersonalApiKey")
});
```

## Debug mode

If you're not seeing the expected events being captured, the feature flags being evaluated, or the surveys being shown, you can enable debug mode to see what's happening.

To see detailed logging, set the log level to `Debug` or `Trace` in `appsettings.json`:

```json
{
  "DetailedErrors": true,
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning",
      "PostHog": "Trace"
    }
  },
  ...
}
```

## Identifying users

> **Identifying users is required.** Backend events need a `distinct_id` that matches the ID your frontend uses when calling `posthog.identify()`. Without this, backend events are orphaned — they can't be linked to frontend event captures, [session replays](https://posthog.com/docs/session-replay.md), [LLM traces](https://posthog.com/docs/ai-engineering.md), or [error tracking](https://posthog.com/docs/error-tracking.md).
>
> See our guide on [identifying users](https://posthog.com/docs/getting-started/identify-users.md) for how to set this up.

## Capturing events

You can send custom events using `capture`:

```csharp
posthog.Capture("distinct_id_of_the_user", "user_signed_up");
```

> **Tip:** We recommend using a `[object] [verb]` format for your event names, where `[object]` is the entity that the behavior relates to, and `[verb]` is the behavior itself. For example, `project created`, `user signed up`, or `invite sent`.

### Setting event properties

Optionally, you can include additional information with the event by including a [properties](https://posthog.com/docs/data/events.md#event-properties) object:

```csharp
posthog.Capture(
    "distinct_id_of_the_user",
    "user_signed_up",
    properties: new() {
        ["login_type"] = "email",
        ["is_free_trial"] = "true"
    }
);
```

### Sending page views

If you're aiming for a backend-only implementation of PostHog and won't be capturing events from your frontend, you can send `$pageview` events from your backend like so:

```csharp
using PostHog;
using Microsoft.AspNetCore.Http.Extensions;

posthog.CapturePageView(
    "distinct_id_of_the_user",
    HttpContext.Request.GetDisplayUrl());
```

## Request context

For ASP.NET Core apps using `PostHog.AspNetCore`, add request context middleware before routes that call PostHog. This reads incoming PostHog tracing headers and attaches request metadata to captures, exceptions, and feature flag evaluation inside the request.

Program.cs

```csharp
using PostHog;
using PostHog.AspNetCore;

var builder = WebApplication.CreateBuilder(args);
builder.AddPostHog();

var app = builder.Build();

app.UsePostHogRequestContext();
```

If you're using [PostHog JS](https://posthog.com/docs/libraries/js.md) on the frontend, configure [`tracing_headers`](https://posthog.com/docs/libraries/js/config.md#tracing-headers) for your ASP.NET Core backend hostname so browser requests include the session and distinct ID headers.

The middleware reads `X-PostHog-Distinct-Id` and `X-PostHog-Session-Id` as request-scoped analytics context. It also adds request metadata such as `$current_url`, `$request_method`, `$request_path`, `$user_agent`, and `$ip`. Explicit distinct IDs and event properties always override request context.

Tracing headers are client-controlled analytics context, not authentication or authorization. For security-sensitive server-side decisions, pass an authenticated distinct ID explicitly. You can ignore tracing headers while still collecting request metadata:

```csharp
app.UsePostHogRequestContext(options =>
{
    options.UseTracingHeaders = false;
});
```

Request-context overloads like `posthog.Capture("checkout started")` and `posthog.EvaluateFlagsAsync()` use the current request distinct ID when one is available.

## Error tracking

You can manually capture exceptions using `CaptureException`. This sends a `$exception` event with stack frames, inner exceptions, aggregate exceptions, source context when available, and .NET runtime metadata.

File names, line numbers, and source context depend on debug information already available from the captured .NET stack trace. PostHog doesn't support uploading .NET PDB files yet, so production builds without runtime-accessible debug information may show less detailed stack frames.

```csharp
try
{
    ProcessOrder(orderId);
}
catch (Exception exception)
{
    posthog.CaptureException(exception, "user_distinct_id");
}
```

Add custom properties to include request, tenant, or domain context:

```csharp
posthog.CaptureException(
    exception,
    "user_distinct_id",
    new Dictionary<string, object>
    {
        ["order_id"] = orderId,
        ["environment"] = "production",
    }
);
```

The SDK can also capture exceptions automatically. Both options are off by default:

-   `CaptureExceptions` on the ASP.NET Core request context middleware captures exceptions from your request pipeline.
-   `CaptureUnhandledExceptions` on `PostHogOptions` captures unhandled runtime exceptions and unobserved task exceptions. It requires `PostHog` version 2.23.0 or later.

```csharp
app.UsePostHogRequestContext(options =>
{
    options.CaptureExceptions = true;
});
```

For the full setup guide, see the [.NET error tracking installation docs](https://posthog.com/docs/error-tracking/installation/dotnet.md).

## Logs

[PostHog Logs](https://posthog.com/docs/logs.md) doesn't use this SDK. Logs are ingested over OpenTelemetry, so you attach an OTLP exporter to the standard `ILogger` pipeline instead — see the [.NET logs installation guide](https://posthog.com/docs/logs/installation/dotnet.md).

## Person profiles and properties

The .NET SDK captures identified events by default. These create [person profiles](https://posthog.com/docs/data/persons.md). To set [person properties](https://posthog.com/docs/product-analytics/person-properties.md) in these profiles, include them when capturing an event:

```csharp
posthog.Capture(
    "distinct_id",
    "event_name",
    personPropertiesToSet: new() { ["name"] = "Max Hedgehog" },
    personPropertiesToSetOnce: new() { ["initial_url"] = "/blog" }
);
```

For more details on the difference between `$set` and `$set_once`, see our [person properties docs](https://posthog.com/docs/product-analytics/person-properties.md#what-is-the-difference-between-set-and-set_once).

To capture [anonymous events](https://posthog.com/docs/data/anonymous-vs-identified-events.md) without person profiles, set the event's `$process_person_profile` property to `false`:

```csharp
posthog.Capture(
    "distinct_id",
    "event_name",
    properties: new() {
        ["$process_person_profile"] = false
    }
)
```

## Alias

Sometimes, you want to assign multiple distinct IDs to a single user. This is helpful when your primary distinct ID is inaccessible. For example, if a distinct ID used on the frontend is not available in your backend.

In this case, you can use `alias` to assign another distinct ID to the same user.

```csharp
await posthog.AliasAsync("current_distinct_id", "new_distinct_id");
```

We strongly recommend reading our docs on [alias](https://posthog.com/docs/product-analytics/identify.md#alias-assigning-multiple-distinct-ids-to-the-same-user) to best understand how to correctly use this method.

## Group analytics

Group analytics allows you to associate an event with a group (e.g. teams, organizations, etc.). Read the [group analytics](https://posthog.com/docs/product-analytics/group-analytics.md) guide for more information.

> **Note:** This is a paid feature and is not available on the open-source or free cloud plan. Learn more on our [pricing page](https://posthog.com/pricing.md).

To capture an event and associate it with a group, add the `groups` argument to your `Capture` call:

```csharp
posthog.Capture(
    "user_distinct_id",
    "some_event",
    groups: [new Group("company", "company_id_in_your_db")]);
```

Update properties on a group, use the `GroupIdentifyAsync` method:

```csharp
await posthog.GroupIdentifyAsync(
    type: "company",
    key: "company_id_in_your_db",
    name: "Awesome Inc.",
    properties: new()
    {
        ["employees"] = 11
    }
);
```

The `name` is a special property which is used in the PostHog UI for the name of the group. If you don't specify a `name` property, the group ID will be used instead.

## Feature flags

PostHog's [feature flags](https://posthog.com/docs/feature-flags.md) enable you to safely deploy and roll back new features as well as target specific users and groups with them.

There are two steps to implement feature flags in .NET:

### Step 1: Evaluate flags once

Call `EvaluateFlagsAsync()` once for the user, then read values from the returned snapshot.

#### Boolean feature flags

```csharp
var flags = await posthog.EvaluateFlagsAsync("distinct_id_of_your_user");

if (flags.IsEnabled("flag-key"))
{
    // Do something differently for this user
    // Optional: fetch the payload
    var matchedPayload = flags.GetFlagPayload("flag-key");
}
```

#### Multivariate feature flags

```csharp
var flags = await posthog.EvaluateFlagsAsync("distinct_id_of_your_user");

var enabledVariant = flags.GetFlag("flag-key")?.VariantKey;

if (enabledVariant == "variant-key") // replace "variant-key" with the key of your variant
{
    // Do something differently for this user
    // Optional: fetch the payload
    var matchedPayload = flags.GetFlagPayload("flag-key");
}
```

`flags.GetFlag()` returns a nullable `FeatureFlag` object. Check `VariantKey` for multivariate flags and `IsEnabled` for boolean flags. It returns `null` when the flag wasn't returned by the evaluation.

> **Note:** `posthog.IsFeatureEnabledAsync()`, `posthog.GetFeatureFlagAsync()`, and `Capture(..., sendFeatureFlags: true, ...)` still work during the migration period, but they're deprecated. Prefer `EvaluateFlagsAsync()` for new code.

### Step 2: Include feature flag information when capturing events

If you want use your feature flag to breakdown or filter events in your [insights](https://posthog.com/docs/product-analytics/insights.md), you'll need to include feature flag information in those events. This ensures that the feature flag value is attributed correctly to the event.

> **Note:** This step is only required for events captured using our server-side SDKs or [API](https://posthog.com/docs/api.md).

There are two methods you can use to include feature flag information in your events:

#### Method 1: Pass the evaluated flags snapshot to `Capture()`

Pass the same `flags` object that you used for branching. This attaches the exact flag values from that evaluation and doesn't make another `/flags` request.

```csharp
var flags = await posthog.EvaluateFlagsAsync("distinct_id_of_your_user");

if (flags.IsEnabled("flag-key"))
{
    // Do something differently for this user
}

posthog.Capture(
    "distinct_id_of_your_user",
    "event_name",
    properties: null,
    groups: null,
    flags: flags
);
```

By default, this attaches every flag in the snapshot using `$feature/<flag-key>` properties and `$active_feature_flags`.

To reduce event property bloat, pass a filtered snapshot:

```csharp
// Attach only flags accessed with IsEnabled() or GetFlag() before this call
posthog.Capture(
    "distinct_id_of_your_user",
    "event_name",
    properties: null,
    groups: null,
    flags: flags.OnlyAccessed()
);

// Attach only specific flags
posthog.Capture(
    "distinct_id_of_your_user",
    "event_name",
    properties: null,
    groups: null,
    flags: flags.Only("checkout-flow", "new-dashboard")
);
```

#### Method 2: Include the `$feature/feature_flag_name` property manually

In the event properties, include `$feature/feature_flag_name: variant_key`:

```csharp
posthog.Capture(
    "distinct_id_of_your_user",
    "event_name",
    properties: new()
    {
        // Replace feature-flag-key with your flag key and "variant-key" with the key of your variant
        ["$feature/feature-flag-key"] = "variant-key",
    }
);
```

### Evaluating only specific flags

By default, `EvaluateFlagsAsync()` evaluates every flag for the user. If you only need a few flags, pass `FlagKeysToEvaluate` to request only those flags:

```csharp
var flags = await posthog.EvaluateFlagsAsync(
    "distinct_id_of_your_user",
    options: new AllFeatureFlagsOptions
    {
        FlagKeysToEvaluate = new[] { "checkout-flow", "new-dashboard" },
    }
);
```

### Sending `$feature_flag_called` events

Capturing `$feature_flag_called` events enables PostHog to know when a flag was accessed by a user and provide [analytics and insights](https://posthog.com/docs/product-analytics/insights.md) on the flag. With `EvaluateFlagsAsync()`, the SDK sends this event when you call `flags.IsEnabled()` or `flags.GetFlag()` for a flag.

The SDK deduplicates these events per `(distinct_id, flag, value)` in a local cache. If you reinitialize the PostHog client, the cache resets and `$feature_flag_called` events may be sent again. PostHog handles duplicates, so duplicate `$feature_flag_called` events don't affect your analytics.

`flags.GetFlagPayload()` doesn't send `$feature_flag_called` events and doesn't count as an access for `OnlyAccessed()`.

### Advanced: Overriding server properties

Sometimes, you may want to evaluate feature flags using [person properties](https://posthog.com/docs/product-analytics/person-properties.md), [groups](https://posthog.com/docs/product-analytics/group-analytics.md), or group properties that haven't been ingested yet, or were set incorrectly earlier.

You can provide properties to evaluate the flag with by using the `person properties`, `groups`, and `group properties` arguments. PostHog will then use these values to evaluate the flag, instead of any properties currently stored on your PostHog server.

For example:

```csharp
var flags = await posthog.EvaluateFlagsAsync(
    "distinct_id_of_the_user",
    options: new AllFeatureFlagsOptions
    {
        PersonProperties = new()
        {
            ["property_name"] = "value",
        },
        Groups = new()
        {
            new Group("your_group_type", "your_group_id")
            {
                ["group_property_name"] = "value",
            },
            new Group("another_group_type", "another_group_id")
            {
                ["group_property_name"] = "another value",
            },
        },
    }
);

if (flags.IsEnabled("flag-key"))
{
    // Do something differently for this user
}
```

### Overriding GeoIP properties

By default, a user's GeoIP properties are set using the IP address they use to capture events on the frontend. You may want to override the these properties when evaluating feature flags. A common reason to do this is when you're not using PostHog on your frontend, so the user has no GeoIP properties.

You can override GeoIP properties by including them in the `person_properties` parameter when evaluating feature flags. This is useful when you're evaluating flags on your backend and want to use the client's location instead of your server's location.

The following GeoIP properties can be overridden:

-   `$geoip_country_code`
-   `$geoip_country_name`
-   `$geoip_city_name`
-   `$geoip_city_confidence`
-   `$geoip_continent_code`
-   `$geoip_continent_name`
-   `$geoip_latitude`
-   `$geoip_longitude`
-   `$geoip_postal_code`
-   `$geoip_subdivision_1_code`
-   `$geoip_subdivision_1_name`
-   `$geoip_subdivision_2_code`
-   `$geoip_subdivision_2_name`
-   `$geoip_subdivision_3_code`
-   `$geoip_subdivision_3_name`
-   `$geoip_time_zone`

Simply include any of these properties in the `person_properties` parameter alongside your other person properties when calling feature flags.

### Evaluation contexts

Configure evaluation contexts so this SDK only evaluates flags intended for the matching application, platform, or product area. For ASP.NET Core apps using `PostHog.AspNetCore`, add them to the `PostHog` configuration section:

```json
{
    "PostHog": {
        "ProjectToken": "<ph_project_token>",
        "HostUrl": "https://us.i.posthog.com",
        "EvaluationContexts": ["main-app", "api", "backend"]
    }
}
```

For code-based configuration, set `EvaluationContexts` on `PostHogOptions`:

```csharp
var posthog = new PostHogClient(new PostHogOptions
{
    ProjectToken = "<ph_project_token>",
    HostUrl = new Uri("https://us.i.posthog.com"),
    EvaluationContexts = ["main-app", "api", "backend"],
});
```

Remote `/flags` requests from `EvaluateFlagsAsync()` include `evaluation_contexts` when configured.

For more details, see the [evaluation contexts guide](https://posthog.com/docs/feature-flags/evaluation-contexts.md).

### Local evaluation

Evaluating feature flags requires making a request to PostHog for each flag. However, you can improve performance by evaluating flags locally. Instead of making a request for each flag, PostHog will periodically request and store feature flag definitions locally, enabling you to evaluate flags without making additional requests.

It is best practice to use local evaluation flags when possible, since this enables you to resolve flags faster and with fewer API calls.

For details on how to implement local evaluation, see our [local evaluation guide](https://posthog.com/docs/feature-flags/local-evaluation.md).

## Experiments (A/B tests)

Since [experiments](https://posthog.com/docs/experiments/start-here.md) use feature flags, the code for running an experiment is very similar to the feature flags code:

```csharp
var flags = await posthog.EvaluateFlagsAsync("user_distinct_id");
var variant = flags.GetFlag("experiment-feature-flag-key")?.VariantKey;

if (variant == "variant-name")
{
    // Do something
}
```

It's also possible to [run experiments without using feature flags](https://posthog.com/docs/experiments/running-experiments-without-feature-flags.md).

## Prompt management

Fetch [managed prompts](https://posthog.com/docs/prompt-management.md) at runtime from the core package, with caching and a fallback. `SecretKey` must be a personal API key or a project secret API key with the `llm_prompt:read` scope.

```csharp
var prompt = await posthog.Prompts.GetAsync("support-system-prompt", new GetPromptOptions
{
    Label = "production",
    Fallback = "You are a helpful assistant.",
});

var systemPrompt = prompt.Compile(new Dictionary<string, object> { ["company"] = "Acme Corp" });
```

See [using prompts in .NET](https://posthog.com/docs/prompt-management.md#net) for versions, labels, caching, and linking prompts to traces.

## AI observability

`PostHog.AI` adds [AI observability](https://posthog.com/docs/ai-observability.md) for .NET applications using OpenAI or Azure OpenAI. It is currently pre-release, so expect breaking changes before a stable release.

For installation instructions, see the [OpenAI guide for .NET](https://posthog.com/docs/ai-observability/installation/openai.md#net-support) or the [Azure OpenAI guide for .NET](https://posthog.com/docs/ai-observability/installation/azure-openai.md#net-support).

## Transactional emails

From version 2.20.0, `posthog.Emails` (or `IPostHogEmails`) sends transactional emails and reads their status. All email types are in the `PostHog.Emails` namespace. See [send transactional emails with .NET](https://posthog.com/docs/workflows/installation/dotnet.md) for setup and examples.

These `PostHogOptions` set up email. Each one is from 2.20.0, except `SecretKey`, which is older.

| Option | Default | Description |
| --- | --- | --- |
| `SecretKey` | `null` | A project secret API key (`phs_...`). Sending needs the `transactional_email:write` scope (**Transactional email** set to Write). Reading a status needs `transactional_email:read` or `transactional_email:write`. Keys made with `hog_flow:write` still work. |
| `AppHost` | Your Cloud region's app host | Your PostHog app URL, such as `https://posthog.example.com`. A Cloud `HostUrl` (`us.i.posthog.com`, `us.posthog.com`, `app.posthog.com`, `eu.i.posthog.com`, `eu.posthog.com`) maps to its region's app host. For any other `HostUrl`, such as a reverse proxy or a self-hosted PostHog, set it, or each call throws `missing_app_host`. It must use `https`. |
| `AllowInsecureAppHost` | `false` | Lets the client send to an `http` `AppHost`, such as `http://localhost:8010`, for local development. The secret key and the email then travel unencrypted. Without it, an `http` `AppHost` throws `insecure_app_host`. |
| `EmailRequestTimeout` | 15 seconds | The timeout for each attempt of an email request to PostHog. A value of zero or less uses 15 seconds. An attachment upload uses the `HttpClient` timeout (100 seconds by default) instead. |
| `EmailRequestMaxRetries` | `2` | How many times the client retries an email request. A negative value uses `2`. Set `MaxRetries` on one send to change it for that send. |
| `MigratedFrom` | `null` | The email provider your sends moved from, such as `resend`. The client sends it with each email request. It must be visible ASCII characters, or each call throws `invalid_migrated_from`. |

The client retries a network error or timeout, a `409` with `idempotency_key_in_flight`, a `429` other than `quota_limited` or `upload_quota_exceeded`, and a `503`, with the same idempotency key. An attachment upload also retries a `429` or a `5xx` from the file storage. Before retry `n` (from 0), it waits about 2n seconds with jitter, at most 30 seconds, or the server's `Retry-After` when that is longer. When `Retry-After` asks for more than 30 seconds, it throws at once. Disposing the client waits for email requests in flight, retries included. After that, each call throws `client_closed`.

From 2.26.3, the client sends email to `/api/messaging/`. A self-hosted PostHog needs a version from 2026-11-18 or later, or it answers with a `404`.

### `PostHogClient.Emails`

```csharp
public IPostHogEmails Emails { get; }
```

The email client of a `PostHogClient`. From 2.20.0. With dependency injection, inject `IPostHogEmails` instead: `AddPostHog` registers it as a singleton that returns this property. When `IPostHogClient` is not a `PostHogClient`, resolving `IPostHogEmails` throws `InvalidOperationException`.

**Examples:**

```csharp
using PostHog.Emails;

public class SignupService(IPostHogEmails emails)
{
    public Task<SendEmailResult> WelcomeAsync(string to) =>
        emails.SendAsync(new SendTemplateEmailOptions
        {
            To = to,
            TemplateId = Guid.Parse("0190f6d2-7c1e-7b3a-9f5e-1c2d3e4f5a6b"),
        });
}
```

### `IPostHogEmails`

```csharp
public interface IPostHogEmails
```

Sends transactional email, from email templates made in PostHog or from content your code rendered, and reads the status of each email it sent. From 2.20.0.

#### `IPostHogEmails.SendAsync`

```csharp
Task<SendEmailResult> SendAsync(SendEmailOptions email, CancellationToken cancellationToken = default)
```

Queues one email. Pass a `SendTemplateEmailOptions` to send a template made in PostHog, or a `SendCodeEmailOptions` to send content your code rendered. The client checks every option before it makes a request. With attachments, it uploads the files PostHog does not have yet, then sends the email only when every upload succeeded. It logs each warning that PostHog returns.

**Parameters:**

| Name | Description |
| --- | --- |
| `email` | `SendEmailOptions`. A `SendTemplateEmailOptions` or a `SendCodeEmailOptions`. From 2.20.0. Required. |
| `cancellationToken` | `CancellationToken`. Cancels the send, retry waits included. From 2.20.0. Default: `default`. |

**Returns:**

| Type | Description |
| --- | --- |
| `Task<SendEmailResult>` | The queued email. It means PostHog queued the email, not that it was delivered. |

**Raises:**

| Type | Description |
| --- | --- |
| `ArgumentException` | An option is not valid, and no request was made: `To` is blank, `DistinctId` is empty, `IdempotencyKey` is not 1 to 255 visible ASCII characters, `MaxRetries` is negative, `TemplateId` is `Guid.Empty`, `TemplateKey` is not valid, `Subject` is missing, `Html` and `Text` are both missing, `ReplyTo`, `Cc` or `Bcc` holds a blank address, or an attachment is `null`, has no `Filename`, or is empty. |
| `ArgumentNullException` | `email` is `null`. |
| `EmailException` | PostHog did not queue the email, or the client can't tell whether it did. |

**Examples:**

```csharp
var sent = await posthog.Emails.SendAsync(new SendCodeEmailOptions
{
    To = "user@example.com",
    TemplateKey = "password-reset",
    Subject = "Reset your password",
    Html = "<p>Your code is 123456.</p>",
    DistinctId = "user_123",
    IdempotencyKey = "password-reset:user_123:42",
});
```

#### `IPostHogEmails.GetAsync`

```csharp
Task<EmailStatus> GetAsync(string messageId, CancellationToken cancellationToken = default)
```

Reads the status of an email that `SendAsync` queued, for 30 days after the send. It retries like a send, but it does not retry `not_found`.

**Parameters:**

| Name | Description |
| --- | --- |
| `messageId` | `string`. The `Id` of the `SendEmailResult` that `SendAsync` returned, a UUID. From 2.20.0. Required. |
| `cancellationToken` | `CancellationToken`. Cancels the read, retry waits included. From 2.20.0. Default: `default`. |

**Returns:**

| Type | Description |
| --- | --- |
| `Task<EmailStatus>` | The email's latest status. |

**Raises:**

| Type | Description |
| --- | --- |
| `ArgumentException` | `messageId` is not a UUID. No request was made. |
| `ArgumentNullException` | `messageId` is `null`. |
| `EmailException` | PostHog did not answer with the email's status. `Code` is `not_found` for an unknown ID, for an email older than 30 days, or for a few seconds after the send. |

**Examples:**

```csharp
var status = await posthog.Emails.GetAsync(sent.Id);
if (status.Status == "bounced")
{
    Console.WriteLine(status.Reason); // "hard", "soft" or "unknown"
}
```

### `SendEmailOptions`

```csharp
public abstract class SendEmailOptions
```

The options that both kinds of send take. You can't make it yourself: use `SendTemplateEmailOptions` or `SendCodeEmailOptions`.

**Properties:**

| Name | Description |
| --- | --- |
| `To` | `string`. One recipient email address. From 2.20.0. Required. |
| `DistinctId` | `string?`. The recipient's distinct ID. The email's events go to this person. Without it, they go to a person whose distinct ID is the email address. It must not be empty. From 2.20.0. Default: `null`. |
| `IdempotencyKey` | `string?`. 1 to 255 visible ASCII characters, without spaces. A send with a key that PostHog already accepted queues nothing and returns the first send's result. The same key with other options fails with `idempotency_key_reused`. Pass a key that names the email, such as `welcome:user_123`, to cover retries outside this call too. From 2.20.0. Default: a new UUID for each call, which covers the client's own retries. |
| `MaxRetries` | `int?`. Overrides `EmailRequestMaxRetries` for this send. `0` turns retries off. It must not be negative. From 2.20.0. Default: `null` (the client's `EmailRequestMaxRetries`). |

### `SendTemplateEmailOptions`

```csharp
public sealed class SendTemplateEmailOptions : SendEmailOptions
```

Sends an email template made transactional in PostHog. The template sets its own sender, subject, content, sensitivity, and tracking. From 2.20.0. It also takes every property of `SendEmailOptions`.

**Properties:**

| Name | Description |
| --- | --- |
| `TemplateId` | `Guid`. The ID of an email template made transactional in PostHog. It must not be `Guid.Empty`. From 2.20.0. Required. |
| `TemplateData` | `IReadOnlyDictionary<string, object>?`. Values for the template's `{{ variables.* }}` placeholders. From 2.20.0. Default: `null` (sends an empty object). |

**Examples:**

```csharp
await posthog.Emails.SendAsync(new SendTemplateEmailOptions
{
    To = "user@example.com",
    TemplateId = Guid.Parse("0190f6d2-7c1e-7b3a-9f5e-1c2d3e4f5a6b"),
    TemplateData = new Dictionary<string, object> { ["name"] = "Ada" },
});
```

### `SendCodeEmailOptions`

```csharp
public sealed class SendCodeEmailOptions : SendEmailOptions
```

Sends email content your code rendered. PostHog sends it as is and never stores it. It needs `Html`, `Text`, or both. To send a React email, render it to HTML first. From 2.20.0. It also takes every property of `SendEmailOptions`.

A PostHog version that does not take `Cc` or `Bcc` yet refuses the send with `validation_error`, and `Field` names the field. A project that can't send files yet gets `field_not_accepted`. A PostHog version without file uploads, or a project that can't send email from code, answers `not_found` on `attachments`. None of them sends the email.

**Properties:**

| Name | Description |
| --- | --- |
| `TemplateKey` | `string`. Names the email, such as `password-reset`, so its metrics, logs, and status group under it in PostHog. Letters, digits, hyphens, and underscores, at most 400. From 2.20.0. Required. |
| `Subject` | `string`. The subject line. From 2.20.0. Required. |
| `Html` | `string?`. The HTML body. From 2.20.0. Default: `null`. |
| `Text` | `string?`. The plain-text body. Without it, PostHog makes it from `Html`. From 2.20.0. Default: `null`. |
| `From` | `string?`. A verified sender, such as `Acme <security@example.com>`. From 2.20.0. Default: `null` (the project's default sender). |
| `ReplyTo` | `IReadOnlyList<string>?`. The addresses that replies go to. From 2.20.0. Default: `null`. |
| `Cc` | `IReadOnlyList<string>?`. Bare addresses, such as `finance@example.com`, that get a visible copy. At most 10. An empty list is left out of the request. From 2.25.0. Default: `null`. |
| `Bcc` | `IReadOnlyList<string>?`. Bare addresses that get a copy the other recipients never see. At most 10. An empty list is left out of the request. From 2.25.0. Default: `null`. |
| `Attachments` | `IReadOnlyList<EmailAttachment>?`. Files sent with the email: at most 10, and at most 40 MB for the whole email after Base64 encoding, which is about 29 MB of files. The client checks both limits before any request. Uploads go to the storage host that PostHog names, never carry the secret key, and never follow a redirect. From 2.25.0. Default: `null`. |
| `Sensitive` | `bool?`. Set `true` when the email carries login links, reset tokens, or codes. A sensitive email keeps its links unchanged unless `Tracking` turns clicks on, leaves its subject off engagement events, and keeps its content out of logs. Needs PostHog's API support for `sensitive`, which is rolling out. Until then, PostHog refuses a send that sets it. From 2.24.0. Default: `null` (the setting of the PostHog template whose key matches `TemplateKey`, or sensitive when no template matches). |
| `Tracking` | `EmailTracking?`. What PostHog tracks for the email. Needs PostHog's API support for `tracking`, which is rolling out. Until then, PostHog refuses a send that sets it. From 2.24.0. Default: `null` (PostHog counts opens and captures engagement events, and tracks clicks only when the email is not sensitive). |
| `CaptureEngagement` | `bool`. Obsolete from 2.24.0: use `Tracking = new EmailTracking { Engagement = false }`. Whether PostHog captures the email's engagement events. A send can't set both this and `Tracking`. From 2.20.0. Default: `true` (left out of the request unless you set it). |

**Examples:**

```csharp
await posthog.Emails.SendAsync(new SendCodeEmailOptions
{
    To = "user@example.com",
    TemplateKey = "invoice",
    Subject = "Your invoice",
    Html = "<img src=\"cid:logo\"><p>Your invoice is attached.</p>",
    Cc = ["finance@example.com"],
    Attachments =
    [
        new EmailAttachment { Filename = "invoice.pdf", Content = await File.ReadAllBytesAsync("invoice.pdf") },
        new EmailAttachment { Filename = "logo.png", Content = logoBytes, ContentId = "logo" },
    ],
    Tracking = new EmailTracking { Clicks = false },
});
```

### `EmailAttachment`

```csharp
public sealed class EmailAttachment
```

A file sent with a `SendCodeEmailOptions` email. The client names the file by the SHA-256 of its bytes, and uploads it only when PostHog does not have it yet. From 2.25.0.

**Properties:**

| Name | Description |
| --- | --- |
| `Filename` | `string`. The file name the recipient sees, such as `invoice.pdf`. No path. From 2.25.0. Required. |
| `Content` | `ReadOnlyMemory<byte>`. The file's bytes. PostHog can't get a file from a path or a URL, so read the file first. An empty file throws `ArgumentException`. From 2.25.0. Required. |
| `ContentType` | `string?`. The MIME type, such as `application/pdf`. From 2.25.0. Default: `null` (the type follows from `Filename`). |
| `ContentId` | `string?`. Shows the file inline. With `logo`, reference it in the HTML as `<img src="cid:logo">`. From 2.25.0. Default: `null`. |

### `EmailTracking`

```csharp
public sealed class EmailTracking
```

What PostHog tracks for an email your code rendered: opens, clicks, and engagement events. A `bool` converts to it implicitly: `true` is `All` and `false` is `None`. A kind that you do not set takes its default. Click tracking needs open tracking. From 2.24.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `EmailTracking()` | Constructor | Makes tracking that sets each kind on its own. |
| `All` | `static EmailTracking` | Turns on opens, clicks, and engagement events. |
| `None` | `static EmailTracking` | Turns off opens, clicks, and engagement events, and any kind PostHog adds later. The email then has no open pixel and no rewritten links. |
| `FromBoolean(bool all)` | `static EmailTracking` | Returns `All` for `true` and `None` for `false`. |
| `Opens` | `bool?` | Whether the email carries PostHog's open pixel. Default: `true`. |
| `Clicks` | `bool?` | Whether PostHog rewrites the email's links to count clicks. Links that you opt out one by one stay as they are. Default: `true`, unless the email is sensitive. |
| `Engagement` | `bool?` | Whether PostHog captures the email's engagement events (sent, delivered, opened, clicked, bounced) on the recipient. When a project admin turned engagement capture off, PostHog captures nothing. Default: `true`. |

### `SendEmailResult`

```csharp
public sealed class SendEmailResult
```

The email PostHog queued. It does not mean that the email was delivered. From 2.20.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `Id` | `string` | The message ID, a UUID. Pass it to `GetAsync`. |
| `Replayed` | `bool` | `true` when PostHog had already accepted this idempotency key and returned the first send's result. |
| `Warnings` | `IReadOnlyList<EmailWarning>` | The warnings PostHog returned. The client also logs each one. Empty when there are none. |

### `EmailWarning`

```csharp
public sealed class EmailWarning
```

A warning that PostHog returned with a queued email. From 2.20.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `Code` | `string` | PostHog's warning code. |
| `Message` | `string` | What the warning means. |
| `Fix` | `string?` | How to fix it, when PostHog said. |

### `EmailStatus`

```csharp
public sealed class EmailStatus
```

What happened to an email that `SendAsync` queued. From 2.20.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `Id` | `string` | The message ID that `SendAsync` returned. |
| `Status` | `string` | `queued` (waits to go out), `sent` (handed to the email provider), `failed` (not sent, and `Reason` says why), `delivered` (the recipient's mail server accepted it), `bounced`, or `complained`. Later PostHog versions can return other values. |
| `CreatedAt` | `DateTimeOffset` | When PostHog queued the email. |
| `StatusAt` | `DateTimeOffset` | When the email got its current status. |
| `Reason` | `string?` | Why a failed email was not sent, such as `provider_error` or `recipient_suppressed`, or the bounce type of a bounced email: `hard`, `soft`, or `unknown`. `null` otherwise. |

### `EmailException`

```csharp
public sealed class EmailException : Exception
```

PostHog did not queue the email or return its status, or the client can't tell whether it did. Branch on `Code`, PostHog's stable error code, or on `Name`, a coarse category. The message never contains the secret key or the request body. A `network_error` or a `503` does not mean the email failed, because PostHog can have queued it: retry with the same idempotency key. From 2.20.0.

The standard exception constructors (`()`, `(string message)`, and `(string message, Exception innerException)`) set `Code` to `unexpected_error`.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `Code` | `string` | PostHog's error code, such as `recipient_suppressed` or `quota_limited`, or a client code from the table below. `api_error` when PostHog answered without a code. |
| `Name` | `string` | A coarse category: `validation_error`, `missing_api_key`, `invalid_permission`, `not_found`, `concurrent_idempotent_requests`, `invalid_idempotent_request`, `rate_limit_exceeded`, `monthly_quota_exceeded`, `service_unavailable`, or `application_error`. |
| `Message` | `string` | What went wrong, from PostHog's `detail` when it sent one. |
| `StatusCode` | `HttpStatusCode?` | The HTTP status when PostHog answered, or the file storage's status for `attachment_upload_failed`. `null` for a client code. |
| `Why` | `string?` | Why PostHog refused the request, when it said. For `attachment_upload_failed`, the file storage's answer. |
| `Fix` | `string?` | How to fix the request, when PostHog said. |
| `DocsUrl` | `Uri?` | A docs page about the error, when PostHog named one. |
| `Field` | `string?` | The request field the error is about, such as `attachments`, when PostHog named one. |
| `RetryAfter` | `TimeSpan?` | How long PostHog asked the client to wait before it sends again. |

The client sets these codes itself, without an HTTP status unless the table says otherwise:

| Code | Name | When |
| --- | --- | --- |
| `missing_secret_key` | `missing_api_key` | `SecretKey` is not set. |
| `missing_app_host` | `application_error` | `HostUrl` is not PostHog Cloud and `AppHost` is not set, or `AppHost` is not an absolute `http` or `https` URL. |
| `insecure_app_host` | `application_error` | `AppHost` uses `http` and `AllowInsecureAppHost` is `false`. |
| `invalid_migrated_from` | `validation_error` | `MigratedFrom` holds characters that are not visible ASCII. |
| `client_disabled` | `application_error` | The client is disabled, for example because it has no project token. |
| `client_closed` | `application_error` | The client was disposed. |
| `too_many_attachments` | `validation_error` | The email has more than 10 files. From 2.25.0. |
| `message_too_large` | `validation_error` | The email is over 40 MB after Base64 encoding. From 2.25.0. |
| `network_error` | `service_unavailable` | A request failed or timed out before PostHog answered. |
| `api_error` | From the HTTP status | PostHog answered without an error code, or a success without a message ID or a status. |
| `attachment_upload_failed` | `service_unavailable` for a `429` or `5xx`, otherwise `application_error` | The file storage refused or redirected an upload. `StatusCode` is the storage's status. From 2.25.0. |
| `unexpected_error` | `application_error` | Only from the public constructors. |

For the codes that PostHog returns, and which ones to retry, see [what to retry](https://posthog.com/docs/workflows/transactional/retries-and-errors.md#what-to-retry).

**Examples:**

```csharp
try
{
    await posthog.Emails.SendAsync(email);
}
catch (EmailException e) when (e.Name == "rate_limit_exceeded")
{
    // Retry later with the same IdempotencyKey.
}
```

## GeoIP properties

The `posthog-dotnet` library disregards the server IP, does not add the GeoIP properties, and does not use the values for feature flag evaluations.

## Serverless environments (Azure Functions/Render/Lambda/...)

By default, the library buffers events before sending them to the `/batch` endpoint for better performance. This can lead to lost events in serverless environments if the .NET process is terminated by the platform before the buffer is fully flushed.

To avoid this, call `await posthog.FlushAsync()` after processing every request by adding it as a middleware to your server. This allows `posthog.Capture()` to remain asynchronous for better performance.
