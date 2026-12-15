#!/bin/sh
set -e

mkdir -p /app/data

echo "[408Lab] Syncing SQLite schema (${DATABASE_URL})..."
node ./node_modules/prisma/build/index.js db push --skip-generate --accept-data-loss

echo "[408Lab] Starting server on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}..."
exec node server.js
