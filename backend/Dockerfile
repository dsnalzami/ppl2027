# ---- Stage 1: build ----
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# tsconfig.json HARUS sudah ada SEBELUM `prisma generate` dijalankan di
# bawah: generator "prisma-client" membaca tsconfig.json proyek untuk
# menentukan konvensi path import (dengan atau tanpa ekstensi file)
# yang dipakai di kode yang dihasilkannya. Tanpa tsconfig.json hadir di
# titik ini, generator jatuh ke default yang TIDAK cocok dengan cara
# tsc (di bawah) mengompilasinya -- menghasilkan require() literal
# "./internal/class.ts" yang tidak ada di dist/ setelah dikompilasi.
# Ketahuan lewat docker compose up yang sesungguhnya (lihat
# docs/tutorial/07-containerization-docker.md).
COPY tsconfig.json tsconfig.build.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./

# DATABASE_URL dummy HANYA dipakai supaya `prisma generate` bisa
# mem-parsing konfigurasi (prisma.config.ts mewajibkan nilai ini bisa
# di-resolve, bahkan untuk `generate` yang sama sekali tidak
# menyambung ke database manapun). Nilai SUNGGUHAN untuk runtime
# diberikan lewat docker-compose.yml (environment:), BUKAN dari sini.
ENV DATABASE_URL="mysql://user:pass@localhost:3306/dummy"
RUN npx prisma generate

COPY src ./src
RUN npx tsc -p tsconfig.build.json

# ---- Stage 2: runtime ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
# Disalin dari stage BUILDER (bukan dari host) supaya
# src/generated/prisma (client hasil `prisma generate` di dalam
# container) ikut terbawa -- .dockerignore mengecualikan
# src/generated dari context build host, tapi itu tidak berlaku untuk
# copy antar-stage seperti ini. Dibutuhkan karena prisma/seed.ts
# (dijalankan lewat tsx di bawah, bukan dari dist/ hasil kompilasi)
# meng-import "../src/lib/prisma". Lihat Bagian 5.3 di
# docs/tutorial/09-fitur-tambah-ruang-dan-seed.md untuk penjelasan
# lengkap trade-off-nya. BELUM diverifikasi lewat docker compose build
# sungguhan.
COPY --from=builder /app/src ./src
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
