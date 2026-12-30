"""Checks that the Goodreads sync never wipes what the export import added.

The sync commits its result straight to main, so this runs first in the workflow.
No network: the widget's answer is faked.

Run: python3 -m unittest discover -s scripts -p "test_*.py"
"""

import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import fetch_goodreads  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def book(title, **fields):
    return {"title": title, "author": "Maxwell Maltz", "cover": None, "rating": 0,
            "pages": None, "readAt": None, "review": "", "url": None, **fields}


class KeepsImportedDetails(unittest.TestCase):
    def test_widget_run_keeps_pages_dates_notes_and_rename(self):
        saved = {"updated": "2026-11-01", "currentlyReading": [], "read": [
            book("Psycho-Cybernetics", pages=256, readAt="2026-05-02", review="Long notes from the export"),
        ]}
        # what the widget gives: its own spelling, no pages or date, a cut-down note
        widget = [book("Psychocybernetics", review="Long")]

        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "books.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(saved, f)
            shelves = {"read": widget, "currently-reading": []}
            with mock.patch.object(fetch_goodreads, "fetch_shelf", lambda user, shelf: shelves[shelf]), \
                 mock.patch.object(fetch_goodreads, "OVERRIDES", os.path.join(REPO, "data", "book-overrides.json")), \
                 mock.patch.object(sys, "argv", ["fetch_goodreads.py", "1", path]), \
                 mock.patch("builtins.print"):
                fetch_goodreads.main()
            with open(path, encoding="utf-8") as f:
                result = json.load(f)["read"][0]

        self.assertEqual(result["title"], "Psycho-Cybernetics")
        self.assertEqual(result["pages"], 256)
        self.assertEqual(result["readAt"], "2026-05-02")
        self.assertEqual(result["review"], "Long notes from the export")

    def test_wrong_shelf_answer_never_erases_read_books(self):
        saved = {"updated": "2026-11-01", "currentlyReading": [], "read": [book("Meditations", review="My notes")]}
        shelves = {"read": [], "currently-reading": [book("New Book")]}
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "books.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump(saved, f)
            with mock.patch.object(fetch_goodreads, "fetch_shelf", lambda user, shelf: shelves[shelf]), \
                 mock.patch.object(sys, "argv", ["fetch_goodreads.py", "1", path]), \
                 self.assertRaises(SystemExit):
                fetch_goodreads.main()
            with open(path, encoding="utf-8") as f:
                self.assertEqual(json.load(f), saved)

    def test_widget_answer_is_parsed(self):
        # one book as Goodreads sends it: HTML inside a JavaScript string, with escaped quotes and slashes
        js = r"""var widget_code = '<div class=\"gr_custom_header_1\"><a href=\"https://x/1?shelf=read\">read<\/a><\/div>
<div class=\"gr_custom_each_container_1\"><a title=\"t\" rel=\"nofollow\" href=\"https://www.goodreads.com/review/show/7?utm=w\">
<img alt=\"Ender\'s Game: A Novel (Ender, #1)\" src=\"https://i.gr.com/7._SX98_.jpg\" /><\/a>
<div class=\"gr_custom_rating_1\"><span class=\"star_active\"></span><span class=\"star_active\"></span><\/div>
<div class=\"gr_custom_author_1\">by <a>Orson Scott Card<\/a><\/div>
<div class=\"gr_custom_review_1\">Smart &amp; tense\u2026<\/div><\/div>'; document.write(widget_code)"""
        with mock.patch.object(fetch_goodreads, "fetch", lambda url: js), mock.patch("builtins.print"):
            self.assertEqual(fetch_goodreads.fetch_shelf("1", "read"), [{
                "title": "Ender's Game", "author": "Orson Scott Card", "cover": "https://i.gr.com/7.jpg", "rating": 2,
                "pages": None, "readAt": None, "review": "Smart & tense\u2026", "url": "https://www.goodreads.com/review/show/7"}])
            # an empty shelf is answered with a different one, whose books must not be used
            self.assertEqual(fetch_goodreads.fetch_shelf("1", "currently-reading"), [])

    def test_sync_and_import_shorten_titles_the_same_way(self):
        import import_goodreads_csv
        self.assertIs(import_goodreads_csv.short_title, fetch_goodreads.short_title)
        self.assertEqual(fetch_goodreads.short_title("The Sea of Monsters (Percy Jackson and the Olympians, #2)"),
                         "The Sea of Monsters")


if __name__ == "__main__":
    unittest.main()
