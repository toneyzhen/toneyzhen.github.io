#!/usr/bin/env python3
"""Claude Code, Codex, and Antigravity token totals for the site's "Building with AI" log.

Reads original agent histories, including sessions run through T3 Code:
~/.claude/projects/**/*.jsonl, ~/.codex/{sessions,archived_sessions}/**/*.jsonl,
and Antigravity transcripts under ~/.t3/userdata/providers/antigravity,
~/.gemini/antigravity/brain, and ~/.gemini/antigravity-acp/brain.
Counted: fresh input, new context written to the cache, and output. Cached input
reads are excluded. Codex includes cached reads in input_tokens, so subtract them;
Claude and Antigravity report them separately. Reasoning is already included in Codex output.
Totals cover available history; past_month (what the site shows) covers today and the
preceding 29 local calendar days.

Only aggregate totals leave your computer: no prompts, code, file names or project names.

Usage:
  python scripts/token_usage.py              # write data/tokens.json in this repo
  python scripts/token_usage.py --publish    # upload data/tokens.json to GitHub instead
                                             # (needs the GitHub CLI: gh auth login)
Options: --logs DIR, --codex-logs DIR, --codex-archive DIR, --antigravity-logs DIR,
         --repo OWNER/NAME, --dry-run
"""

import argparse
import base64
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path
from itertools import chain

REPO = "toneyzhen/toneyzhen.github.io"
FILE = "data/tokens.json"


def default_logs_dir():
    config = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(config) / "projects" if config else Path.home() / ".claude" / "projects"


def codex_home():
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")


def default_antigravity_dirs():
    home = Path.home()
    return (
        home / ".t3" / "userdata" / "providers" / "antigravity",
        home / ".gemini" / "antigravity" / "brain",
        home / ".gemini" / "antigravity-acp" / "brain",
    )


def _extended_path(root):
    # Agent encoded project names can exceed Windows' legacy 260-character limit.
    path = str(Path(root).resolve())
    if os.name == "nt" and not path.startswith("\\\\?\\"):
        path = "\\\\?\\UNC\\" + path[2:] if path.startswith("\\\\") else "\\\\?\\" + path
    return Path(path)


def log_files(root):
    root_path = _extended_path(root)
    if not root_path.is_dir():
        return ()
    return root_path.rglob("*.jsonl")


def antigravity_transcripts(root):
    """One transcript per conversation folder: prefer transcript_full.jsonl over transcript.jsonl."""
    root_path = _extended_path(root)
    if not root_path.is_dir():
        return ()
    chosen = {}
    for name in ("transcript.jsonl", "transcript_full.jsonl"):
        for path in root_path.rglob(name):
            chosen[path.parent] = path
    return chosen.values()


def json_lines(path):
    """Ignore incomplete trailing records while an agent is still writing its log."""
    try:
        with path.open(encoding="utf-8", errors="replace") as lines:
            for line in lines:
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                if isinstance(entry, dict):
                    yield entry
    except OSError as exc:
        print(f"Couldn't read an agent log: {exc.strerror}", file=sys.stderr)


def read_replies(logs_dir):
    """One entry per reply. Claude Code writes a reply once per content block, so dedupe by id."""
    replies = {}
    for path in log_files(logs_dir):
        for entry in json_lines(path):
            msg = entry.get("message")
            if entry.get("type") != "assistant" or not isinstance(msg, dict) or not msg.get("usage"):
                continue
            if (msg.get("model") or "").startswith("<"):
                continue
            usage = msg["usage"]
            tokens = sum(int(usage.get(k) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "output_tokens"))
            key = msg.get("id") or entry.get("uuid")
            stamp = entry.get("timestamp")
            if not stamp or not key:
                continue
            prev = replies.get(key)
            if not prev or tokens > prev[1]:
                replies[key] = (stamp, tokens)
    return replies.values()


def read_codex_replies(*roots):
    """Difference cumulative session counters; repeated snapshots and file copies count once."""
    sessions = {}
    for root in roots:
        for path in log_files(root):
            session = None
            for entry in json_lines(path):
                payload = entry.get("payload") or {}
                if entry.get("type") == "session_meta":
                    session = payload.get("id") or payload.get("session_id")
                elif entry.get("type") == "event_msg" and payload.get("type") == "token_count":
                    usage = (payload.get("info") or {}).get("total_token_usage")
                    stamp = entry.get("timestamp")
                    if not session or not stamp or not isinstance(usage, dict):
                        continue
                    counters = tuple(max(0, int(usage.get(k) or 0)) for k in (
                        "input_tokens", "cached_input_tokens", "output_tokens"))
                    sessions.setdefault(session, []).append((stamp, counters))
    for events in sessions.values():
        previous = (0, 0, 0)
        for stamp, counters in sorted(events, key=lambda e: e[0]):
            # High water marks also ignore older snapshots copied into resumed logs.
            delta = tuple(max(0, value - old) for value, old in zip(counters, previous))
            previous = tuple(max(value, old) for value, old in zip(counters, previous))
            tokens = max(0, delta[0] - delta[1]) + delta[2]
            if tokens:
                yield stamp, tokens


def read_antigravity_replies(*roots):
    """One entry per planner reply. Antigravity reports cache_read_tokens separately, so exclude it."""
    replies = {}
    for root in roots:
        for path in antigravity_transcripts(root):
            for entry in json_lines(path):
                if entry.get("type") != "PLANNER_RESPONSE":
                    continue
                if "input_tokens" not in entry and "output_tokens" not in entry:
                    continue
                stamp = entry.get("created_at")
                step = entry.get("step_index")
                key = entry.get("response_id") or (str(path.parent), step)
                if not stamp or (not entry.get("response_id") and step is None):
                    continue
                tokens = max(0, int(entry.get("input_tokens") or 0)) + max(0, int(entry.get("output_tokens") or 0))
                prev = replies.get(key)
                if not prev or tokens > prev[1]:
                    replies[key] = (stamp, tokens)
    return replies.values()


def build(logs_dir, codex_dirs=(), antigravity_dirs=(), today=None):
    today = today or datetime.now().astimezone().date()
    month_start = today - timedelta(days=29)
    totals = {}
    month_totals = {}
    first = None
    records = chain(
        ((stamp, "claude", tokens) for stamp, tokens in read_replies(logs_dir)),
        ((stamp, "codex", tokens) for stamp, tokens in read_codex_replies(*codex_dirs)),
        ((stamp, "antigravity", tokens) for stamp, tokens in read_antigravity_replies(*antigravity_dirs)),
    )
    for stamp, fam, tokens in records:
        if not tokens:
            continue
        try:
            day = datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone().date()
        except (ValueError, TypeError):
            continue
        first = min(first, day) if first else day
        totals[fam] = totals.get(fam, 0) + tokens
        if month_start <= day <= today:
            month_totals[fam] = month_totals.get(fam, 0) + tokens
    labels = {"claude": "Claude Code", "codex": "Codex", "antigravity": "Antigravity"}
    used = [key for key in labels if totals.get(key)]
    return {
        "updated": today.isoformat(),  # local date; in UTC the 9 PM run is already tomorrow
        "since": first.isoformat() if first else None,
        "series": [{"key": k, "label": labels.get(k, k)} for k in used],
        "totals": {k: totals[k] for k in used},
        "past_month": {"days": 30, "totals": {k: month_totals.get(k, 0) for k in used}},
    }


def same_data(a, b):
    strip = lambda d: {k: v for k, v in (d or {}).items() if k != "updated"}
    return strip(a) == strip(b)


def gh(*args, payload=None):
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    result = subprocess.run(["gh", *args], input=payload, capture_output=True, text=True, creationflags=flags)
    return result.returncode, result.stdout, result.stderr


def publish(data, repo, dry_run):
    code, out, err = gh("api", f"repos/{repo}/contents/{FILE}")
    current, sha = None, None
    if code == 0:
        meta = json.loads(out)
        sha = meta["sha"]
        current = json.loads(base64.b64decode(meta["content"]).decode("utf-8"))
    elif "Not Found" not in err:
        sys.exit(f"Couldn't read {FILE} from GitHub: {err.strip() or out.strip()}\n"
                 "Is the GitHub CLI installed and signed in? Run: gh auth login")
    if same_data(current, data):
        print("Token totals unchanged; nothing to upload.")
        return
    body = {
        "message": "Update token usage from Claude Code, Codex, and Antigravity",
        "content": base64.b64encode((json.dumps(data, indent=2) + "\n").encode()).decode(),
        **({"sha": sha} if sha else {}),
    }
    if dry_run:
        print(f"Would upload {FILE} to {repo} (dry run).")
        return
    code, out, err = gh("api", "-X", "PUT", f"repos/{repo}/contents/{FILE}", "--input", "-", payload=json.dumps(body))
    if code != 0:
        sys.exit(f"Upload failed: {err.strip() or out.strip()}")
    print(f"Uploaded {FILE} to {repo}.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--logs", default=str(default_logs_dir()), help="Claude Code projects folder")
    ap.add_argument("--codex-logs", default=str(codex_home() / "sessions"), help="Codex sessions folder")
    ap.add_argument("--codex-archive", default=str(codex_home() / "archived_sessions"), help="Archived Codex sessions folder")
    ap.add_argument("--antigravity-logs", action="append", help="Antigravity logs root (repeatable)")
    ap.add_argument("--publish", action="store_true", help="upload to GitHub with the gh CLI instead of writing locally")
    ap.add_argument("--repo", default=REPO)
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / FILE))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    ag_dirs = args.antigravity_logs or [str(p) for p in default_antigravity_dirs()]
    if not any(Path(p).is_dir() for p in (args.logs, args.codex_logs, args.codex_archive, *ag_dirs)):
        sys.exit("No agent logs found. Set --logs, --codex-logs, or --antigravity-logs to an existing history folder.")
    data = build(args.logs, (args.codex_logs, args.codex_archive), ag_dirs)
    print(f"Total recorded: {sum(data['totals'].values()):,} tokens (cached input reads excluded, logs since {data['since'] or 'n/a'})")
    print(f"Past 30 days: {sum(data['past_month']['totals'].values()):,} tokens")

    if args.publish:
        publish(data, args.repo, args.dry_run)
    elif args.dry_run:
        print(json.dumps(data, indent=2)[:1500])
    else:
        with open(args.out, "w", encoding="utf-8", newline="\n") as f:
            json.dump(data, f, indent=2)
            f.write("\n")
        print(f"Wrote {args.out}")


if __name__ == "__main__":
    main()
