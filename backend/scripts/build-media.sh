#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
out="$project_root/dist/media-worker"
mkdir -p "$out"
cat "$project_root/worker/catalog-auth.js" "$project_root/worker/catalog-http.js" "$project_root/worker/catalog-media.js" "$project_root/worker/media-index.js" > "$out/index.js"
