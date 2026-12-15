> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# Svelte web analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/svelte

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install with the wizard](#install-with-the-wizard)
- [Install the package](#install-the-package)
- [Initialize PostHog](#initialize-posthog)
- [Server-side setup](#server-side-setup)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install with the wizard

Run this command in your project directory to add PostHog to your SvelteKit project. The wizard detects your framework, installs the SDK, and sets up your first events.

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

## Initialize PostHog

Required

If you haven't created a root layout already, create a new file called `+layout.js` in your `src/routes` folder. Check the environment is the browser, and initialize PostHog if so:

src/routes/+layout.js

```javascript
import posthog from 'posthog-js'
import { browser } from '$app/environment';
import { onMount } from 'svelte';

export const load = async () => {
  if (browser) {
    posthog.init(
      '<ph_project_token>',
      {
        api_host: 'https://us.i.posthog.com',
        defaults: '2026-08-30'
      }
    )
  }

  return
};
```

**SvelteKit layout**

Learn more about [SvelteKit layouts](https://kit.svelte.dev/docs/routing#layout) in the official documentation.

## Server-side setup

Optional

Install `posthog-node` using your package manager:

### npm

```bash
npm install posthog-node@6 --save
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

Then, initialize the PostHog Node client where you'd like to use it on the server side. For example, in a load function:

routes/+page.server.js

```javascript
import { PostHog } from 'posthog-node';

export async function load() {
  const posthog = new PostHog('<ph_project_token>', { host: 'https://us.i.posthog.com' });

  posthog.capture({
    distinctId: 'distinct_id_of_the_user',
    event: 'event_name',
  })

  await posthog.shutdown()
}
```

**Note**

Make sure to always call `posthog.shutdown()` after capturing events from the server-side. PostHog queues events into larger batches, and this call forces all batched events to be flushed immediately.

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
