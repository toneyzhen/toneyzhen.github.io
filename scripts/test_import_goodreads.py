"""Checks that the Goodreads export import reads every field and never empties the bookshelf."""
import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import import_goodreads_csv

COLUMNS = ["Book Id", "Title", "Author", "My Rating", "Number of Pages", "Date Read", "Exclusive Shelf", "My Review"]
SAVED = {"updated": "2026-11-01", "currentlyReading": [], "read": [
    {"title": "The Sea of Monsters", "author": "Rick Riordan", "cover": "cover.jpg", "review": "old"}]}


class ImportTests(unittest.TestCase):
    def run_import(self, rows):
        with tempfile.TemporaryDirectory() as tmp:
            export, out = Path(tmp, "export.csv"), Path(tmp, "books.json")
            with export.open("w", encoding="utf-8", newline="") as f:
                csv.writer(f).writerows([COLUMNS, *rows])
            out.write_text(json.dumps(SAVED), encoding="utf-8")
            with mock.patch.object(sys, "argv", ["import", str(export), str(out)]), mock.patch("builtins.print"):
                try:
                    import_goodreads_csv.main()
                except SystemExit:
                    pass
            return json.loads(out.read_text(encoding="utf-8"))

    def test_fields_order_and_saved_cover(self):
        data = self.run_import([
            ["1", "The Sea of Monsters (Percy Jackson and the Olympians, #2)", "Rick Riordan", "4", "279", "2026/05/02", "read", "Fun<br/>&amp; fast"],
            ["2", "Mastery: The Keys", "George Leonard", "0", "", "2026/06/01", "read", ""],
            ["3", "Someday", "Nobody", "0", "", "", "to-read", ""],
        ])
        self.assertEqual([b["title"] for b in data["read"]], ["Mastery", "The Sea of Monsters"])
        self.assertEqual(data["read"][1], {
            "title": "The Sea of Monsters", "author": "Rick Riordan", "cover": "cover.jpg", "rating": 4, "pages": 279,
            "readAt": "2026-05-02", "review": "Fun\n& fast", "url": "https://www.goodreads.com/book/show/1"})

    def test_empty_export_leaves_the_shelf_alone(self):
        self.assertEqual(self.run_import([]), SAVED)


if __name__ == "__main__":
    unittest.main()
