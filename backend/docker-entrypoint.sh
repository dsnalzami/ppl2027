#!/bin/sh
set -e

echo "Menjalankan migrasi Prisma (migrate deploy)..."
npx prisma migrate deploy

echo "Menjalankan seed data awal (idempoten, aman diulang setiap start)..."
npx prisma db seed

echo "Menjalankan server..."
exec node dist/server.js
