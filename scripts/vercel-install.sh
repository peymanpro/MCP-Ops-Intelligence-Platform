#!/usr/bin/env bash
set -euo pipefail

# npm's registry client is stable in the Vercel build runtime, while pnpm's
# metadata requests currently fail there with ERR_INVALID_THIS.
npm install --no-audit --no-fund
npm install --prefix packages/mcp-client --no-audit --no-fund
npm install --prefix servers/opscontext-mcp-server --no-audit --no-fund
npm install --prefix apps/mcp-host --no-audit --no-fund
npm install --prefix apps/dashboard --no-audit --no-fund

corepack enable
corepack prepare pnpm@10.34.9 --activate
