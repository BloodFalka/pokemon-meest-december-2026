#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cat "$project_root/worker/limits.js" "$project_root/worker/catalog-auth.js" "$project_root/worker/catalog-http.js" "$project_root/worker/catalog-media.js" "$project_root/worker/catalog-prices.js" "$project_root/worker/catalog-search.js" "$project_root/worker/exchange-rates.js" "$project_root/worker/catalog.js" "$project_root/worker/collection-history.js" "$project_root/worker/accounts.js" "$project_root/worker/naruto-media-signatures.js" "$project_root/worker/naruto.js" "$project_root/worker/account-scan.js" "$project_root/worker/migration-snapshot.js" > "$dist_root/server/index.js"
sed "1d" "$project_root/worker/index.js" >> "$dist_root/server/index.js"
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"
cp -R "$project_root/drizzle" "$dist_root/drizzle"

echo "Built $dist_root"
