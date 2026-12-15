> AI agents: this is one page from PostHog's docs. Full index of Markdown docs for LLMs: https://posthog.com/llms.txt
> If this page is wrong or out of date, report it with the `agent-feedback` tool in the PostHog MCP server: set `feedback_type` to `docs` and `page_url` to this page's URL.

# Docusaurus web analytics installation

Canonical URL: https://posthog.com/docs/web-analytics/installation/docusaurus

> **Cloud region:** This page uses US Cloud hosts. For an EU Cloud project, use `https://eu.i.posthog.com` instead of `https://us.i.posthog.com` (ingestion host).

## On this page

- [Install the plugin](#install-the-plugin)
- [Configure the plugin](#configure-the-plugin)
- [Send events](#send-events)
- [Next steps](#next-steps)

## Install the plugin

Required

Docusaurus is a popular static site generator for documentation. You can add PostHog using the official plugin:

Terminal

```bash
npm install --save posthog-docusaurus@2
```

## Configure the plugin

Required

Add the plugin to your `docusaurus.config.js`:

docusaurus.config.js

```javascript
module.exports = {
  plugins: [
    [
      'posthog-docusaurus',
      {
        apiKey: '<ph_project_token>',
        appUrl: 'https://us.i.posthog.com',
        enableInDevelopment: false,
      },
    ],
  ],
}
```

**More options**

See the [Docusaurus integration docs](https://posthog.com/docs/libraries/docusaurus.md) for more configuration options.

## Send events

Recommended

Start your Docusaurus site and visit a few pages. PostHog will automatically capture pageviews and other events.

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
