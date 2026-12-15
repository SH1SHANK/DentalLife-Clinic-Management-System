> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# JavaScript web configuration

Canonical URL: https://posthog.com/docs/libraries/js/config

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host), and use `https://eu.posthog.com` instead of `https://us.posthog.com` (app host for links).

## On this page

- [Build an init config](#build-an-init-config)
- [Where settings apply](#where-settings-apply)
- [Route through a proxy](#route-through-a-proxy)
- [Pin HTML snippet versions](#pin-html-snippet-versions)
- [Attach tracing headers](#attach-tracing-headers)
- [Product and advanced options](#product-and-advanced-options)

Configure the JavaScript web SDK in three places: startup options in [init](https://posthog.com/docs/libraries/js/1.x.x.md#posthoginit), runtime updates with [set\_config](https://posthog.com/docs/libraries/js/1.x.x.md#posthogset_config), and remote toggles in project settings. See [PostHogConfig](https://posthog.com/docs/libraries/js/1.x.x.md#posthogconfig) for every option, default, and snapshot date.

## Build an init config

Select the options your app needs to generate a startup snippet:

Where is PostHog hosted?

Use a reverse proxy (recommended)

Enable after you set up a proxy or PostHog managed proxy, so ad blockers don't drop events

Use recommended defaults

Sets defaults to the latest snapshot, including SPA pageviews, rageclicks, and cross-subdomain cookies

Enable autocapture

Automatically capture clicks, form submissions, and other interactions

Enable session recording

Record user sessions for replay

Enable error tracking

Automatically capture unhandled browser exceptions

Project token

Show advanced options

Generated configurationReset

posthog-init.js

```javascript
posthog.init('<ph_project_token>', {
    api_host: 'https://us.i.posthog.com',
    defaults: '2026-08-30',
    capture_exceptions: true,
})
```

## Where settings apply

Pass initial options at page load, so attribution fields like UTM tags and referrer URLs aren't lost. Use [set\_config](https://posthog.com/docs/libraries/js/1.x.x.md#posthogset_config) for changes later in the session, such as consent state:

```typescript
posthog.init('<ph_project_token>', {
    api_host: 'https://us.i.posthog.com',
    defaults: '2026-08-30',
})

// Update options at runtime without reinitializing
posthog.set_config({ persistence: 'localStorage+cookie' })
```

PostHog fetches your remote project settings right after startup. Explicit values you pass to [init](https://posthog.com/docs/libraries/js/1.x.x.md#posthoginit) win for heatmaps, web vitals, and exception autocapture.

Session Replay and autocapture run only when both your code and project settings keep them turned on.

## Route through a proxy

Standard [reverse proxy](https://posthog.com/docs/advanced/proxy.md) setups override `api_host` and `ui_host` (plus [asset\_host](https://posthog.com/docs/libraries/js/1.x.x.md#property-asset_host) if your proxy handles only API routes). When your proxy uses custom path prefixes rather than PostHog's default paths, rewrite outbound request paths with [rewriteRequestPath](https://posthog.com/docs/libraries/js/1.x.x.md#property-rewriterequestpath):

```javascript
posthog.init('<ph_project_token>', {
    api_host: 'https://e.yourdomain.com',
    ui_host: 'https://us.posthog.com',
    rewriteRequestPath: (url) => {
        if (url.pathname.startsWith('/e/')) {
            url.pathname = '/ingest' + url.pathname
        }
        return url
    },
})
```

To send feature flag requests through a separate proxy, set [`flags_api_host`](https://posthog.com/docs/libraries/js/1.x.x.md#property-flags_api_host). See [how to prevent feature flags from being blocked](https://posthog.com/tutorials/flags-adblock-prevention.md).

## Pin HTML snippet versions

The default HTML snippet loads `/static/array.js`, which stays on the latest v1 release.

Edit that path only for an explicit major pin or exact release rollback. Remove exact pins once debugging ends, so updates resume:

```text
# Latest 1.x release (default)
/static/array.js

# Explicit major pin
/static/1/array.js

# Exact pin (minor pins like 1.380 return 404)
/static/1.380.0/array.js
```

If you serve pinned scripts through a CDN or proxy, set [strict\_script\_versioning](https://posthog.com/docs/libraries/js/1.x.x.md#property-strict_script_versioning), so extension scripts use immutable versioned paths too. See [keeping SDKs current](https://posthog.com/docs/health-checks/keeping-sdks-current.md) and [Security](https://posthog.com/docs/libraries/js/security.md#require-integrity-for-extension-scripts).

## Attach tracing headers

Pass backend hostnames in [tracing\_headers](https://posthog.com/docs/libraries/js/1.x.x.md#property-tracing_headers) (hostnames only, no protocol or path) to attach user and session headers to matching fetch and XHR requests:

```javascript
posthog.init('<ph_project_token>', {
    api_host: 'https://us.i.posthog.com',
    tracing_headers: ['api.example.com'],
})
```

## Product and advanced options

-   **Autocapture and rageclicks.** Configure element ignores, URL allowlists, and thresholds in the [autocapture docs](https://posthog.com/docs/product-analytics/autocapture.md), [AutocaptureConfig](https://posthog.com/docs/libraries/js/1.x.x.md#autocaptureconfig), and [RageclickConfig](https://posthog.com/docs/libraries/js/1.x.x.md#rageclickconfig).
-   **Logs, metrics, and traces.** Configure console log capture, OTLP attributes, and network timing in the [JavaScript web logs guide](https://posthog.com/docs/logs/installation/javascript.md), the [JavaScript web metrics guide](https://posthog.com/docs/metrics/installation/javascript.md), [distributed tracing docs](https://posthog.com/docs/distributed-tracing/start-here.md), and [LogsConfig](https://posthog.com/docs/libraries/js/1.x.x.md#logsconfig).
-   **Scoping or disabling flags.** Limit evaluated flags with [flag\_keys](https://posthog.com/docs/libraries/js/1.x.x.md#property-flag_keys) and [evaluation\_contexts](https://posthog.com/docs/libraries/js/1.x.x.md#property-evaluation_contexts), or skip `/flags` and remote config with [advanced\_disable\_flags](https://posthog.com/docs/libraries/js/1.x.x.md#property-advanced_disable_flags) (see [cutting flag costs](https://posthog.com/docs/feature-flags/cutting-costs.md)).
-   **Batching and rate limits.** Tune queue flushes and loop protection in [PostHogConfig](https://posthog.com/docs/libraries/js/1.x.x.md#posthogconfig) and [RequestQueueConfig](https://posthog.com/docs/libraries/js/1.x.x.md#requestqueueconfig).
