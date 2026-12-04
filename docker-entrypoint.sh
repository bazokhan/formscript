#!/bin/sh
# The commit this container was deployed from, written at start.
#
# The site is a static build served by nginx, so nothing in the image said which
# commit it came from. Reading the deployment's commit here means the answer
# comes from the deployment that started this container, and a cached build
# layer cannot leave an old value behind. When the deployment does not set a
# commit, no file is written rather than a guess.
set -eu
F=/usr/share/nginx/html/commit.txt
if printf '%s' "${SOURCE_COMMIT:-}" | grep -Eq '^[0-9a-f]{7,40}$'; then
  printf '%s\n' "$SOURCE_COMMIT" > "$F"
fi
