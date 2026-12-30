#!/bin/sh
# Commit and push one synced data file, if it changed. Used by the sync workflows.
# Usage: sh scripts/commit_data.sh <file> <commit message>
set -eu
git add "$1"
if git diff --cached --quiet; then
  echo "No changes to commit"
  exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit -m "$2"
git pull --rebase
git push
