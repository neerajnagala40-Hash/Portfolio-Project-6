#!/usr/bin/env bash
# Deploys the latest commit of the current branch on the EC2 box.
# Run on the server:  cd ~/tripweave && ./deploy/deploy.sh
# Stops at the first failing step (set -e), so a failed install never
# reloads a half-updated app.
set -euo pipefail

cd "$(dirname "$0")/.."
echo "== Pulling"
git pull --ff-only

echo "== Installing server dependencies (production only)"
cd server
npm ci --omit=dev

echo "== Pure-logic tests"
# The unit tests need no database; devDependencies aren't needed for them
# (node:test is built in).
npm run test:unit

echo "== Reloading"
cd ..
pm2 reload deploy/ecosystem.config.cjs --update-env

echo "== Health check"
sleep 3
curl --fail --silent --show-error http://127.0.0.1:4000/healthz
echo
echo "Deployed $(git rev-parse --short HEAD)"
