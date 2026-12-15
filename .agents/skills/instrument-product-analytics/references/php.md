> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# PHP

Canonical URL: https://posthog.com/docs/libraries/php

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Installation](#installation)
- [Identifying users](#identifying-users)
- [Capturing events](#capturing-events)
- [Person profiles and properties](#person-profiles-and-properties)
- [Alias](#alias)
- [Feature flags](#feature-flags)
- [Request context](#request-context)
- [Error tracking](#error-tracking)
- [Config options](#config-options)
- [Transactional emails](#transactional-emails)
- [Disabling the client](#disabling-the-client)
- [Flushing and shutting down](#flushing-and-shutting-down)
- [Debug mode](#debug-mode)
- [Thank you](#thank-you)

This is an optional library you can install if you're working with PHP. It uses an internal queue to batch requests, flushes at the end of the request, and optionally does so in an async manner.

Using Laravel? See our [Laravel guide](https://posthog.com/docs/libraries/laravel-php.md) for the experimental Laravel SDK or [manual integration with the PHP SDK](https://posthog.com/docs/libraries/laravel-php.md#manual-setup-with-the-php-sdk). Using the PHP SDK directly with your own instrumentation remains supported.

## Installation

Install the package with Composer:

```bash
composer require "posthog/posthog-php:^4.0"
```

In your app, set your project token before making any calls.

```php
PostHog\PostHog::init("<ph_project_token>",
  ['host' => 'https://us.i.posthog.com']
);
```

> **Note:** As a rule of thumb, we do not recommend having API keys or tokens in plaintext. Setting them as environment variables is best. The PHP SDK reads `POSTHOG_PROJECT_TOKEN` and `POSTHOG_HOST` when you omit the project token or host. If `POSTHOG_PROJECT_TOKEN` is not set, it reads `POSTHOG_API_KEY`. SDK versions before 4.23.0 read only `POSTHOG_API_KEY`.

You can find your project token and instance address in the [project settings](https://app.posthog.com/project/settings) page in PostHog.

## Identifying users

> **Identifying users is required.** Backend events need a `distinct_id` that matches the ID your frontend uses when calling `posthog.identify()`. Without this, backend events are orphaned — they can't be linked to frontend event captures, [session replays](https://posthog.com/docs/session-replay.md), [LLM traces](https://posthog.com/docs/ai-engineering.md), or [error tracking](https://posthog.com/docs/error-tracking.md).
>
> See our guide on [identifying users](https://posthog.com/docs/getting-started/identify-users.md) for how to set this up.

## Capturing events

You can send custom events using `capture`:

```php
PostHog::capture([
  'distinctId' => 'distinct_id_of_the_user',
  'event' => 'user_signed_up'
]);
```

> **Tip:** We recommend using a `[object] [verb]` format for your event names, where `[object]` is the entity that the behavior relates to, and `[verb]` is the behavior itself. For example, `project created`, `user signed up`, or `invite sent`.

### Setting event properties

Optionally, you can include additional information with the event by including a [properties](https://posthog.com/docs/data/events.md#event-properties) object:

```php
PostHog::capture([
  'distinctId' => 'distinct_id_of_the_user',
  'event' => 'user_signed_up',
  'properties' => [
    'login_type' => 'email',
    'is_free_trial' => 'true'
  ]
]);
```

### Sending page views

If you're aiming for a backend-only implementation of PostHog and won't be capturing events from your frontend, you can send `pageviews` from your backend like so:

```php
PostHog::capture([
  'distinctId' => 'distinct_id_of_the_user',
  'event' => '$pageview',
  'properties' => [
    '$current_url' => 'https://example.com'
  ]
]);
```

## Person profiles and properties

The PHP SDK captures identified events by default. These create [person profiles](https://posthog.com/docs/data/persons.md). To set [person properties](https://posthog.com/docs/product-analytics/person-properties.md), call `identify` with the user's distinct ID and properties:

```php
PostHog::identify([
    'distinctId' => 'distinct_id',
    'properties' => [
        'email' => 'max@example.com',
        'name' => 'Max Hedgehog',
    ],
]);
```

You can also include person properties when capturing an event:

```php
PostHog::capture([
    'distinctId' => 'distinct_id',
    'event' => 'event_name',
    'properties' => [
        '$set' => [
            'name' => 'Max Hedgehog'
        ],
        '$set_once' => [
            'initial_url' => '/blog'
        ]
    ]
]);
```

For more details on the difference between `$set` and `$set_once`, see our [person properties docs](https://posthog.com/docs/product-analytics/person-properties.md#what-is-the-difference-between-set-and-set_once).

To capture [anonymous events](https://posthog.com/docs/data/anonymous-vs-identified-events.md) without person profiles, set the event's `$process_person_profile` property to `false`:

```php
PostHog::capture([
    'distinctId' => 'distinct_id',
    'event' => 'event_name',
    'properties' => [
        '$process_person_profile' => false
    ]
]);
```

## Alias

Sometimes, you want to assign multiple distinct IDs to a single user. This is helpful when your primary distinct ID is inaccessible. For example, if a distinct ID used on the frontend is not available in your backend.

In this case, you can use `alias` to assign another distinct ID to the same user.

```php
PostHog::alias([
  'distinctId' => 'distinct_id',
  'alias' => 'alias_id'
]);
```

We strongly recommend reading our docs on [alias](https://posthog.com/docs/product-analytics/identify.md#alias-assigning-multiple-distinct-ids-to-the-same-user) to best understand how to correctly use this method.

## Feature flags

PostHog's [feature flags](https://posthog.com/docs/feature-flags.md) enable you to safely deploy and roll back new features as well as target specific users and groups with them.

There are two steps to implement feature flags in PHP:

### Step 1: Evaluate flags once

Call `PostHog::evaluateFlags()` once for the user, then read values from the returned snapshot.

#### Boolean feature flags

```php
$flags = PostHog::evaluateFlags('distinct_id_of_your_user');

if ($flags->isEnabled('flag-key')) {
    // Do something differently for this user
    // Optional: fetch the payload
    $matchedFlagPayload = $flags->getFlagPayload('flag-key');
}
```

#### Multivariate feature flags

```php
$flags = PostHog::evaluateFlags('distinct_id_of_your_user');

$enabledVariant = $flags->getFlag('flag-key');

if ($enabledVariant === 'variant-key') { // replace 'variant-key' with the key of your variant
    // Do something differently for this user
    // Optional: fetch the payload
    $matchedFlagPayload = $flags->getFlagPayload('flag-key');
}
```

`$flags->getFlag()` returns the variant string for multivariate flags, `true` for enabled boolean flags, `false` for disabled flags, and `null` when the flag wasn't returned by the evaluation.

You can also call `$flags->getKeys()` to list the evaluated flag keys, or `$flags->getEventProperties()` to get the `$feature/<flag-key>` and `$active_feature_flags` properties that would be attached to a captured event.

> **Note:** `PostHog::isFeatureEnabled()`, `PostHog::getFeatureFlag()`, `PostHog::getFeatureFlagPayload()`, and `capture(['send_feature_flags' => true])` still work during the migration period, but they're deprecated. Prefer `evaluateFlags()` for new code.

### Step 2: Include feature flag information when capturing events

If you want use your feature flag to breakdown or filter events in your [insights](https://posthog.com/docs/product-analytics/insights.md), you'll need to include feature flag information in those events. This ensures that the feature flag value is attributed correctly to the event.

> **Note:** This step is only required for events captured using our server-side SDKs or [API](https://posthog.com/docs/api.md).

There are two methods you can use to include feature flag information in your events:

#### Method 1: Pass the evaluated flags snapshot to `capture()`

Pass the same `flags` object that you used for branching. This attaches the exact flag values from that evaluation and doesn't make another `/flags` request.

```php
$flags = PostHog::evaluateFlags('distinct_id_of_your_user');

if ($flags->isEnabled('flag-key')) {
    // Do something differently for this user
}

PostHog::capture([
    'distinctId' => 'distinct_id_of_your_user',
    'event' => 'event_name',
    'flags' => $flags,
]);
```

By default, this attaches every flag in the snapshot using `$feature/<flag-key>` properties and `$active_feature_flags`.

To reduce event property bloat, pass a filtered snapshot:

```php
// Attach only flags accessed with isEnabled() or getFlag() before this call
PostHog::capture([
    'distinctId' => 'distinct_id_of_your_user',
    'event' => 'event_name',
    'flags' => $flags->onlyAccessed(),
]);

// Attach only specific flags
PostHog::capture([
    'distinctId' => 'distinct_id_of_your_user',
    'event' => 'event_name',
    'flags' => $flags->only(['checkout-flow', 'new-dashboard']),
]);
```

`onlyAccessed()` is order-dependent. If you call it before accessing any flags with `isEnabled()` or `getFlag()`, no feature flag properties are attached.

#### Method 2: Include the `$feature/feature_flag_name` property manually

In the event properties, include `$feature/feature_flag_name: variant_key`:

```php
PostHog::capture([
    'distinctId' => 'distinct_id_of_your_user',
    'event' => 'event_name',
    'properties' => [
        // Replace feature-flag-key with your flag key and 'variant-key' with the key of your variant
        '$feature/feature-flag-key' => 'variant-key',
    ],
]);
```

### Evaluating only specific flags

By default, `evaluateFlags()` evaluates every flag for the user. If you only need a few flags, pass `flagKeys` to request only those flags:

```php
$flags = PostHog::evaluateFlags(
    distinctId: 'distinct_id_of_your_user',
    flagKeys: ['checkout-flow', 'new-dashboard'],
);
```

### Optional evaluation parameters

`evaluateFlags()` also accepts optional parameters for local evaluation and GeoIP behavior:

```php
$flags = PostHog::evaluateFlags(
    distinctId: 'distinct_id_of_your_user',
    groups: ['company' => 'company_id_in_your_db'],
    personProperties: ['plan' => 'pro'],
    groupProperties: ['company' => ['employees' => 11]],
    onlyEvaluateLocally: false, // Defaults to false. Set to true to avoid a remote fallback.
    disableGeoip: false, // Defaults to false. Set to true to disable GeoIP enrichment during remote evaluation.
    flagKeys: ['checkout-flow', 'new-dashboard'],
);
```

### Sending `$feature_flag_called` events

Capturing `$feature_flag_called` events enables PostHog to know when a flag was accessed by a user and provide [analytics and insights](https://posthog.com/docs/product-analytics/insights.md) on the flag. With `evaluateFlags()`, the SDK sends this event when you call `$flags->isEnabled()` or `$flags->getFlag()` for a flag.

The SDK deduplicates these events per `(flag key, distinct_id)` in a local cache. If you reinitialize the PostHog client, the cache resets and `$feature_flag_called` events may be sent again. PostHog handles duplicates, so duplicate `$feature_flag_called` events don't affect your analytics.

`$flags->getFlagPayload()` doesn't send `$feature_flag_called` events and doesn't count as an access for `onlyAccessed()`.

### Advanced: Overriding server properties

Sometimes, you may want to evaluate feature flags using [person properties](https://posthog.com/docs/product-analytics/person-properties.md), [groups](https://posthog.com/docs/product-analytics/group-analytics.md), or group properties that haven't been ingested yet, or were set incorrectly earlier.

You can provide properties to evaluate the flag with by using the `person properties`, `groups`, and `group properties` arguments. PostHog will then use these values to evaluate the flag, instead of any properties currently stored on your PostHog server.

For example:

```php
$flags = PostHog::evaluateFlags(
    distinctId: 'distinct_id_of_the_user',
    groups: [
        'your_group_type' => 'your_group_id',
        'another_group_type' => 'your_group_id',
    ],
    personProperties: ['property_name' => 'value'],
    groupProperties: [
        'your_group_type' => ['group_property_name' => 'value'],
        'another_group_type' => ['group_property_name' => 'value'],
    ],
);

if ($flags->isEnabled('flag-key')) {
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

### Request timeout

You can configure the `feature_flag_request_timeout_ms` parameter when initializing your PostHog client to set a flag request timeout. This helps prevent your code from being blocked if PostHog's servers are too slow to respond. By default, this is set to 3 seconds.

```php
PostHog::init("<ph_project_token>",
    [
        'host' => 'https://us.i.posthog.com',
        'feature_flag_request_timeout_ms' => 3000, // Time in milliseconds. Defaults to 3000 (3 seconds).
    ]
);
```

### Local Evaluation

Evaluating feature flags requires making a request to PostHog for each flag. However, you can improve performance by evaluating flags locally. Instead of making a request for each flag, PostHog will periodically request and store feature flag definitions locally, enabling you to evaluate flags without making additional requests.

It is best practice to use local evaluation flags when possible, since this enables you to resolve flags faster and with fewer API calls.

To load feature flag definitions for local evaluation, initialize the SDK with your secret API key as `personalAPIKey`:

```php
PostHog::init(
    '<ph_project_token>',
    ['host' => 'https://us.i.posthog.com'],
    personalAPIKey: 'your secret API key'
);
```

For details on how to implement local evaluation, see our [local evaluation guide](https://posthog.com/docs/feature-flags/local-evaluation.md). For distributed or stateless PHP applications, use `flag_definition_cache_provider` to share flag definitions across workers or requests. See [local evaluation in distributed environments](https://posthog.com/docs/feature-flags/local-evaluation/distributed-environments?tab=PHP.md).

### Experiments (A/B tests)

Since [experiments](https://posthog.com/docs/experiments/start-here.md) use feature flags, the code for running an experiment is very similar to the feature flags code:

```php
$flags = PostHog::evaluateFlags('user_distinct_id');
$variant = $flags->getFlag('experiment-feature-flag-key');

if ($variant === 'variant-name') {
    // Do something differently for this user
}
```

It's also possible to [run experiments without using feature flags](https://posthog.com/docs/experiments/running-experiments-without-feature-flags.md).

### Group analytics

Group analytics allows you to associate an event with a group (e.g. teams, organizations, etc.). This feature requires version `2.1.0` or above of the PHP SDK. Read the [group analytics guide](https://posthog.com/docs/product-analytics/group-analytics.md) for more information.

> **Note:** This is a paid feature and is not available on the open-source or free cloud plan. Learn more on the [pricing page](https://posthog.com/pricing.md).

To create a group or update its properties, use `groupIdentify`:

```php
PostHog::groupIdentify([
    'groupType' => 'company',
    'groupKey' => 'company_id_in_your_db',
    'properties' => [
        'name' => 'Awesome Inc.',
        'employees' => 11,
    ],
    // Optional distinct ID to associate this event with an existing person.
    // Requires posthog-php 4.4.0 or later.
    'distinctId' => 'user_distinct_id'
]);
```

`name` is a special property which is used in the PostHog UI for the name of the group. If you don't specify a `name` property, the group ID is used instead.

If the optional `distinctId` parameter is not provided in the group identify call, it defaults to `${groupType}_${groupKey}` (e.g., `$company_company_id_in_your_db` in the example above). This default behavior results in each group appearing as a separate person in PostHog. To avoid this, use a consistent `distinctId`, such as `group_identifier`, or a real user distinct ID.

Once a group is created, you can use the `capture` method and pass in the `groups` parameter to capture an event with group analytics.

```php
PostHog::capture([
    'distinctId' => 'user_distinct_id',
    'event' => 'some_event',
    'groups' => ['company' => 'company_id_in_your_db']
]);
```

## Request context

Use request context to apply a distinct ID, session ID, and common properties to all captures inside a callback. This is useful when connecting frontend activity to backend events, session replay, and error tracking.

```php
PostHog::withContext([
    'distinctId' => 'user_distinct_id',
    'sessionId' => 'session_id_from_frontend',
    'properties' => [
        '$current_url' => 'https://example.com/account',
    ],
], function () {
    PostHog::capture([
        'event' => 'backend_event',
    ]);
});
```

You can extract PostHog context from frontend tracing headers with `contextFromHeaders()`. If you're using [PostHog JS](https://posthog.com/docs/libraries/js.md) on the frontend, configure [`tracing_headers`](https://posthog.com/docs/libraries/js/config.md#tracing-headers) for your PHP backend hostname so browser requests include the session and distinct ID headers.

Then read the incoming headers on the server:

```php
$context = PostHog::contextFromHeaders($_SERVER);

PostHog::withContext($context, function () {
    PostHog::capture([
        'event' => 'backend_event',
    ]);
});
```

Call `PostHog::getContext()` to read the currently active context. Pass `['fresh' => true]` as the third argument to `withContext()` if you don't want to inherit any existing context.

Tracing headers are client-controlled analytics context, not authentication or authorization. Pass an authenticated `distinctId` explicitly for security-sensitive server-side decisions.

## Error tracking

The PHP SDK supports both manual exception capture and opt-in automatic error tracking.

To automatically capture uncaught exceptions, PHP errors, and fatal shutdown errors, enable `error_tracking` when initializing the client:

```php
PostHog::init(
    '<ph_project_token>',
    [
        'host' => 'https://us.i.posthog.com',
        'error_tracking' => [
            'enabled' => true,
        ],
    ],
);
```

You can also call `PostHog::captureException()` directly for manual capture. When source files are readable at runtime, PostHog includes surrounding source lines for in-app stack frames automatically.

For the full setup guide, including `context_provider`, excluded exceptions, and verification steps, see the [PHP error tracking installation docs](https://posthog.com/docs/error-tracking/installation/php.md).

## Config options

When calling `PostHog::init`, there are various configuration options you can set apart from the host. Pass them into your client initialisation like so:

```php
PostHog::init(
    '<ph_project_token>',
    [
        'host' => 'https://us.i.posthog.com',
        'debug' => true,
        'ssl' => false,
        // all options go here
    ],
);
```

All possible options below:

| Attribute | Description |
| --- | --- |
| `host` **Type:** String **Default:** `us.i.posthog.com` | URL of your PostHog instance. |
| `ssl` **Type:** Boolean **Default:** `true` | Whether to use SSL for API requests or not. If `host` includes `http://` or `https://`, the SDK infers this option unless you set it explicitly. |
| `timeout` **Type:** Integer **Default:** `10000` | Request timeout in milliseconds. |
| `verify_batch_events_request` **Type:** Boolean **Default:** `true` | Whether to verify successful delivery of batch events (true, synchronous) or fire and forget (false, asynchronous) with the `lib_curl` consumer. |
| `feature_flag_request_timeout_ms` **Type:** Integer **Default:** `3000` | Request timeout for feature flags in milliseconds. |
| `flag_definition_cache_provider` **Type:** `PostHog\FlagDefinitionCacheProvider` **Default:** `null` | Provider for distributed local-evaluation flag definition caching. See [local evaluation in distributed environments](https://posthog.com/docs/feature-flags/local-evaluation/distributed-environments?tab=PHP.md). |
| `maximum_backoff_duration` **Type:** Integer **Default:** `10000` | Request retry backoff. Retries stop after this duration is hit. |
| `consumer` **Type:** String **Default:** `lib_curl` | One of `socket`, `file`, `lib_curl`, `fork_curl`, and `noop`. Determines what transport option to use for analytics capture. |
| `debug` **Type:** Boolean **Default:** `false` | Output debug logs or not. |
| `disabled` **Type:** Boolean **Default:** `false` | Set to `true` to build a client that sends nothing, for example in tests. See [disabling the client](#disabling-the-client) to change this while the process runs. |
| `max_queue_size` **Type:** Integer **Default:** `1000` | Maximum number of events to queue before rejecting new events. Applies to queued consumers. |
| `batch_size` **Type:** Integer **Default:** `100` | Number of queued events to send in each batch. Applies to queued consumers. |
| `compress_request` **Type:** Boolean/String **Default:** `false` | Whether to gzip batch request payloads. |
| `error_handler` **Type:** Callable **Default:** `null` | Callback invoked for SDK transport errors. |
| `filename` **Type:** String **Default:** `sys_get_temp_dir() . '/posthog.log'` | File path used when `consumer` is set to `file`. |
| `error_tracking` **Type:** Array **Default:** `[]` | Enables automatic error tracking. See the options below or the [PHP error tracking setup guide](https://posthog.com/docs/error-tracking/installation/php.md). |

### Error tracking options

| Attribute | Description |
| --- | --- |
| `enabled` **Type:** Boolean **Default:** `false` | Enables automatic error tracking handlers. Manual `captureException` works regardless. |
| `capture_errors` **Type:** Boolean **Default:** `true` | When enabled, captures PHP errors and fatal shutdown errors in addition to uncaught exceptions. |
| `excluded_exceptions` **Type:** Array of class strings **Default:** `[]` | Throwable classes to skip during automatic capture. |
| `max_frames` **Type:** Integer **Default:** `20` | Maximum number of stack frames included in `$exception_list`. |
| `context_provider` **Type:** Callable or `null` **Default:** `null` | Callback that returns `distinctId` and extra event properties for automatic captures. |

## Transactional emails

From version 4.22.0, `PostHog::emails()` sends transactional emails and reads their status. See [send transactional emails with PHP](https://posthog.com/docs/workflows/installation/php.md) for setup and examples.

### Client options

Pass `secretKey` to `PostHog::init()` or the `Client` constructor as a named argument. Pass the other options in the options array. A bad email option throws `InvalidArgumentException` when you create the client.

| Attribute | Description |
| --- | --- |
| `secretKey` **Type:** String **Default:** `null` | A project secret API key (`phs_...`). Sending needs the **Transactional email** scope set to Write. Reading a status needs Read or Write. Without it, a call throws `EmailError` with the code `missing_secret_key`. |
| `app_host` **Type:** String **Default:** Your Cloud region's app host | Your PostHog app URL. The client maps a PostHog Cloud `host`, such as `us.i.posthog.com`, to `https://us.posthog.com` or `https://eu.posthog.com`. Set `app_host` when `host` is a reverse proxy or a self-hosted PostHog. Without it, a call throws `EmailError` with the code `missing_app_host`. A value without a scheme gets `https://`. |
| `email_request_timeout_ms` **Type:** Integer **Default:** `15000` | The timeout for each email request, in milliseconds. It must be more than 0. |
| `email_request_max_retries` **Type:** Integer **Default:** `2` | How many times the client retries an email request. It must be 0 or more. Pass `max_retries` to one `send()` to change it for that send. |
| `migrated_from` **Type:** String **Default:** `null` | The email provider you moved from, such as `resend`. The client sends it in the `X-PostHog-Migrated-From` header. It must be visible ASCII characters. |

### `PostHog::emails`

```php
public static function emails(): Emails
```

Returns the email API of the default client. Added in 4.22.0.

Before `PostHog::init()`, it returns the API of a client without a project token, and each call throws `EmailError` with the code `client_disabled`.

**Returns:**

| Type | Description |
| --- | --- |
| `Emails` | The email API of the default client. |

**Examples:**

```php
PostHog::init('<ph_project_token>', ['host' => 'https://us.i.posthog.com'], secretKey: '<ph_secret_key>');
$result = PostHog::emails()->send(['to' => 'user@example.com', 'template_id' => '0190f6d2-7c1e-7b3a-9f5e-1c2d3e4f5a6b']);
```

### `Client::emails`

```php
public function emails(): Emails
```

Returns the email API of this client. Added in 4.22.0.

The client captures no event for a send. PostHog captures the send and its engagement events.

**Returns:**

| Type | Description |
| --- | --- |
| `Emails` | The email API of this client. |

**Examples:**

```php
$client = new PostHog\Client('<ph_project_token>', ['host' => 'https://us.i.posthog.com'], secretKey: '<ph_secret_key>');
$result = $client->emails()->send(['to' => 'user@example.com', 'template_id' => '0190f6d2-7c1e-7b3a-9f5e-1c2d3e4f5a6b']);
```

### `Emails`

```php
final class PostHog\Emails
```

Sends transactional email, from a template made in PostHog or from content that your code rendered, and reads the status of each email it sent. Get it from `PostHog::emails()` or `Client::emails()`. Added in 4.22.0.

The client retries a `network_error`, a `409` with `idempotency_key_in_flight`, a `429` other than `quota_limited` and `upload_quota_exceeded`, and a `503`, with the same idempotency key. It waits about 1 second, then 2 seconds, or as long as the server's `Retry-After` asks. When `Retry-After` asks for more than 30 seconds, it throws at once. It also retries an attachment upload that gets a `429`, `500`, `502`, `503`, or `504`. Each request times out after `email_request_timeout_ms`, and an attachment upload gets 1 more millisecond for each 100 bytes of the file. From version 4.26.1, the client sends to `/api/messaging/`, and a self-hosted PostHog from before 2026-11-18 answers with a `404`.

**Functions:**

| Name | Description |
| --- | --- |
| `send` | Queue one email, from a template made in PostHog or from content that your code rendered. |
| `get` | Read the status of an email that `send` queued. |

#### `PostHog\Emails::send`

```php
public function send(array $email): SendEmailResult
```

Queues one email. It blocks until PostHog answers or the retries stop.

Pass exactly one form. The template form sends a template made transactional in PostHog with `template_id`, and the template sets its own sender, subject, content, tracking, and sensitive setting. The code form names the email with `template_key` and passes `subject` and `html`, `text`, or both. PostHog sends that content as it is and does not store it. A key that the form does not take throws `invalid_form`. A `null` value counts as left out. The client sends `sensitive`, `tracking`, and `capture_engagement` only when you set them, and a PostHog version that does not take a key refuses the send with an error that names the key.

**Parameters:**

| Name | Description |
| --- | --- |
| `to` | `string`. One recipient email address. Both forms. Added in 4.22.0. Required. |
| `distinct_id` | `string`. The recipient's distinct ID in your product. Without it, the email's events go to a person whose distinct ID is the email address. The client does not take it from the request context. Both forms. Added in 4.22.0. Default: `null`. |
| `idempotency_key` | `string`. 1 to 255 visible ASCII characters, without spaces. Every retry of the call sends the same key. A send with a key that PostHog already accepted queues nothing and returns the first send's result. Use a key from what the email is for, such as `welcome:user_123`, to cover retries outside the call too. Both forms. Added in 4.22.0. Default: a new UUID v4 for each call. |
| `max_retries` | `int`. How many times the client retries this send. Set it to `0` when a job runner retries the send. Both forms. Added in 4.22.0. Default: `email_request_max_retries`. |
| `template_id` | `string`. The UUID of a template made transactional in PostHog. Template form. Added in 4.22.0. Required in the template form. |
| `template_data` | `array<string, mixed>`. A value for each `{{ variables.* }}` placeholder in the template. A list throws `invalid_template_data`. Template form. Added in 4.22.0. Default: `[]`. |
| `template_key` | `string`. Names the email, so PostHog groups its metrics and logs. Letters, digits, `-`, and `_`, at most 400 characters. Code form. Added in 4.22.0. Required in the code form. |
| `subject` | `string`. The subject line. It cannot be empty. Code form. Added in 4.22.0. Required in the code form. |
| `html` | `string`. The HTML body. To send a React email, render it to HTML first. Code form. Added in 4.22.0. Required when `text` is empty. |
| `text` | `string`. The plain text body. Without it, PostHog makes it from `html`. Code form. Added in 4.22.0. Required when `html` is empty. |
| `from` | `string`. A verified sender, such as `Acme <hello@example.com>`. Without it, PostHog uses the project's default sender. Code form. Added in 4.22.0. Default: `null`. |
| `reply_to` | `string` or `list<string>`. One reply-to address or a list. An empty list counts as left out. Code form. Added in 4.22.0. Default: `null`. |
| `cc` | `string` or `list<string>`. One copy address or a list of at most 10. An empty list counts as left out. Code form. Added in 4.25.0. Default: `null`. |
| `bcc` | `string` or `list<string>`. One blind copy address or a list of at most 10. An empty list counts as left out. Code form. Added in 4.25.0. Default: `null`. |
| `attachments` | `list<array>`. At most 10 files. The email can be at most 40 MB after Base64 encoding, about 29 MB of files. The 40 MB includes the subject and the bodies, and counts `html` two times when you leave out `text`. The client checks both limits first, hashes each file with SHA-256, and uploads only the files that PostHog does not have yet. It uploads only to an `https` storage URL, unless `app_host` is `http://` for local development, and it does not follow a redirect. An empty list counts as left out. Code form. Added in 4.25.0. Default: `null`. |
| `attachments[]['filename']` | `string`. The file name, as UTF-8. Added in 4.25.0. Required. |
| `attachments[]['content']` | `string`. The file's bytes, such as `file_get_contents()` returns. Do not pass Base64. If you have Base64, pass `base64_decode($content)`. PostHog cannot get a file from a path or a URL, and a `path` key throws `invalid_attachment`. Added in 4.25.0. Required. |
| `attachments[]['content_type']` | `string`. The file's MIME type, as UTF-8. Added in 4.25.0. Default: `null`. |
| `attachments[]['content_id']` | `string`. Shows the file inline. Use a `content_id` of `logo` in the HTML as `<img src="cid:logo">`. Added in 4.25.0. Default: `null`. |
| `sensitive` | `bool`. Set it to `true` for an email with login links, reset tokens, or codes. A sensitive email keeps its links unchanged unless `tracking` turns clicks on. PostHog keeps its subject off engagement events and its content out of logs. Code form. Added in 4.24.0. Default: the setting of the PostHog template whose key matches `template_key`, or `true` when no template matches. |
| `tracking` | `bool` or `array`. What PostHog tracks for the email. Left out, PostHog tracks opens and engagement events, and tracks clicks unless the email is sensitive. `true` turns on opens, clicks, and engagement events, also for a sensitive email. `false` turns them all off: the email has no open pixel and no rewritten links. An array sets each kind. Click tracking needs open tracking. If a project admin turned engagement capture off, PostHog captures no engagement events. Code form. Added in 4.24.0. Default: `null`. |
| `tracking['opens']` | `bool`. Tracks opens. Added in 4.24.0. Default: `true`. |
| `tracking['clicks']` | `bool`. Tracks clicks. Turn it on for a sensitive email only when its links are safe to rewrite. Added in 4.24.0. Default: `true`, or `false` for a sensitive email. |
| `tracking['engagement']` | `bool`. Captures engagement events. Added in 4.24.0. Default: `true`. |
| `capture_engagement` | `bool`. **Deprecated** from 4.24.0. Use `tracking` with `engagement`. A send cannot set both. Code form. Added in 4.22.0. Default: `null`. |

**Returns:**

| Type | Description |
| --- | --- |
| `SendEmailResult` | The queued email. It means that PostHog queued the email, not that PostHog delivered it. |

**Raises:**

| Type | Description |
| --- | --- |
| `EmailError` | PostHog did not queue the email, or the client could not tell if it did. A failed argument check has an `invalid_*` code and sends nothing. With attachments, the code is `too_many_attachments`, `message_too_large`, or `invalid_attachment` before any request, `attachment_upload_failed` when the storage refused an upload, and `network_error` with a `field` that names the attachment when the storage did not answer. |

**Examples:**

```php
$client->emails()->send([
    'to' => 'user@example.com',
    'template_id' => '0190f6d2-7c1e-7b3a-9f5e-1c2d3e4f5a6b',
    'template_data' => ['name' => 'Ada'],
    'distinct_id' => 'user_123',
    'idempotency_key' => 'welcome:user_123',
]);

$client->emails()->send([
    'to' => 'user@example.com',
    'template_key' => 'receipt',
    'subject' => 'Your receipt',
    'html' => $renderedHtml,
    'bcc' => 'finance@example.com',
    'attachments' => [
        ['filename' => 'receipt.pdf', 'content' => file_get_contents($receiptPath)],
    ],
    'tracking' => ['clicks' => false],
]);
```

#### `PostHog\Emails::get`

```php
public function get(string $messageId): EmailStatus
```

Reads the status of an email that `send()` queued, for 30 days after the send. It uses `email_request_max_retries`.

**Parameters:**

| Name | Description |
| --- | --- |
| `$messageId` | `string`. The UUID that `SendEmailResult::getId()` returned. Added in 4.22.0. Required. |

**Returns:**

| Type | Description |
| --- | --- |
| `EmailStatus` | The email's latest status. |

**Raises:**

| Type | Description |
| --- | --- |
| `EmailError` | PostHog did not answer with a status. The code is `not_found` for an unknown ID, an email older than 30 days, or for a few seconds after the send. The code is `invalid_message_id` when `$messageId` is not a UUID. |

**Examples:**

```php
$status = $client->emails()->get($result->getId());
if ($status->getStatus() === 'bounced') {
    echo $status->getReason();
}
```

### `SendEmailResult`

```php
class PostHog\SendEmailResult
```

The queued email. Added in 4.22.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `getId()` | `string` | The message ID. Pass it to `Emails::get()`. |
| `isReplayed()` | `bool` | `true` when PostHog already accepted this idempotency key and returned the first send's result. |
| `getWarnings()` | `list<EmailWarning>` | Warnings that PostHog returned. The client also logs each warning with `error_log()`. |

### `EmailWarning`

```php
class PostHog\EmailWarning
```

A warning that PostHog returned with a queued email. Added in 4.22.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `getCode()` | `string` | The warning's code. |
| `getMessage()` | `string` | What the warning is about. |
| `getFix()` | `?string` | What to change, when PostHog said. |

### `EmailStatus`

```php
class PostHog\EmailStatus
```

What happened to an email that `Emails::send()` queued. Added in 4.22.0.

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `getId()` | `string` | The message ID that `send()` returned. |
| `getStatus()` | `string` | One of `queued`, `sent`, `failed`, `delivered`, `bounced`, or `complained`. PostHog can add new values. |
| `getCreatedAt()` | `DateTimeImmutable` | When PostHog queued the email. |
| `getStatusAt()` | `DateTimeImmutable` | When the email got its current status. |
| `getReason()` | `?string` | For a `failed` email, why PostHog did not send it, such as `provider_error` or `recipient_suppressed`. For a `bounced` email, the bounce type: `hard`, `soft`, or `unknown`. Otherwise `null`. |

### `EmailError`

```php
class PostHog\EmailError extends RuntimeException
```

PostHog did not queue the email, or the client could not tell if it did. Added in 4.22.0.

Use `getErrorCode()` to decide what to do. The message never contains the secret key or the request body. For the codes that PostHog returns, see [what to retry](https://posthog.com/docs/workflows/transactional/retries-and-errors.md#what-to-retry).

**Attributes:**

| Name | Type | Description |
| --- | --- | --- |
| `getErrorCode()` | `string` | PostHog's error code, such as `recipient_suppressed`, or an SDK code from the table below. |
| `getErrorName()` | `string` | A coarse category: `validation_error`, `missing_api_key`, `invalid_permission`, `not_found`, `concurrent_idempotent_requests`, `invalid_idempotent_request`, `rate_limit_exceeded`, `monthly_quota_exceeded`, `service_unavailable`, or `application_error`. |
| `getStatusCode()` | `?int` | The HTTP status, or `null` when PostHog did not answer. |
| `getMessage()` | `string` | What went wrong. |
| `getWhy()` | `?string` | Why PostHog refused the request, when it said. |
| `getFix()` | `?string` | How to fix the request, when PostHog or the SDK said. |
| `getDocsUrl()` | `?string` | A page that explains the error, when PostHog sent one. |
| `getField()` | `?string` | The request field that the error is about, such as `subject` or `attachments__0__content`. |
| `getRetryAfterMs()` | `?int` | How long PostHog asked the client to wait, in milliseconds. |

The SDK throws these codes itself. The `invalid_*`, `too_many_attachments`, and `message_too_large` codes have the name `validation_error`, and the client sends no request.

| Code | Description |
| --- | --- |
| `invalid_recipient` | `to` is not a nonempty string. Added in 4.22.0. |
| `invalid_distinct_id` | `distinct_id` is not a nonempty string. Added in 4.22.0. |
| `invalid_template_id` | `template_id` is not a UUID. Added in 4.22.0. |
| `invalid_template_data` | `template_data` is not an associative array. Added in 4.22.0. |
| `invalid_template_key` | `template_key` has other characters or is longer than 400. Added in 4.22.0. |
| `invalid_idempotency_key` | `idempotency_key` is not 1 to 255 visible ASCII characters. Added in 4.22.0. |
| `invalid_max_retries` | `max_retries` is not an integer of 0 or more. Added in 4.22.0. |
| `invalid_form` | The send has both forms or neither, a key that its form does not take, or a key with the wrong type. Also when the email cannot be encoded as JSON. Added in 4.22.0. |
| `invalid_message_id` | The ID passed to `get()` is not a UUID. Added in 4.22.0. |
| `invalid_attachment` | An attachment item is not valid. The message never repeats the file's content. Added in 4.25.0. |
| `too_many_attachments` | The send has more than 10 attachments. Added in 4.25.0. |
| `message_too_large` | The email is larger than 40 MB after Base64 encoding. Added in 4.25.0. |
| `attachment_upload_failed` | The file storage refused or redirected an upload. Added in 4.25.0. |
| `missing_secret_key` | The client has no `secretKey`. Added in 4.22.0. |
| `missing_app_host` | `host` is not PostHog Cloud and `app_host` is not set. Added in 4.22.0. |
| `client_disabled` | The client is disabled. It has no project token, it was built with the `disabled` option, or `setDisabled(true)` turned it off. Added in 4.22.0. |
| `client_closed` | The client shut down. Added in 4.22.0. |
| `missing_curl` | The PHP `curl` extension is not loaded. Added in 4.22.0. |
| `network_error` | No answer arrived. PostHog can still have queued the email, so retry with the same idempotency key. Added in 4.22.0. |
| `response_too_large` | PostHog answered with more than 1 MB. Added in 4.22.0. |
| `api_error` | PostHog answered without an error code, or answered a success without a message ID or a status. Added in 4.22.0. |

**Examples:**

```php
try {
    $client->emails()->send($email);
} catch (PostHog\EmailError $error) {
    error_log($error->getErrorCode() . ': ' . $error->getMessage());
}
```

## Disabling the client

To turn the client off while the process runs, call `PostHog::setDisabled(true)`. Call `PostHog::setDisabled(false)` to turn it back on. `PostHog::isDisabled()` reports the current state. The same methods are available on a `Client`.

```php
PostHog::setDisabled(true);
PostHog::capture(['distinctId' => 'distinct_id', 'event' => 'event_name']); // Sends nothing
PostHog::setDisabled(false);
```

While the client is disabled:

-   `capture()`, `captureException()`, `identify()`, `groupIdentify()`, `alias()`, and `raw()` drop the call and return `false`.
-   Flag evaluation returns defaults without a request.
-   The client does not fetch flag definitions or remote config, and does not send email.

Events that the client accepted before you disabled it stay queued, and `flush()` and `shutdown()` still deliver them. A client built with the `disabled` option loads its flag definitions the first time you enable it. A client with no project token stays disabled, whatever you pass to `setDisabled()`.

## Flushing and shutting down

Call `PostHog::flush()` to send queued events without closing resources. When a script or long-running worker stops, call `PostHog::shutdown()` instead; it flushes queued events and releases resources held by providers such as `flag_definition_cache_provider`.

```php
PostHog::shutdown();
```

## Debug mode

```php
PostHog::init(
    '<ph_project_token>',
    [
        'host' => 'https://us.i.posthog.com',
        'debug' => true,
    ],
);
```

## Thank you

This library is largely based on the `analytics-php` package.
