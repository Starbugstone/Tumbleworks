#!/usr/bin/env bash
# Runs one journey of tw.ts in the repo's Playwright container. A linked worktree keeps its Git data outside the
# checkout, so that directory is mounted read-only: source.json records the commit being driven.
set -euo pipefail
root="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$root"
git_data="$(git rev-parse --path-format=absolute --git-common-dir)"
exec docker compose --profile e2e run --rm -e npm_config_cache=/app/output/.npm-cache -v "$git_data:$git_data:ro" \
  e2e npx -y tsx@4.23.15 .claude/skills/verify-tumbleworks/scripts/tw.ts "$@"
