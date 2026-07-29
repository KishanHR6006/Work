"""Thin wrapper around the Google Chat REST API.

Single-user design: one Google refresh token (obtained once via
bootstrap_oauth.py) is used to mint a fresh access token on demand.
"""

import os
import time

import httpx

GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
CHAT_API_BASE = "https://chat.googleapis.com/v1"

_cached_access_token: str | None = None
_cached_access_token_expiry: float = 0.0


class GoogleChatError(RuntimeError):
    pass


def _env(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        raise GoogleChatError(f"Missing required environment variable: {name}")
    return value


async def _get_access_token(client: httpx.AsyncClient) -> str:
    global _cached_access_token, _cached_access_token_expiry

    if _cached_access_token and time.time() < _cached_access_token_expiry - 30:
        return _cached_access_token

    resp = await client.post(
        GOOGLE_TOKEN_URL,
        data={
            "client_id": _env("GOOGLE_CLIENT_ID"),
            "client_secret": _env("GOOGLE_CLIENT_SECRET"),
            "refresh_token": _env("GOOGLE_REFRESH_TOKEN"),
            "grant_type": "refresh_token",
        },
    )
    if resp.status_code != 200:
        raise GoogleChatError(
            f"Failed to refresh Google access token: {resp.status_code} {resp.text}"
        )
    data = resp.json()
    _cached_access_token = data["access_token"]
    _cached_access_token_expiry = time.time() + data.get("expires_in", 3600)
    return _cached_access_token


async def _request(method: str, path: str, **kwargs) -> dict:
    async with httpx.AsyncClient(timeout=30) as client:
        token = await _get_access_token(client)
        resp = await client.request(
            method,
            f"{CHAT_API_BASE}/{path.lstrip('/')}",
            headers={"Authorization": f"Bearer {token}"},
            **kwargs,
        )
    if resp.status_code >= 400:
        raise GoogleChatError(f"Google Chat API error {resp.status_code}: {resp.text}")
    return resp.json() if resp.content else {}


async def list_spaces(page_size: int = 100) -> list[dict]:
    spaces: list[dict] = []
    page_token = None
    while True:
        params = {"pageSize": min(page_size - len(spaces), 100)}
        if page_token:
            params["pageToken"] = page_token
        data = await _request("GET", "spaces", params=params)
        spaces.extend(data.get("spaces", []))
        page_token = data.get("nextPageToken")
        if not page_token or len(spaces) >= page_size:
            break
    return spaces


async def list_messages(space_id: str, page_size: int = 50) -> list[dict]:
    space_name = space_id if space_id.startswith("spaces/") else f"spaces/{space_id}"
    data = await _request(
        "GET",
        f"{space_name}/messages",
        params={"pageSize": min(page_size, 1000), "orderBy": "createTime desc"},
    )
    return data.get("messages", [])


async def get_message(message_name: str) -> dict:
    name = message_name if message_name.startswith("spaces/") else f"spaces/{message_name}"
    return await _request("GET", name)


async def send_message(space_id: str, text: str) -> dict:
    space_name = space_id if space_id.startswith("spaces/") else f"spaces/{space_id}"
    return await _request("POST", f"{space_name}/messages", json={"text": text})


async def search_messages(
    query: str, space_id: str | None = None, max_results: int = 50, spaces_to_scan: int = 20
) -> list[dict]:
    """Client-side keyword search: the Chat API has no global full-text search
    endpoint, so this lists recent messages per space and filters locally."""
    query_lower = query.lower()
    matches: list[dict] = []

    if space_id:
        target_spaces = [{"name": space_id if space_id.startswith("spaces/") else f"spaces/{space_id}"}]
    else:
        target_spaces = await list_spaces(page_size=spaces_to_scan)

    for space in target_spaces:
        space_name = space["name"]
        try:
            messages = await list_messages(space_name, page_size=100)
        except GoogleChatError:
            continue
        for message in messages:
            text = message.get("text", "") or ""
            if query_lower in text.lower():
                matches.append({**message, "spaceName": space_name})
                if len(matches) >= max_results:
                    return matches

    return matches
