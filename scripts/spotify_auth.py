#!/usr/bin/env python3
"""One-time Spotify login for the Listening card's daily sync.

1. At https://developer.spotify.com/dashboard create an app (Web API) with the
   redirect URI  http://127.0.0.1:8888/callback  exactly.
2. Run, in this repo:  python scripts/spotify_auth.py
   Paste the app's Client ID and Client secret when asked (the secret isn't shown),
   then approve access in the browser window that opens.

The script saves the Client ID, Client secret and the resulting refresh token as
GitHub Actions secrets with the GitHub CLI (gh auth login). Nothing is printed or
written to disk. It asks only to read recently played tracks and top items.
"""

import base64
import getpass
import http.server
import json
import secrets
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import webbrowser

REPO = "toneyzhen/toneyzhen.github.io"
REDIRECT = "http://127.0.0.1:8888/callback"
SCOPES = "user-read-recently-played user-top-read"


def wait_for_code(state):
    result = {}

    class Callback(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            if query.get("state", [None])[0] != state:  # not the request we started
                self.send_error(400, "Unexpected request")
                return
            result.update(code=query.get("code", [None])[0], error=query.get("error", [None])[0])
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"Done. You can close this tab and go back to the terminal.")

        def log_message(self, *args):
            pass

    with http.server.HTTPServer(("127.0.0.1", 8888), Callback) as server:
        while not result:
            server.handle_request()
    if not result.get("code"):
        sys.exit(f"Spotify didn't grant access: {result.get('error')}")
    return result["code"]


def save_secret(name, value):
    done = subprocess.run(["gh", "secret", "set", name, "--repo", REPO], input=value, text=True, capture_output=True)
    if done.returncode != 0:
        sys.exit(f"Couldn't save {name}: {done.stderr.strip()}\nIs the GitHub CLI signed in? Run: gh auth login")


def main():
    client_id = input("Spotify Client ID: ").strip()
    client_secret = getpass.getpass("Spotify Client secret (hidden): ").strip()
    if not client_id or not client_secret:
        sys.exit("Both the Client ID and the Client secret are needed.")

    state = secrets.token_urlsafe(16)
    url = "https://accounts.spotify.com/authorize?" + urllib.parse.urlencode({
        "client_id": client_id, "response_type": "code", "redirect_uri": REDIRECT,
        "scope": SCOPES, "state": state,
    })
    print("Opening Spotify in your browser. If nothing opens, visit:\n" + url)
    webbrowser.open(url)
    code = wait_for_code(state)

    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=urllib.parse.urlencode({"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT}).encode(),
        headers={"Authorization": "Basic " + base64.b64encode(f"{client_id}:{client_secret}".encode()).decode(),
                 "Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            refresh = json.load(resp)["refresh_token"]
    except urllib.error.HTTPError as err:
        sys.exit(f"Spotify refused the login ({err.code}). Check the Client secret and the redirect URI.")

    for name, value in (("SPOTIFY_CLIENT_ID", client_id), ("SPOTIFY_CLIENT_SECRET", client_secret),
                        ("SPOTIFY_REFRESH_TOKEN", refresh)):
        save_secret(name, value)
    print(f"Saved 3 Spotify secrets to {REPO}. Run the sync with: gh workflow run spotify.yml")


if __name__ == "__main__":
    main()
