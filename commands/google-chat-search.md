---
description: Search Google Chat for matching messages/spaces, once a Google Chat connector is available.
---

Search Google Chat for: $ARGUMENTS

Follow the `google-chat` skill's process:

1. Call `ListConnectors` with `keywords: ["google chat", "chat"]` and
   `SearchMcpRegistry` with the same keywords to check whether a Google
   Chat connector exists yet.
2. If none is installed/available, tell the user Google Chat isn't
   supported yet by Anthropic's connector directory and stop.
3. If one is available and connected, load its tools via `ToolSearch`,
   search using the query above, and report results tagged by
   space/account.
