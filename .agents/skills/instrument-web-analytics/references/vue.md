> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# Vue web analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/vue

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install with the wizard](#install-with-the-wizard)
- [Install the package](#install-the-package)
- [Create a composable](#create-a-composable)
- [Import in your router](#import-in-your-router)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install with the wizard

Run this command in your project directory to add PostHog to your Vue project. The wizard detects your framework, installs the SDK, and sets up your first events.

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

**Vue version**

This guide is for Vue 3 and above. For Vue 2.x, see our [Vue docs](https://posthog.com/docs/libraries/vue-js.md).

## Create a composable

Required

Create a new file `src/composables/usePostHog.js`:

src/composables/usePostHog.js

```javascript
import posthog from 'posthog-js'

export function usePostHog() {
  posthog.init('<ph_project_token>', {
    api_host: 'https://us.i.posthog.com',
    defaults: '2026-08-30'
  })

  return { posthog }
}
```

## Import in your router

Required

In `router/index.js`, import the `usePostHog` composable and call it:

router/index.js

```javascript
import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { usePostHog } from '@/composables/usePostHog'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
    },
  ],
})

const { posthog } = usePostHog()

export default router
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
