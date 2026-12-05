#!/usr/bin/env python3
"""Save a snapshot of Spotify listening for the Listening card.

Spotify needs a private login token for listening data, so the browser can't ask
Spotify itself. A GitHub Action runs this daily with the token in Actions secrets
and commits the result. Get the secrets once with scripts/spotify_auth.py.

Usage: SPOTIFY_CLIENT_ID=... SPOTIFY_CLIENT_SECRET=... SPOTIFY_REFRESH_TOKEN=... \
       python3 scripts/fetch_spotify.py <output.json>
"""

import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = "https://api.spotify.com/v1/"


def access_token():
    client = f"{os.environ['SPOTIFY_CLIENT_ID']}:{os.environ['SPOTIFY_CLIENT_SECRET']}"
    refresh = os.environ["SPOTIFY_REFRESH_TOKEN"]
    req = urllib.request.Request(
        "https://accounts.spotify.com/api/token",
        data=urllib.parse.urlencode({"grant_type": "refresh_token", "refresh_token": refresh}).encode(),
        headers={"Authorization": "Basic " + base64.b64encode(client.encode()).decode(),
                 "Content-Type": "application/x-www-form-urlencoded"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.load(resp)
    if data.get("refresh_token") not in (None, refresh):
        # The old token keeps working for now, but Spotify may retire it.
        print("::warning::Spotify issued a new refresh token. Run scripts/spotify_auth.py again to store it.")
    return data["access_token"]


def getter(token):
    def get(path):
        req = urllib.request.Request(API + path, headers={"Authorization": "Bearer " + token})
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.load(resp)
    return get


def art(images):
    """The cover closest to 300px wide; the card shows it at about 56px."""
    if not images:
        return None
    return min(images, key=lambda i: abs((i.get("width") or 300) - 300))["url"]


def artists(track):
    return ", ".join(a["name"] for a in track.get("artists") or [])


def snapshot(get):
    items = get("me/player/recently-played?limit=1").get("items") or []
    recent = None
    if items:
        track = items[0]["track"]
        played = datetime.fromisoformat(items[0]["played_at"].replace("Z", "+00:00"))
        recent = {
            "name": track["name"],
            "artist": artists(track),
            "art": art((track.get("album") or {}).get("images")),
            "playedAt": int(played.timestamp()),
        }
    # short_term is Spotify's "about the last 4 weeks"
    top_artists = get("me/top/artists?time_range=short_term&limit=5").get("items") or []
    top_tracks = get("me/top/tracks?time_range=short_term&limit=5").get("items") or []
    return {
        "recent": recent,
        "topArtists": [{"name": a["name"]} for a in top_artists],
        "topTracks": [{"name": t["name"], "artist": artists(t)} for t in top_tracks],
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out_path = sys.argv[1]
    try:
        data = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"),
                **snapshot(getter(access_token()))}
    except urllib.error.HTTPError as err:
        sys.exit(f"Spotify said {err.code}: {err.read().decode(errors='replace')[:300]}")

    try:
        with open(out_path, encoding="utf-8") as f:
            old = json.load(f)
        if {**old, "updated": None} == {**data, "updated": None}:
            print("Listening data unchanged")
            return
    except (OSError, ValueError):
        pass

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"Saved: {len(data['topArtists'])} top artists, {len(data['topTracks'])} top tracks")


if __name__ == "__main__":
    main()
