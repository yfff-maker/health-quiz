#!/bin/sh
set -e

echo "Applying Prisma migrations..."
node ./node_modules/prisma/build/index.js migrate deploy

echo "Seeding deterministic reviewer sessions..."
node ./prisma/seed.cjs

echo "Starting Next.js standalone server..."
exec node server.js
