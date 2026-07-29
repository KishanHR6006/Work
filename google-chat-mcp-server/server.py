"""Personal Google Chat MCP server.

Single-user by design: access is gated by a secret URL path
(MCP_SHARED_SECRET) rather than a full OAuth login flow, since only one
Google account (yours) ever talks to this server. Keep the deployed URL
private the same way you'd keep an API key private.
"""

import os

from mcp.server.mcpserver import MCPServer
from starlette.applications import Starlette
from starlette.responses import PlainTextResponse
from starlette.routing import Route

import google_chat_client as chat

mcp = MCPServer("google-chat")


@mcp.tool()
async def list_spaces(page_size: int = 100) -> list[dict]:
    """List Google Chat spaces (rooms/DMs) the account is a member of."""
    return await chat.list_spaces(page_size=page_size)


@mcp.tool()
async def list_messages(space_id: str, page_size: int = 50) -> list[dict]:
    """List recent messages in a specific space, most recent first.

    space_id: either the bare id (e.g. "AAAAxxxxx") or full resource name
    (e.g. "spaces/AAAAxxxxx").
    """
    return await chat.list_messages(space_id, page_size=page_size)


@mcp.tool()
async def get_message(message_name: str) -> dict:
    """Get full content of one message by its resource name
    (e.g. "spaces/AAAAxxxxx/messages/BBBBxxxxx")."""
    return await chat.get_message(message_name)


@mcp.tool()
async def search_messages(
    query: str, space_id: str | None = None, max_results: int = 50
) -> list[dict]:
    """Search for messages containing `query` (case-insensitive substring).

    If space_id is omitted, scans recent messages across the account's
    joined spaces (Google Chat's API has no global full-text search, so
    this is a client-side scan over recent history, not exhaustive).
    """
    return await chat.search_messages(query, space_id=space_id, max_results=max_results)


@mcp.tool()
async def send_message(space_id: str, text: str) -> dict:
    """Send a plain-text message to a space."""
    return await chat.send_message(space_id, text)


def build_app() -> Starlette:
    secret = os.environ.get("MCP_SHARED_SECRET")
    if not secret:
        raise RuntimeError("MCP_SHARED_SECRET environment variable must be set")

    async def health(_request):
        return PlainTextResponse("ok")

    inner_app = mcp.streamable_http_app(streamable_http_path=f"/{secret}")
    inner_app.routes.append(Route("/healthz", health))
    return inner_app


app = build_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
