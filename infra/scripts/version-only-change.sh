#!/usr/bin/env bash
# Decides whether a change is a pure version bump (a release PR, or the master push that merges it), so the CI and the PR
# image build of a component can be skipped: the code in it was tested and built in the PRs that brought it, and the
# master push of a release still builds and publishes the image.
#
#   infra/scripts/version-only-change.sh <base-sha> <head-sha>     prints `true` or `false`, always exits 0
#
# `true` only when EVERY changed file is one of:
#   - documentation: documentation/**, infra/documentation/**, client/docs/**, modules/**/docs/**, services/chat/docs/**, PROGRESS.md
#   - the version files that hold nothing else: infra/box/BOX_VERSION, services/chat/VERSION
#   - client/package.json or gradle.properties, with ONLY the version line changed (a dependency or script change is `false`)
# Anything else, an empty diff, or a base that cannot be read (new branch, shallow clone) prints `false`: run everything.
# Tried by infra/scripts/test-version-only-change.sh.
set -uo pipefail

base="${1:-}"; head="${2:-}"
no() { echo false; exit 0; }
[ -n "$base" ] && [ -n "$head" ] || no
case "$base" in *[!0-9a-f]*|"") no ;; esac
[[ "$base" =~ ^0+$ ]] && no

files="$(git diff --name-only "$base" "$head" 2>/dev/null)" || no
[ -n "$files" ] || no

doc_re='^(documentation/|infra/documentation/|client/docs/|services/chat/docs/|modules/[^/]+/docs/|modules/[^/]+/[^/]+/docs/)'
while IFS= read -r f; do
  f="${f%$'\r'}"
  if [[ "$f" =~ $doc_re ]] || [ "$f" = "PROGRESS.md" ] || [ "$f" = "infra/box/BOX_VERSION" ] || [ "$f" = "services/chat/VERSION" ]; then
    continue
  fi
  case "$f" in
    client/package.json|gradle.properties)
      other="$(git diff -U0 "$base" "$head" -- "$f" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' \
        | grep -vE '^[+-][[:space:]]*("version"[[:space:]]*:|version=)')" || true
      [ -z "$other" ] || no ;;
    *) no ;;
  esac
done <<< "$files"
echo true
