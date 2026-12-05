"""Snapshot shape: what the Listening card reads from Spotify's answers."""
import unittest

from fetch_spotify import snapshot

ANSWERS = {
    "me/player/recently-played?limit=1": {"items": [{
        "played_at": "2026-12-04T10:00:00.123Z",
        "track": {"name": "Espresso", "artists": [{"name": "Sabrina Carpenter"}, {"name": "Guest"}],
                  "album": {"images": [{"url": "big", "width": 640}, {"url": "mid", "width": 300}, {"url": "small", "width": 64}]}},
    }]},
    "me/top/artists?time_range=short_term&limit=5": {"items": [{"name": "Sabrina Carpenter", "popularity": 90}]},
    "me/top/tracks?time_range=short_term&limit=5": {"items": [{"name": "opposite", "artists": [{"name": "Sabrina Carpenter"}]}]},
}


class SnapshotTests(unittest.TestCase):
    def test_card_fields(self):
        data = snapshot(ANSWERS.__getitem__)
        self.assertEqual(data["recent"], {"name": "Espresso", "artist": "Sabrina Carpenter, Guest",
                                          "art": "mid", "playedAt": 1796378400})
        self.assertEqual(data["topArtists"], [{"name": "Sabrina Carpenter"}])
        self.assertEqual(data["topTracks"], [{"name": "opposite", "artist": "Sabrina Carpenter"}])

    def test_nothing_played_yet(self):
        empty = {path: {"items": []} for path in ANSWERS}
        self.assertEqual(snapshot(empty.__getitem__), {"recent": None, "topArtists": [], "topTracks": []})


if __name__ == "__main__":
    unittest.main()
