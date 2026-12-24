#!/usr/bin/env bash
# Types award editions from news posts on a free opencode model: big batches only, or when out of limits (docs/update-the-race.md §2).
#   scripts/research/free-type.sh <award>=<post url> [<award>=<post url> ...]
# DeepSeek V4.1 Flash goes first; Muse Ember if it fails or says nothing for 3 minutes (Muse hung on a replay). The model works in a copy of the last commit without
# data/marks.json or .env files; only the named edition files come back, and only when data:check passes there.
# It loads nothing and commits nothing: check every row against its post before loading `test`.
# FREE_TYPE_BASE=<commit> replays an old edition on that commit's data and copies nothing back.
set -euo pipefail
top="$(git rev-parse --show-toplevel)"; cd "$top"
year="$(basename "$(ls data/editions/oscars/*.json | sort | tail -1)" .json)"
[ $# -gt 0 ] || { sed -n '2,7p' "$0"; exit 2; }
files=(); rows=""
for a in "$@"; do
  f="data/editions/${a%%=*}/$year.json"; url="${a#*=}"
  [[ "$a" == *=https://* ]] && [ -f "$f" ] || { echo "Not an edition and a post: $a"; exit 2; }
  [ -n "${FREE_TYPE_BASE:-}" ] || git diff --quiet HEAD -- "$f" || { echo "$f has uncommitted changes; commit them first."; exit 2; }
  files+=("$f"); rows+="- \`$f\`: $url"$'\n'
done
prompt="Fill these award editions from the news post beside each. Data files only; no code changes. Today is $(date +%F).

${rows}
Read \`CLAUDE.md\` and section 2 of \`docs/update-the-race.md\` first.
1. Fetch each post. Type only what it says; never guess or fill from memory. Keep rows already in the file: add winners by changing a nominee's outcome.
2. Use only the categories \`data/awards.json\` lists for that award. Ignore every other prize.
3. Match every film to its IMDb ID through this project's own data (\`data/movies/*.json\` and other editions), checking title and year. If a film isn't there, leave it out and name it in the report.
4. Copy the format, field order and one-line-per-result style of \`data/editions/indiana-critics/2026.json\` (winners in) and \`data/editions/minnesota-critics/2026.json\` (nominees only; if its winners are in by now, use any edition whose status is partial), including \`status\`, dates, \`sourceUrls\` and \`note\`.
5. \`npm run data:check\` must pass.
6. Write \`REPORT.md\`: per edition, results per category, status, dates, and anything left out or unsure and why.
Change only those edition files and \`REPORT.md\`. No database, no \`load\` or \`race:check\`, no commit or push (this overrides CLAUDE.md). Stop when REPORT.md is written.
Stay inside this project folder: never read, list or print anything outside it, and no secrets."
export OPENCODE_DISABLE_CLAUDE_CODE=1
OPENCODE_CONFIG_CONTENT="$(jq -cn '{instructions: ["CLAUDE.md"], permission: {external_directory: "deny",
  read: {"*": "allow", "*.env": "deny", "*.env.*": "deny", "*.pem": "deny", "*.key": "deny"},
  bash: ({"*": "allow"} + (["*~/*", "*$HOME*", "*${HOME}*", "*/home/*", "*../*", "*.claude*", "*.codex*", "*.ssh*", "*.aws*", "*.config/*",
    "*.local/share*", "*.git-credentials*", "*.netrc*", "*.npmrc*", "*.env*", "*environ*", "env", "env *", "printenv*", "set",
    "export -p*", "declare -p*", "git push*"] | map({key: ., value: "deny"}) | from_entries))}}')"
export OPENCODE_CONFIG_CONTENT
for model in opencode/deepseek-v4.1-flash-free opencode/muse-ember-1.1-free; do
  # Inside .cache (ignored by git), so node_modules is found one level up; its own git repo, so it is its own project.
  mkdir -p .cache/free-type; run="$(mktemp -d "$top/.cache/free-type/$(date +%m%d-%H%M)-XXXX")"
  git archive "${FREE_TYPE_BASE:-HEAD}" | tar x --exclude=data/marks.json -C "$run"; git -C "$run" init -q
  echo "$model is typing ${#files[@]} edition(s) in $run"; start=$SECONDS
  timeout 1200 opencode run --format json --auto --model "$model" --dir "$run" -- "$prompt" </dev/null >"$run.jsonl" 2>"$run.err" &
  pid=$!   # opencode logs each step as it ends; no new line for STALL seconds means the free route went quiet
  while kill -0 "$pid" 2>/dev/null; do
    sleep 2
    [ $(($(date +%s) - $(stat -c %Y "$run.jsonl"))) -le "${FREE_TYPE_STALL:-180}" ] || { kill "$pid" 2>/dev/null || true; break; }
  done
  if wait "$pid" && [ -s "$run/REPORT.md" ] && (cd "$run" && npm run -s data:check); then
    if [ -n "${FREE_TYPE_BASE:-}" ]; then echo "Replay: nothing copied back."; else for f in "${files[@]}"; do cp "$run/$f" "$f"; done; fi
    echo "Done in $((SECONDS - start)) s. Check every row against its post, then load test."; echo; cat "$run/REPORT.md"; exit 0
  fi
  echo "$model failed after $((SECONDS - start)) s (log: $run.jsonl)."
done
echo "Both free models failed: type the editions by hand."; exit 1
