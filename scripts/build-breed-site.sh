#!/usr/bin/env bash
# Builds the static breeding site into _site/: the page and only the files it loads.
# No server is needed to host the result; any static host will do.
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:-_site}"
rm -rf "$out"
mkdir -p "$out/games" "$out/lib" "$out/shared" "$out/src/engine"
cp public/breed.html "$out/index.html"
cp -r public/breed public/fonts "$out/"
cp -r public/games/joust-art public/games/joust-live "$out/games/"
cp public/games/joust.*.js "$out/games/"
cp public/lib/*.js "$out/lib/"
cp public/shared/*.js "$out/shared/"
# The shared rules import the seeded random numbers from outside public/.
cp src/engine/rng.js "$out/src/engine/"
# Tell GitHub Pages to serve the files as they are and which domain this is.
touch "$out/.nojekyll"
echo "${BREED_DOMAIN:-tinder.gerechtevenredig.nl}" > "$out/CNAME"
