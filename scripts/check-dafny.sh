#!/usr/bin/env bash
#
# Machine-checks the core semantics in specs/core with Dafny.
#
# Two things are checked, and the second is the point of the first: the proofs
# verify, and no proof is bought with an unproved escape. A file that declares an
# `assume` statement, an `axiom`, or a proof switched off with `{:verify false}`
# fails the build even if Dafny reports success, because that would be a claim
# dressed as a proof.
set -euo pipefail

DAFNY_VERSION="4.11.0"
DAFNY_SHA256="a46a9ff7cdd720f7955854c78e95df13f4cfe6b80691b05f8654fe19e8267179"
CACHE_DIR="${DAFNY_DIR:-$HOME/.cache/formscript/dafny}"
BIN="$CACHE_DIR/dafny-$DAFNY_VERSION/dafny/dafny"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -x "$BIN" ]; then
  mkdir -p "$CACHE_DIR"
  echo "downloading Dafny $DAFNY_VERSION"
  curl -fsSL -o "$CACHE_DIR/dafny.zip" \
    "https://github.com/dafny-lang/dafny/releases/download/v$DAFNY_VERSION/dafny-$DAFNY_VERSION-x64-ubuntu-22.04.zip"
  echo "$DAFNY_SHA256  $CACHE_DIR/dafny.zip" | sha256sum -c - > /dev/null
  unzip -q -o "$CACHE_DIR/dafny.zip" -d "$CACHE_DIR/dafny-$DAFNY_VERSION"
fi

for file in "$ROOT"/specs/core/*.dfy; do
  if sed 's|//.*||' "$file" | grep -nE '\bassume\b|\baxiom\b|\{:verify false\}'; then
    echo "FAIL: $(basename "$file") contains an unproved escape" >&2
    exit 1
  fi
done

if [ ! -x "$BIN" ]; then
  # The archive's layout is not part of its contract; find the binary it shipped.
  BIN="$(find "$CACHE_DIR/dafny-$DAFNY_VERSION" -maxdepth 3 -type f -name dafny -perm -u+x | head -1)"
fi

"$BIN" verify "$ROOT"/specs/core/*.dfy
echo "the core semantics verify, and nothing in them is assumed"
