#!/usr/bin/env bash
# Tests of infra/scripts/version-only-change.sh on a throwaway git repo. Plain bash:
#   infra/scripts/test-version-only-change.sh        prints "ok" / "FAIL" per case, exit 1 if any failed
set -uo pipefail
script="$(cd "$(dirname "$0")" && pwd)/version-only-change.sh"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fails=0
cd "$work" && git init -q . && git config user.email t@t && git config user.name t
mkdir -p client/docs client/src documentation/release-notes infra/box modules/post/docs services/chat
printf '{\n  "name": "client",\n  "version": "0.2.0",\n  "dependencies": {"a": "1"}\n}\n' > client/package.json
printf 'group=x\nversion=0.3.0\n' > gradle.properties
echo 0.2.1 > infra/box/BOX_VERSION; echo n > documentation/release-notes/CLIENT.md; echo d > client/docs/T.md
echo c > client/src/a.ts; echo p > PROGRESS.md; echo d > modules/post/docs/T.md
git add -A && git commit -qm base && base="$(git rev-parse HEAD)"

# check <name> <expected> : the change since $base is judged against the expectation, then the repo is reset to $base
check() {
  git add -A; git commit -qm c --allow-empty
  got="$(bash "$script" "$base" "$(git rev-parse HEAD)")"
  if [ "$got" = "$2" ]; then echo "ok    $1"; else echo "FAIL  $1 (got $got, want $2)"; fails=$((fails + 1)); fi
  git reset -q --hard "$base"
}

sed -i 's/"version": "0.2.0"/"version": "0.3.0"/' client/package.json
sed -i 's/version=0.3.0/version=0.4.0/' gradle.properties
echo 0.3.0 > infra/box/BOX_VERSION; echo n2 > documentation/release-notes/CLIENT.md; echo d2 > client/docs/T.md; echo p2 > PROGRESS.md
check "a release PR (versions, notes, docs) is version-only" true

sed -i 's/"version": "0.2.0"/"version": "0.3.0"/' client/package.json
echo c2 > client/src/a.ts
check "a version bump with a client source change is not" false

sed -i 's/"a": "1"/"a": "2"/' client/package.json
check "a dependency change in package.json is not" false

sed -i 's/"version": "0.2.0"/"version": "0.3.0"/; s/"a": "1"/"a": "2"/' client/package.json
check "a version bump together with a dependency change is not" false

echo d3 > modules/post/docs/T.md
check "a module docs change only is version-only" true

echo 'group=y' >> gradle.properties
check "another gradle.properties line is not" false

mkdir -p .github/workflows; echo w > .github/workflows/client-ci.yml
check "a workflow change is not" false

check "an empty diff is not" false

got="$(bash "$script" 0000000000000000000000000000000000000000 "$(git rev-parse HEAD)")"
[ "$got" = false ] && echo "ok    a new branch (all-zero base) runs everything" || { echo "FAIL  all-zero base (got $got)"; fails=$((fails + 1)); }
got="$(bash "$script" "" "$(git rev-parse HEAD)")"
[ "$got" = false ] && echo "ok    no base runs everything" || { echo "FAIL  no base (got $got)"; fails=$((fails + 1)); }
got="$(bash "$script" abcdef0 "$(git rev-parse HEAD)")"
[ "$got" = false ] && echo "ok    an unreadable base runs everything" || { echo "FAIL  unreadable base (got $got)"; fails=$((fails + 1)); }

[ $fails -eq 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
