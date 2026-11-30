#!/usr/bin/env bash
set -euo pipefail

# Use npm for registry resolution on Vercel. pnpm metadata requests currently fail
# in this build environment with ERR_INVALID_THIS, even though CI succeeds.
npm install --no-audit --no-fund
npm install --prefix packages/mcp-client --no-audit --no-fund
npm install --prefix servers/opscontext-mcp-server --no-audit --no-fund
npm install --prefix apps/mcp-host --no-audit --no-fund

# Keep pnpm available for the repository's workspace build scripts.
corepack enable
corepack prepare pnpm@10.34.9 --activate
