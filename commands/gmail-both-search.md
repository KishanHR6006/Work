---
description: Search both connected Gmail accounts for matching threads and report combined, labeled results.
---

Search both of the user's connected Gmail accounts for: $ARGUMENTS

Follow the `gmail-dual-inbox` skill's process:

1. Call `ListConnectors` with `keywords: ["gmail"]` to confirm two Gmail
   connectors are connected and enabled in this chat. If not, tell the user
   what's missing and stop.
2. Use `ToolSearch` to load each connector's `search_threads` tool (prefix
   follows the connector's display name).
3. Run `search_threads` against each account with the query above.
4. Present one combined list, each row tagged with which account it came
   from, sorted by date (most recent first). If the user asked for more than
   a search (e.g. full content, labels), continue with the relevant
   `gmail-dual-inbox` steps for that.
