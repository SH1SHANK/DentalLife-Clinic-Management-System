> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# Nuxt web analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/nuxt

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install with the wizard](#install-with-the-wizard)
- [Install the package](#install-the-package)
- [Add environment variables](#add-environment-variables)
- [Create a plugin](#create-a-plugin)
- [Server-side setup](#server-side-setup)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install with the wizard

Run this command in your project directory to add PostHog to your Nuxt project. The wizard detects your framework, installs the SDK, and sets up your first events.

`npx @posthog/wizard`

Or set it up manually by following the rest of this guide.

## Install the package

Required

Install the PostHog JavaScript library using your package manager:

### npm

```bash
npm install posthog-js@1
```

### yarn

```bash
yarn add posthog-js@1
```

### pnpm

```bash
pnpm add posthog-js@1
```

### bun

```bash
bun add posthog-js@1
```

**Nuxt version**

This guide is for Nuxt v3.0 and above. For Nuxt v2.16 and below, see our [Nuxt docs](https://posthog.com/docs/libraries/nuxt-js.md#nuxt-v216-and-below).

## Add environment variables

Required

Add your PostHog project token and host to your `nuxt.config.js` file:

nuxt.config.js

```javascript
export default defineNuxtConfig({
  runtimeConfig: {
    public: {
      posthogPublicKey: '<ph_project_token>',
      posthogHost: 'https://us.i.posthog.com',
      posthogDefaults: '2026-08-30'
    }
  }
})
```

## Create a plugin

Required

Create a new plugin by creating a new file `posthog.client.js` in your plugins directory:

plugins/posthog.client.js

```javascript
import { defineNuxtPlugin } from '#app'
import posthog from 'posthog-js'

export default defineNuxtPlugin(nuxtApp => {
  const runtimeConfig = useRuntimeConfig();
  const posthogClient = posthog.init(runtimeConfig.public.posthogPublicKey, {
    api_host: runtimeConfig.public.posthogHost,
    defaults: runtimeConfig.public.posthogDefaults,
    loaded: (posthog) => {
      if (import.meta.env.MODE === 'development') posthog.debug();
    }
  })

  return {
    provide: {
      posthog: () => posthogClient
    }
  }
})
```

## Server-side setup

Optional

To capture events from server routes, install `posthog-node` and instantiate it directly. You can also use it to evaluate feature flags on the server:

### npm

```bash
npm install posthog-node@6
```

### yarn

```bash
yarn add posthog-node@6
```

### pnpm

```bash
pnpm add posthog-node@6
```

### bun

```bash
bun add posthog-node@6
```

server/api/example.js

```javascript
import { PostHog } from 'posthog-node'

export default defineEventHandler(async (event) => {
    const runtimeConfig = useRuntimeConfig()

    const posthog = new PostHog(
        runtimeConfig.public.posthogPublicKey,
        { host: runtimeConfig.public.posthogHost }
    )

    posthog.capture({
        distinctId: 'distinct_id_of_the_user',
        event: 'event_name'
    })

    await posthog.shutdown()
})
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
