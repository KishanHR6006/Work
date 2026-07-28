# gmail-dual-account

A Claude Code plugin for extracting and comparing data — threads, messages,
labels — across two separately-connected Gmail accounts in one request.

## Setup

1. Connect **both** Gmail accounts as separate connectors in claude.ai
   (Settings → Connectors → Add → Gmail), giving each a distinct name (e.g.
   "Gmail (Personal)" and "Gmail (Work)") so Claude can tell them apart.
2. Make sure both connectors are enabled for the chat/session you're using
   (`ListConnectors` should show `connected: true` and `enabledInChat: true`
   for each).
3. Enable this plugin in your Claude Code project/session.

## Usage

- Ask naturally: "search both my gmails for invoices from March" or
  "list the labels on both my inboxes".
- Or run the slash command: `/gmail-both-search invoices from March`.

Results are always tagged with which account they came from — nothing is
merged or deduped across accounts unless you ask for that explicitly.

## Contents

- `.claude-plugin/plugin.json` — plugin manifest.
- `skills/gmail-dual-inbox/SKILL.md` — the skill Claude uses to run
  cross-account search, content retrieval, and label inventory.
- `commands/gmail-both-search.md` — `/gmail-both-search <query>` slash
  command for quick searches.
