> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# Astro web analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/astro

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install with the wizard](#install-with-the-wizard)
- [Create the PostHog component](#create-the-posthog-component)
- [Create a layout](#create-a-layout)
- [Use the layout in your pages](#use-the-layout-in-your-pages)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install with the wizard

Run this command in your project directory to add PostHog to your Astro project. The wizard detects your framework, installs the SDK, and sets up your first events.

`npx @posthog/wizard`

Or set it up manually by following the rest of this guide.

## Create the PostHog component

Required

In your `src/components` folder, create a `posthog.astro` file:

Terminal

```bash
cd ./src/components
# or 'cd ./src && mkdir components && cd ./components' if your components folder doesn't exist
touch posthog.astro
```

In this file, add your PostHog web snippet. Be sure to include the `is:inline` directive to prevent Astro from processing it:

src/components/posthog.astro

```html
---
// src/components/posthog.astro
---
<script is:inline>
    !function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group identify setPersonProperties setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags resetGroups onFeatureFlags addFeatureFlagsHandler onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
    posthog.init('<ph_project_token>', {
        api_host: 'https://us.i.posthog.com',
        defaults: '2026-08-30'
    })
</script>
```

## Create a layout

Required

Create a layout where we will use `posthog.astro`. Create a new file `PostHogLayout.astro` in your `src/layouts` folder:

Terminal

```bash
cd ./src/layouts
# or 'cd ./src && mkdir layouts && cd ./layouts' if your layouts folder doesn't exist
touch PostHogLayout.astro
```

Add the following code to `PostHogLayout.astro`:

src/layouts/PostHogLayout.astro

```html
---
import PostHog from '../components/posthog.astro'
---
<head>
    <PostHog />
</head>
```

## Use the layout in your pages

Required

Update your pages (like `index.astro`) to wrap your app with the new layout:

src/pages/index.astro

```html
---
import PostHogLayout from '../layouts/PostHogLayout.astro';
---
<PostHogLayout>
  <!-- your existing app components -->
</PostHogLayout>
```

## Send events

Click around and view a couple pages to generate some events. PostHog automatically captures pageviews, clicks, and other interactions for you.

If you'd like, you can also manually capture custom events:

JavaScript

```javascript
posthog.capture('my_custom_event', { property: 'value' })
```

## Next steps

Recommended

After installing PostHog and ensuring [autocapture](https://posthog.com/docs/product-analytics/autocapture.md) is enabled, head to your [web analytics dashboard](https://posthog.com/docs/web-analytics/dashboard.md) to see your data. And then check out our [start here](https://posthog.com/docs/web-analytics/start-here.md) guide.

> **PostHog tip:** Web analytics works with [anonymous events](https://posthog.com/docs/data/anonymous-vs-identified-events.md). This means if you are primarily using PostHog for web analytics, it can be significantly cheaper for you.
