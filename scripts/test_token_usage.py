"""Usage accounting checks: cache rules, repeated records, archives, and the 30-day window."""
import base64
import json
import os
import tempfile
import unittest
from pathlib import Path
from datetime import date
from unittest import mock

import token_usage as usage


def event(stamp, incoming, cached, outgoing):
    return {"type": "event_msg", "timestamp": stamp, "payload": {
        "type": "token_count", "info": {"total_token_usage": {
            "input_tokens": incoming, "cached_input_tokens": cached,
            "output_tokens": outgoing, "reasoning_output_tokens": outgoing // 2,
        }}}}


class TokenUsageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.claude = self.root / "claude"
        self.codex = self.root / "codex"
        self.archive = self.root / "archive"
        self.antigravity = self.root / "antigravity"
        for folder in (self.claude, self.codex, self.archive, self.antigravity):
            folder.mkdir()

    def write(self, folder, name, records):
        (folder / name).write_text("\n".join(json.dumps(e) for e in records) + "\n{partial", encoding="utf-8")

    def codex_records(self):
        return [
            {"type": "session_meta", "payload": {"id": "session-a"}},
            {"type": "turn_context", "payload": {"model": "gpt-test"}},
            event("2026-01-02T12:00:00Z", 1000, 900, 50),  # 150, reasoning already in output
            event("2026-01-02T12:01:00Z", 1000, 900, 50),  # repeated limits snapshot
            {"type": "turn_context", "payload": {"model": "gpt-next"}},
            event("2026-01-09T12:00:00Z", 2000, 1800, 120),  # +170
            {"type": "event_msg", "payload": {"type": "token_count", "info": None}},
        ]

    def test_codex_deltas_and_duplicate_archives(self):
        records = self.codex_records()
        self.write(self.codex, "session.jsonl", records)
        self.write(self.archive, "copy.jsonl", records)
        replies = list(usage.read_codex_replies(self.codex, self.archive))
        self.assertEqual([r[1] for r in replies], [150, 170])

    def test_claude_keeps_cache_writes_excludes_reads_and_deduplicates(self):
        record = {"type": "assistant", "timestamp": "2026-01-02T12:00:00Z", "message": {
            "id": "reply-a", "model": "claude-opus-test", "usage": {
                "input_tokens": 100, "cache_creation_input_tokens": 200,
                "cache_read_input_tokens": 9000, "output_tokens": 50}}}
        self.write(self.claude, "a.jsonl", [record])
        duplicate = dict(record, requestId="request-added-in-copy")
        self.write(self.claude, "copy.jsonl", [duplicate])
        self.assertEqual(list(usage.read_replies(self.claude)), [("2026-01-02T12:00:00Z", 350)])

    def test_all_history_total_and_published_fields(self):
        self.write(self.codex, "a.jsonl", self.codex_records())
        data = usage.build(self.claude, (self.codex, self.archive))
        self.assertEqual(sum(data["totals"].values()), 320)
        self.assertEqual(data["series"], [{"key": "codex", "label": "Codex"}])
        self.assertEqual(data["totals"], {"codex": 320})
        self.assertEqual(data["since"], "2026-01-02")
        self.assertEqual(set(data), {"updated", "since", "series", "totals", "past_month"})

    def test_month_window_uses_exact_days_and_codex_deltas(self):
        claude = [{"type": "assistant", "timestamp": f"2026-{day}T12:00:00Z", "message": {
            "id": day, "model": "claude-opus-test", "usage": {"output_tokens": tokens}}}
            for day, tokens in [('01-01', 5), ('01-02', 10), ('01-31', 20), ('02-01', 40)]]
        self.write(self.claude, 'a.jsonl', claude)
        codex = self.codex_records()[:2] + [
            event('2026-01-01T12:00:00Z', 1000, 900, 50),
            event('2026-01-02T12:00:00Z', 2000, 1800, 120),
            event('2026-01-31T12:00:00Z', 3000, 2700, 190),
            event('2026-02-01T12:00:00Z', 4000, 3600, 260),
        ]
        self.write(self.codex, 'a.jsonl', codex)
        data = usage.build(self.claude, (self.codex,), today=date(2026, 1, 31))
        self.assertEqual(data['past_month'], {'days': 30, 'totals': {'claude': 30, 'codex': 340}})
        self.assertEqual(data['updated'], '2026-01-31')  # the local day, not the UTC one
        # The window advances each day.
        next_day = usage.build(self.claude, (self.codex,), today=date(2026, 2, 1))
        self.assertEqual(next_day['past_month']['totals'], {'claude': 60, 'codex': 340})

    def test_missing_providers_and_empty_history(self):
        data = usage.build(self.root / "missing", (self.root / "also-missing",), (self.root / "no-ag",))
        self.assertEqual(data["totals"], {})
        self.assertIsNone(data["since"])

    def test_antigravity_excludes_cache_prefers_full_and_deduplicates(self):
        conv = self.antigravity / "brain" / "conv-1" / ".system_generated" / "logs"
        conv.mkdir(parents=True)
        compact = [
            {"type": "PLANNER_RESPONSE", "step_index": 1, "created_at": "2026-01-02T12:00:00Z",
             "input_tokens": 100, "cache_read_tokens": 5000, "output_tokens": 25, "model": "gemini-test"},
        ]
        full = [
            {"type": "USER_INPUT", "step_index": 0, "created_at": "2026-01-02T11:59:00Z", "content": "hi"},
            {"type": "PLANNER_RESPONSE", "step_index": 1, "created_at": "2026-01-02T12:00:00Z",
             "response_id": "resp-1", "input_tokens": 100, "cache_read_tokens": 5000, "output_tokens": 30, "model": "gemini-test"},
            {"type": "PLANNER_RESPONSE", "step_index": 2, "created_at": "2026-01-02T12:01:00Z",
             "response_id": "resp-1", "input_tokens": 100, "cache_read_tokens": 5000, "output_tokens": 20, "model": "gemini-test"},
        ]
        self.write(conv, "transcript.jsonl", compact)
        self.write(conv, "transcript_full.jsonl", full)
        conv2 = self.antigravity / "brain" / "conv-2" / ".system_generated" / "logs"
        conv2.mkdir(parents=True)
        self.write(conv2, "transcript.jsonl", [
            {"type": "PLANNER_RESPONSE", "step_index": 1, "created_at": "2026-01-03T12:00:00Z",
             "input_tokens": 200, "cache_read_tokens": 900, "output_tokens": 50, "model": "gemini-test"},
        ])
        data = usage.build(self.claude, (self.codex,), (self.antigravity,), today=date(2026, 1, 10))
        self.assertEqual(data["series"], [{"key": "antigravity", "label": "Antigravity"}])
        self.assertEqual(data["totals"], {"antigravity": 380})
        self.assertEqual(data["past_month"]["totals"], {"antigravity": 380})
        self.assertNotIn("gemini-", json.dumps(data))

    def test_public_breakdown_groups_models_by_tool(self):
        records = [{"type": "assistant", "timestamp": "2026-01-02T12:00:00Z", "message": {
            "id": str(i), "model": model, "usage": {"output_tokens": 10}}}
            for i, model in enumerate(['claude-opus-test', 'claude-sonnet-test'])]
        self.write(self.claude, 'a.jsonl', records)
        self.write(self.codex, 'a.jsonl', self.codex_records())
        data = usage.build(self.claude, (self.codex,))
        self.assertEqual(data['totals'], {'claude': 20, 'codex': 320})
        self.assertEqual(data['series'], [{'key': 'claude', 'label': 'Claude Code'}, {'key': 'codex', 'label': 'Codex'}])
        self.assertNotIn('gpt-', json.dumps(data))
        self.assertNotIn('opus', json.dumps(data))

    def test_independent_sessions_with_equal_counters_both_count(self):
        records = self.codex_records()
        self.write(self.codex, "a.jsonl", records)
        second = [dict(r) for r in records]
        second[0] = {"type": "session_meta", "payload": {"id": "session-b"}}
        self.write(self.codex, "b.jsonl", second)
        self.assertEqual(sum(r[1] for r in usage.read_codex_replies(self.codex)), 640)

    def test_publish_uploads_only_changed_totals(self):
        def content(data):
            return base64.b64encode(json.dumps(data).encode()).decode()
        live = {"updated": "2026-01-01", "totals": {"claude": 1}}
        calls = []

        def gh(*args, payload=None):
            calls.append((args, payload))
            return 0, json.dumps({"sha": "abc", "content": content(live)}), ""

        with mock.patch.object(usage, "gh", gh), mock.patch("builtins.print"):
            usage.publish({**live, "updated": "2026-01-02"}, "me/site", False)  # only the date moved
            usage.publish({**live, "totals": {"claude": 2}}, "me/site", True)  # dry run
            self.assertEqual(len(calls), 2)  # both only read
            new = {"updated": "2026-01-02", "totals": {"claude": 2}}
            usage.publish(new, "me/site", False)
        args, payload = calls[-1]
        body = json.loads(payload)
        self.assertIn("PUT", args)
        self.assertEqual(body["sha"], "abc")  # GitHub refuses an update without the current version
        self.assertEqual(json.loads(base64.b64decode(body["content"])), new)

    @unittest.skipUnless(os.name == 'nt', 'Windows path-length regression')
    def test_long_windows_project_paths_are_read(self):
        folder = self.codex
        for i in range(6):
            folder = folder / ('long-project-name-' + str(i) + '-' * 25)
        # Create through the extended path, then scan from its ordinary parent.
        extended = Path('\\\\?\\' + str(folder.resolve()))
        extended.mkdir(parents=True)
        self.write(extended, 'a.jsonl', self.codex_records())
        def cleanup_long_path():
            (extended / 'a.jsonl').unlink()
            parent = extended
            for _ in range(6):
                parent.rmdir()
                parent = parent.parent
        self.addCleanup(cleanup_long_path)
        self.assertEqual(sum(r[1] for r in usage.read_codex_replies(self.codex)), 320)


if __name__ == "__main__":
    unittest.main()
