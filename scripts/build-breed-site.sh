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
# The shared rules import the seeded random numbers from outside public/, one
# level above the site root. Bring the file inside and point the imports at it,
# so the site also works from a subfolder such as user.github.io/repo/.
cp src/engine/rng.js "$out/src/engine/"
grep -rl "'../../src/engine/rng.js'" "$out" --include='*.js' |
  xargs sed -i "s#'../../src/engine/rng.js'#'../src/engine/rng.js'#g"
# Tell GitHub Pages to serve the files as they are.
touch "$out/.nojekyll"
# Optional custom domain: BREED_DOMAIN=example.org scripts/build-breed-site.sh
if [ -n "${BREED_DOMAIN:-}" ]; then echo "$BREED_DOMAIN" > "$out/CNAME"; fi
