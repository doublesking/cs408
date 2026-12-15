#!/bin/sh
set -e

mkdir -p /app/data

echo "[408Lab] Ensuring SQLite schema (${DATABASE_URL})..."
node ./scripts/init-db.mjs

echo "[408Lab] Starting server on ${HOSTNAME:-0.0.0.0}:${PORT:-3000}..."
exec node server.js
