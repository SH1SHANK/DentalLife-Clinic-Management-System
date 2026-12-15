> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# React Router Web Analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/react-router

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install with the wizard](#install-with-the-wizard)
- [Install the package](#install-the-package)
- [Configure Vite](#configure-vite)
- [Add the PostHogProvider](#add-the-posthogprovider)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install with the wizard

Run this command in your project directory to add PostHog to your React Router project. The wizard detects your framework, installs the SDK, and sets up your first events.

`npx @posthog/wizard`

Or set it up manually by following the rest of this guide.

## Install the package

Required

Install the PostHog JavaScript library and React SDK using your package manager:

### npm

```bash
npm install --save posthog-js@1 @posthog/react@1
```

### yarn

```bash
yarn add posthog-js@1 @posthog/react@1
```

### pnpm

```bash
pnpm add posthog-js@1 @posthog/react@1
```

### bun

```bash
bun add posthog-js@1 @posthog/react@1
```

## Configure Vite

Required

Add `posthog-js` and `@posthog/react` to `ssr.noExternal` in your `vite.config.ts` to avoid SSR errors:

vite.config.ts

```typescript
// ... imports

export default defineConfig({
  plugins: [tailwindcss(), reactRouter(), tsconfigPaths()],
  ssr: {
    noExternal: ['posthog-js', '@posthog/react'],
  },
});
```

## Add the PostHogProvider

Required

Initialize PostHog and wrap your app with the `PostHogProvider` in your `app/entry.client.tsx` file:

app/entry.client.tsx

```typescript
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import posthog from "posthog-js";
import { PostHogProvider } from "@posthog/react";

posthog.init("<ph_project_token>", {
  api_host: "https://us.i.posthog.com",
  defaults: "2026-08-30",
});

startTransition(() => {
  hydrateRoot(
    document,
    <PostHogProvider client={posthog}>
      <StrictMode>
        <HydratedRouter />
      </StrictMode>
    </PostHogProvider>,
  );
});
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
