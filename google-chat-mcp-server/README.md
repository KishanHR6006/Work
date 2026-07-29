# google-chat-mcp-server

A personal, single-user MCP server that exposes Google Chat (list spaces,
list/search/get messages, send a message) as tools, so Claude can use it as
a custom connector. There is no official Anthropic Google Chat connector, so
this fills that gap for one account.

Verified locally: the server boots, completes a real MCP `initialize` +
`tools/list` handshake, and returns clean tool-call errors on bad
credentials (see "What's been tested" below). It has **not** been tested
against a real Google Chat account or against claude.ai's actual custom
connector UI — you'll be the first real end-to-end run.

## Why single-user, not full OAuth login

A "proper" multi-user MCP connector implements its own OAuth Authorization
Server that proxies to Google per-user. That's a much bigger, harder to get
right without being able to test against claude.ai's live OAuth flow. Since
only your one Google account will ever use this, it's simpler and more
reliable to:

- Get one Google refresh token for your account, once, via a local script.
- Gate the whole server behind a secret path segment in the URL
  (`https://your-host/<MCP_SHARED_SECRET>`), which you keep private the same
  way you'd keep an API key private.

## Setup

### 1. Google Cloud project

1. Create a project at https://console.cloud.google.com/.
2. Enable the **Google Chat API** for it (APIs & Services → Enable APIs →
   search "Google Chat API").
3. Configure the OAuth consent screen (External is fine for personal use;
   while it's in "Testing" mode, add your own Google account as a test
   user).
4. Create OAuth client credentials of type **Desktop app**. Note the client
   ID and client secret.

### 2. Get a refresh token (run locally, once)

```bash
cd google-chat-mcp-server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
export GOOGLE_CLIENT_ID=<your client id>
export GOOGLE_CLIENT_SECRET=<your client secret>
python bootstrap_oauth.py
```

This opens a browser, has you log in and consent, and prints a refresh
token. Save it — you won't see it again without redoing this step (Google
only issues a new refresh token; it doesn't let you re-fetch an old one).

### 3. Deploy the server

Pick any host that runs a long-lived Python process with a public HTTPS
URL. `render.yaml` is included for Render.com:

1. Push this repo to GitHub (already done if you're reading this from the
   repo) and create a new Render "Blueprint" from it, or a plain Web
   Service pointing at `google-chat-mcp-server/` with:
   - Build command: `pip install -r requirements.txt`
   - Start command: `uvicorn server:app --host 0.0.0.0 --port $PORT`
2. Set environment variables on the host:
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — from step 1.
   - `GOOGLE_REFRESH_TOKEN` — from step 2.
   - `MCP_SHARED_SECRET` — a long random string you generate yourself
     (e.g. `python -c "import secrets; print(secrets.token_urlsafe(32))"`).
3. Deploy. Confirm it's up: `curl https://your-host/healthz` → `ok`.

Render's free tier disk/instances can spin down on idle and lose in-memory
state — that's fine here, since the only persistent secret
(`GOOGLE_REFRESH_TOKEN`) lives in env vars, not on disk.

### 4. Add as a custom connector in claude.ai

Settings → Connectors → Add custom connector, with URL:

```
https://your-host/<MCP_SHARED_SECRET>
```

Since there's no OAuth metadata on this server, claude.ai should connect
directly without a login prompt — anyone who has this exact URL can use it,
so treat it like a password.

## Tools

- `list_spaces(page_size=100)`
- `list_messages(space_id, page_size=50)`
- `get_message(message_name)`
- `search_messages(query, space_id=None, max_results=50)` — client-side
  substring match over recent messages; the Chat API has no global
  full-text search endpoint, so this isn't exhaustive over old history.
- `send_message(space_id, text)`

## What's been tested

- `pip install -r requirements.txt` succeeds cleanly.
- The server boots and `GET /healthz` returns `ok`.
- A real MCP client completes `initialize` and `tools/list`, seeing all 5
  tools.
- Calling a tool with invalid Google credentials returns a clean
  `isError: true` MCP tool result instead of crashing the server.

Not tested (needs your real credentials/host/claude.ai account):

- Actual Google Chat API responses (spaces/messages you own).
- The full OAuth token-refresh path with a real refresh token.
- claude.ai's custom-connector connection flow against a deployed instance.

If something doesn't work once you wire in real credentials, tell me the
error and I'll debug it with you.
