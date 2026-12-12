#!/usr/bin/env bash
#
# Model-checks the submission protocol in specs/submission with TLC.
#
# Three runs, and the second and third are the point: the two broken
# configurations must be rejected, because a model that passes with the
# deduplication or the version precondition removed proves nothing about
# either. The script fails if the protocol is violated, or if a broken variant
# is accepted.
set -euo pipefail

TLA2TOOLS_VERSION="1.7.4"
TLA2TOOLS_SHA256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"
CACHE_DIR="${TLA2TOOLS_DIR:-$HOME/.cache/formscript/tla2tools}"
JAR="$CACHE_DIR/tla2tools-$TLA2TOOLS_VERSION.jar"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

mkdir -p "$CACHE_DIR"
if [ ! -f "$JAR" ]; then
  echo "downloading tla2tools v$TLA2TOOLS_VERSION"
  curl -fsSL -o "$JAR.part" \
    "https://github.com/tlaplus/tlaplus/releases/download/v$TLA2TOOLS_VERSION/tla2tools.jar"
  mv "$JAR.part" "$JAR"
fi
echo "$TLA2TOOLS_SHA256  $JAR" | sha256sum -c - > /dev/null

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cd "$ROOT/specs/submission"

run() {
  local config="$1"
  local log="$WORK/$config.log"
  set +e
  java -cp "$JAR" tlc2.TLC -config "$config.cfg" MC.tla > "$log" 2>&1
  local status=$?
  set -e
  echo "--- $config: exit $status"
  grep -E 'No error|violated|Deadlock' "$log" | head -3 || true
  return "$status"
}

expect_clean() {
  local config="$1"
  if run "$config"; then
    echo "ok: $config passes"
  else
    echo "FAIL: $config was expected to pass and did not" >&2
    exit 1
  fi
}

expect_violation() {
  local config="$1"
  local invariant="$2"
  run "$config" || true
  if grep -q "$invariant is violated" "$WORK/$config.log"; then
    echo "ok: $config is rejected, as it must be ($invariant)"
  else
    echo "FAIL: $config was expected to violate $invariant and did not" >&2
    exit 1
  fi
}

expect_clean MC
expect_violation MCNoDedupe NoDoubleSubmit
expect_violation MCNoVersion NoLostUpdate
echo "the submission protocol model-checks, and the model bites"
