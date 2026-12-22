#!/bin/sh
set -e

echo "Applying Prisma migrations..."
npx prisma migrate deploy

echo "Seeding deterministic reviewer sessions..."
npx tsx prisma/seed.ts

echo "Starting Next.js standalone server..."
exec node server.js
