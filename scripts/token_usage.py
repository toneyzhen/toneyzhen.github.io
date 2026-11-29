#!/usr/bin/env python3
"""Claude Code and Codex token totals for the site's "Building with AI" log.

Reads original agent histories, including sessions run through T3 Code:
~/.claude/projects/**/*.jsonl and ~/.codex/{sessions,archived_sessions}/**/*.jsonl.
Counted: fresh input, new context written to the cache, and output. Cached input
reads are excluded. Codex includes cached reads in input_tokens, so subtract them;
Claude reports them separately. Reasoning is already included in Codex output.
Totals cover available history; past_month covers today and the preceding 29 local
calendar days. Weekly buckets cover the latest 26 weeks.

Only aggregate totals leave your computer: no prompts, code, file names or project names.

Usage:
  python scripts/token_usage.py              # write data/tokens.json in this repo
  python scripts/token_usage.py --publish    # upload data/tokens.json to GitHub instead
                                             # (needs the GitHub CLI: gh auth login)
Options: --logs DIR, --codex-logs DIR, --codex-archive DIR, --weeks N (default 26),
         --repo OWNER/NAME, --dry-run
"""

import argparse
import base64
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from itertools import chain

REPO = "toneyzhen/toneyzhen.github.io"
FILE = "data/tokens.json"
# Fixed order = fixed colors on the site; a family keeps its color whichever others appear.
FAMILIES = [("opus", "Opus"), ("sonnet", "Sonnet"), ("haiku", "Haiku")]


def default_logs_dir():
    config = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(config) / "projects" if config else Path.home() / ".claude" / "projects"


def codex_home():
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")


def log_files(root):
    # Claude's encoded project names can exceed Windows' legacy 260-character limit.
    path = str(Path(root).resolve())
    if os.name == "nt" and not path.startswith("\\\\?\\"):
        path = "\\\\?\\UNC\\" + path[2:] if path.startswith("\\\\") else "\\\\?\\" + path
    return Path(path).rglob("*.jsonl")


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


def family(model):
    m = (model or "").lower()
    for key, _ in FAMILIES:
        if key in m:
            return key
    return "other"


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
            if not prev or tokens > prev[2]:
                replies[key] = (stamp, family(msg.get("model")), tokens)
    return replies.values()


def read_codex_replies(*roots):
    """Difference cumulative session counters; repeated snapshots and file copies count once."""
    sessions = {}
    for root in roots:
        for path in log_files(root):
            session, model = None, "codex-other"
            for entry in json_lines(path):
                payload = entry.get("payload") or {}
                if entry.get("type") == "session_meta":
                    session = payload.get("id") or payload.get("session_id")
                elif entry.get("type") == "turn_context":
                    model = payload.get("model") or model
                elif entry.get("type") == "event_msg" and payload.get("type") == "token_count":
                    usage = (payload.get("info") or {}).get("total_token_usage")
                    stamp = entry.get("timestamp")
                    if not session or not stamp or not isinstance(usage, dict):
                        continue
                    counters = tuple(max(0, int(usage.get(k) or 0)) for k in (
                        "input_tokens", "cached_input_tokens", "output_tokens"))
                    sessions.setdefault(session, []).append((stamp, model, counters))
    for events in sessions.values():
        previous = (0, 0, 0)
        for stamp, model, counters in sorted(events, key=lambda e: e[0]):
            # High water marks also ignore older snapshots copied into resumed logs.
            delta = tuple(max(0, value - old) for value, old in zip(counters, previous))
            previous = tuple(max(value, old) for value, old in zip(counters, previous))
            tokens = max(0, delta[0] - delta[1]) + delta[2]
            if tokens:
                yield stamp, model, tokens


def build(logs_dir, weeks_back, codex_dirs=(), today=None):
    today = today or datetime.now().astimezone().date()
    month_start = today - timedelta(days=29)
    this_week = today - timedelta(days=today.weekday())  # weeks start on Monday, local time
    starts = [this_week - timedelta(weeks=i) for i in range(weeks_back - 1, -1, -1)]
    weeks = {s: {} for s in starts}
    totals = {}
    month_totals = {}
    first = None
    # Publish tool totals; individual model names remain local to the readers.
    records = chain(
        ((stamp, "claude", tokens) for stamp, _, tokens in read_replies(logs_dir)),
        ((stamp, "codex", tokens) for stamp, _, tokens in read_codex_replies(*codex_dirs)),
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
        week = day - timedelta(days=day.weekday())
        if week in weeks:
            weeks[week][fam] = weeks[week].get(fam, 0) + tokens
    labels = {"claude": "Claude Code", "codex": "Codex"}
    used = [key for key in labels if totals.get(key)]
    return {
        "updated": datetime.now(timezone.utc).date().isoformat(),
        "source": "Claude Code + Codex",
        "cached_input_reads_included": False,
        "estimated": False,
        "since": first.isoformat() if first else None,
        "series": [{"key": k, "label": labels.get(k, k)} for k in used],
        "totals": {k: totals[k] for k in used},
        "past_month": {"days": 30, "totals": {k: month_totals.get(k, 0) for k in used}},
        "weeks": [{"start": s.isoformat(), **{k: weeks[s].get(k, 0) for k in used}} for s in starts],
    }


def same_data(a, b):
    strip = lambda d: {k: v for k, v in (d or {}).items() if k != "updated"}
    return strip(a) == strip(b)


def gh(*args, payload=None):
    result = subprocess.run(["gh", *args], input=payload, capture_output=True, text=True)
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
        "message": "Update token usage from Claude Code and Codex",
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
    ap.add_argument("--weeks", type=int, default=26)
    ap.add_argument("--publish", action="store_true", help="upload to GitHub with the gh CLI instead of writing locally")
    ap.add_argument("--repo", default=REPO)
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / FILE))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if args.weeks < 1:
        ap.error("--weeks must be positive")
    if not any(Path(p).is_dir() for p in (args.logs, args.codex_logs, args.codex_archive)):
        sys.exit("No agent logs found. Set --logs or --codex-logs to an existing history folder.")
    data = build(args.logs, args.weeks, (args.codex_logs, args.codex_archive))
    shown = sum(sum(v for k, v in w.items() if k != "start") for w in data["weeks"])
    print(f"Last {args.weeks} weeks: {shown:,} tokens across {len(data['series'])} tools "
          f"(logs since {data['since'] or 'n/a'})")
    print(f"Total recorded: {sum(data['totals'].values()):,} tokens (cached input reads excluded)")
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
