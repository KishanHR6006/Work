"""Run this ONCE, locally, on your own machine (not on the server host).

It opens a browser, has you log into the Google account whose Chat you want
to expose, and prints a refresh token. Paste that refresh token into the
server host's GOOGLE_REFRESH_TOKEN environment variable — the deployed
server never runs this flow itself.

Requires: pip install -r requirements-dev.txt

Setup before running:
1. Create a project at https://console.cloud.google.com/
2. Enable the "Google Chat API" for it.
3. Configure the OAuth consent screen (External is fine for personal use;
   add your own email as a test user if it stays in "Testing" mode).
4. Create OAuth client credentials of type "Desktop app".
5. Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET below (env vars or edit inline).
"""

import os

from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = [
    "https://www.googleapis.com/auth/chat.spaces.readonly",
    "https://www.googleapis.com/auth/chat.messages.readonly",
    "https://www.googleapis.com/auth/chat.messages.create",
]


def main() -> None:
    client_id = os.environ["GOOGLE_CLIENT_ID"]
    client_secret = os.environ["GOOGLE_CLIENT_SECRET"]

    client_config = {
        "installed": {
            "client_id": client_id,
            "client_secret": client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": ["http://localhost"],
        }
    }

    flow = InstalledAppFlow.from_client_config(client_config, scopes=SCOPES)
    credentials = flow.run_local_server(port=0)

    print("\nSuccess. Set this on your server host as GOOGLE_REFRESH_TOKEN:\n")
    print(credentials.refresh_token)


if __name__ == "__main__":
    main()
