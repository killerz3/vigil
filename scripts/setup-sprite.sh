#!/usr/bin/env bash
set -euo pipefail

# Run inside your Fly.io Sprite to build Vigil and register it as a Sprite HTTP service.
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

echo "==> Installing dev dependencies & building Vigil..."
npm install
npm run build
chmod +x "$REPO_DIR/bin/vigil.mjs"
npm link

echo "==> Checking discovered Fly.io Sprites Connectors..."
vigil connectors

if command -v sprite-env >/dev/null 2>&1; then
  echo "==> Registering Vigil HTTP service on port 3000..."
  sprite-env services create vigil \
    --cmd "$(command -v node)" \
    --args "--no-warnings=ExperimentalWarning,$REPO_DIR/dist/src/cli.js,serve,--port,3000,--host,0.0.0.0" \
    --http-port 3000 || echo "Note: service 'vigil' may already exist; restart via sprite-env if needed."
else
  echo "sprite-env not found (running outside a Fly.io Sprite)."
  echo "Start locally with: vigil serve --port 3000 --seed"
fi

echo ""
echo "==> Next step (from your local machine with flyctl):"
echo "    Register ONE scheduled automation to wake this Sprite every 5 minutes and drain Vigil's queue:"
echo "    fly sprites automations create vigil-tick --sprite <your-sprite-name> --cron '*/5 * * * *' --exec 'vigil tick'"
