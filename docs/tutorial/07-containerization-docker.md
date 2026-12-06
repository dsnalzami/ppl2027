# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 7: Containerization Penuh (Backend + Frontend + MySQL)

> Dokumen ini melanjutkan `06-testing.md`. Pastikan Sprint 1-3 dan Testing Lebih Dalam sudah terverifikasi (48 unit test + 4 integration test lulus) sebelum lanjut ke bagian ini.

---

## 0. Catatan Verifikasi

**STATUS: SELESAI DAN TERVERIFIKASI NYATA** (7 Desember 2026). `docker compose build` dan `docker compose up` berhasil untuk ketiga service (mysql, backend, frontend). Validasi manual lewat browser terhadap `http://localhost:5173` berhasil untuk alur reservasi end-to-end.

Bagian ini awalnya ditulis prospektif seperti Bagian 1-6 sebelumnya, dan proses verifikasinya mengikuti pola yang sama persis seperti `06-testing.md`: **EMPAT bug nyata** ditemukan secara BERURUTAN, masing-masing hanya ketahuan setelah benar-benar menjalankan `docker compose up --build` atau memakai aplikasinya lewat browser sungguhan, bukan dari membaca kode. Riwayat lengkapnya didokumentasikan di Bagian 3.11-3.15 dan Bagian 6 -- sengaja TIDAK dirapikan jadi seolah-olah langsung benar sejak awal. Satu dari empat bug itu (Bagian 3.15, bug zona waktu WIB) tidak ada hubungannya sama sekali dengan Docker atau TypeScript -- bug itu SUDAH ADA sejak fitur reservasi pertama kali ditulis di Sprint 2, cuma selama ini tidak kelihatan karena kebetulan Mac Anda ber-timezone WIB; containerization yang akhirnya menyingkapnya, karena image Docker (`node:24-alpine`) default ber-timezone UTC.

---

## 1. Temuan: `npm run build` Backend Sudah Rusak Sejak Awal (Ditemukan dan Diverifikasi Sebelum Docker Ditulis)

Sebelum menulis Dockerfile, perlu dipastikan dulu bahwa `npm run build` (yang akan dipanggil DI DALAM image Docker) benar-benar bisa menghasilkan `dist/`. Ternyata **tidak bisa**, dan ini bukan bug baru dari containerization -- ini bug yang SUDAH ADA sejak `backend/tsconfig.json` pertama kali ditulis di Sprint 1, cuma belum pernah ketahuan karena:

- `npm run dev` memakai `tsx watch` (bukan `tsc`), yang mengompilasi on-the-fly per file dan tidak menegakkan aturan `rootDir` dengan ketat.
- `npm test` memakai `ts-jest`, yang juga mengompilasi per file sesuai kebutuhan modul yang diimpor, bukan lewat satu proyek `tsc` utuh.
- Tidak ada satu pun langkah di Sprint 1-3 atau Testing Lebih Dalam yang benar-benar memanggil `npm run build` (plain `tsc`) sampai sekarang.

**Penyebab**: `backend/tsconfig.json` punya `"rootDir": "src"` TAPI `"include": ["src", "tests"]` -- folder `tests/` ada DI LUAR `rootDir`. `tsc` murni menegakkan aturan ini dengan tegas dan menolak compile.

**Cara verifikasi** (dilakukan tanpa menyentuh Mac Anda sama sekali): kode `backend/` disalin ke lingkungan Node terpisah (bukan sandbox Claude Desktop, bukan Mac Anda -- environment Node generik di sisi Claude), dijalankan `npx tsc --noEmit` apa adanya, dan errornya persis seperti dugaan:

```
error TS6059: File '.../tests/auth.test.ts' is not under 'rootDir' '.../src'.
  'rootDir' is expected to contain all source files.
  The file is in the program because:
    Matched by include pattern 'tests' in '.../tsconfig.json'
```

(6 error serupa, satu per file test.)

**Perbaikan**: file konfigurasi build terpisah yang HANYA mencakup `src/` (dipakai build/Docker), tanpa mengubah `tsconfig.json` yang asli (yang tetap mencakup `tests/` untuk kebutuhan editor dan `ts-jest`).

**backend/tsconfig.build.json (baru):**

```json
{
  "extends": "./tsconfig.json",
  "include": ["src"]
}
```

**Ubah script `build` di `backend/package.json`, dari:**

```json
    "build": "tsc",
```

**menjadi:**

```json
    "build": "tsc -p tsconfig.build.json",
```

**Verifikasi ulang** (di lingkungan Node yang sama, dengan Prisma Client ASLI diganti stub sementara karena `prisma generate` sungguhan butuh mengunduh engine dari `binaries.prisma.sh` yang diblokir jaringan sandbox): dengan `tsconfig.build.json`, error `TS6059` (rootDir) **hilang total**. Sisa error yang muncul murni karena stub Prisma Client yang kasar (bukan client asli), BUKAN masalah konfigurasi baru. Ini cukup untuk memastikan perbaikan `rootDir`-nya sendiri benar; kompilasi penuh dengan Prisma Client ASLI tetap perlu Anda konfirmasi di Mac (Bagian 6).

---

## 2. Keputusan Desain

### 2.1 `prisma` Dipindah dari `devDependencies` ke `dependencies`

Di dalam container, saat start pertama kali perlu menjalankan `prisma migrate deploy` supaya skema diterapkan otomatis ke database (menggantikan langkah manual yang selama ini Anda lakukan sendiri lewat terminal). Image produksi (`npm ci --omit=dev`) tidak menginstal `devDependencies`, padahal `prisma` (CLI) saat ini ada di `devDependencies`. Dipindah ke `dependencies` supaya CLI tetap tersedia di image produksi untuk menjalankan migrasi saat container start.

### 2.2 Migrasi Otomatis Lewat Entrypoint Script, Bukan Langkah Manual

Selama ini Anda menjalankan `npx prisma migrate deploy` secara manual (lihat Bagian 5 di `06-testing.md` untuk database test). Untuk container backend, ini diotomatiskan lewat `docker-entrypoint.sh`: setiap kali container backend start, migrasi diterapkan dulu, baru server dijalankan. Ini pola standar untuk deployment berbasis container (migrasi mengikuti siklus hidup container, bukan langkah terpisah yang mudah terlupa).

### 2.3 `DATABASE_URL` Berubah Host dari `localhost` ke `mysql` (Gotcha Klasik Containerization)

Ini detail PALING PENTING dan paling gampang terlewat. Selama ini `backend/.env` Anda berisi:

```
DATABASE_URL="mysql://app_user:app_password_dev@localhost:3306/reservasi_ruang?allowPublicKeyRetrieval=true"
```

`localhost` di sini artinya "mesin yang sama" -- itu benar selama backend jalan lewat `npm run dev` langsung di Mac Anda (di luar container), karena MySQL juga bisa diakses dari Mac Anda lewat port yang di-publish (`3306:3306`). **TAPI begitu backend juga dijalankan DI DALAM container-nya sendiri, `localhost` di dalam container backend berarti container backend itu sendiri, BUKAN container MySQL** -- dua container berbeda, masing-masing adalah "mesin" terpisah dari sudut pandang jaringan, walau berjalan di komputer fisik yang sama.

Docker Compose menyediakan jaringan internal di mana setiap service bisa saling memanggil lewat NAMA SERVICE-nya (persis seperti nama host DNS). Karena itu, untuk container backend, `DATABASE_URL`-nya harus memakai `mysql` (nama service di `docker-compose.yml`), bukan `localhost`:

```
DATABASE_URL="mysql://app_user:app_password_dev@mysql:3306/reservasi_ruang?allowPublicKeyRetrieval=true"
```

Nilai ini TIDAK ditaruh di `.env` (yang tetap dipakai untuk `npm run dev` biasa di luar container), melainkan disuntikkan lewat `environment:` di `docker-compose.yml` khusus untuk service `backend` -- supaya kedua cara menjalankan proyek (native `npm run dev` vs penuh lewat Docker) tetap bisa jalan tanpa saling mengganggu konfigurasi satu sama lain.

### 2.4 Frontend Tidak Perlu Reverse Proxy

Alternatif yang lebih rumit adalah membuat nginx di container frontend meneruskan (reverse proxy) permintaan `/api/*` ke container backend, supaya frontend tidak perlu tahu alamat backend sama sekali. Ini SENGAJA TIDAK dipakai di sini, demi kesederhanaan: `frontend/src/lib/api.ts` sudah memakai `http://localhost:3000` sebagai default (`VITE_API_BASE_URL || "http://localhost:3000"`), dan karena port `3000` container backend tetap di-*publish* ke host (`3000:3000`), **browser Anda** (yang berjalan di Mac, bukan di dalam container) tetap bisa memanggil `http://localhost:3000` langsung tanpa perubahan kode sama sekali. Reverse proxy baru diperlukan kalau nanti proyek ini di-deploy ke server sungguhan dengan domain publik (dibahas di `08-deployment.md`), bukan untuk kebutuhan containerization lokal ini.

### 2.5 Frontend: nginx dengan SPA Fallback

Build produksi Vite (`npm run build`) menghasilkan file statis (`dist/`). Ini disajikan lewat nginx (bukan `vite preview`, yang tidak dirancang untuk produksi). React Router memakai client-side routing, jadi nginx perlu dikonfigurasi supaya route seperti `/reservasi-saya` yang di-refresh langsung di browser tetap menyajikan `index.html` (bukan 404), lewat `try_files $uri $uri/ /index.html;`.

### 2.6 `.dockerignore` dan Urutan `COPY` di Backend

`prisma generate` menghasilkan kode ke `src/generated/prisma` (lihat `prisma.config.ts`: `output = "../src/generated/prisma"`). Supaya hasil generate DI DALAM image Docker tidak tertimpa oleh file `src/generated/prisma` yang mungkin ada di Mac Anda (hasil generate lokal, bisa jadi versi berbeda), `backend/.dockerignore` mengecualikan `src/generated` dari proses `COPY`. Urutan di Dockerfile juga sengaja: `prisma generate` dijalankan SEBELUM `COPY src ./src`, supaya hasil generate di dalam image tidak ketimpa.

---

## 3. Implementasi

### 3.1 Backend: `tsconfig.build.json` dan `package.json`

Sudah ditulis lengkap di Bagian 1.

### 3.2 Backend: `.dockerignore`

**backend/.dockerignore (baru):**

```
node_modules
dist
tests
.env
.env.test
src/generated
npm-debug.log
*.tar.gz
```

### 3.3 Backend: `docker-entrypoint.sh`

**backend/docker-entrypoint.sh (baru):**

```sh
#!/bin/sh
set -e

echo "Menjalankan migrasi Prisma (migrate deploy)..."
npx prisma migrate deploy

echo "Menjalankan server..."
exec node dist/server.js
```

### 3.4 Backend: `Dockerfile`

**backend/Dockerfile (baru):**

```dockerfile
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
# Ketahuan lewat docker compose up yang sesungguhnya (lihat Bagian 3.13).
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
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
```

### 3.5 Frontend: `.dockerignore`

**frontend/.dockerignore (baru):**

```
node_modules
dist
```

### 3.6 Frontend: `nginx.conf`

**frontend/nginx.conf (baru):**

```nginx
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### 3.7 Frontend: `Dockerfile`

**frontend/Dockerfile (baru):**

```dockerfile
# ---- Stage 1: build ----
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---- Stage 2: runtime ----
FROM nginx:alpine AS runtime
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

### 3.8 `docker-compose.yml` (Diperluas)

**docker-compose.yml (root proyek, full replace):**

```yaml
services:
  mysql:
    image: mysql:8.0
    container_name: reservasi-ruang-mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: root_password_dev
      MYSQL_DATABASE: reservasi_ruang
      MYSQL_USER: app_user
      MYSQL_PASSWORD: app_password_dev
    ports:
      - "3306:3306"
    volumes:
      - mysql_data:/var/lib/mysql
      - ./mysql-init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-u", "root", "-proot_password_dev"]
      interval: 5s
      timeout: 5s
      retries: 10

  backend:
    build:
      context: ./backend
    container_name: reservasi-ruang-backend
    restart: unless-stopped
    environment:
      # Host "mysql" (nama service di file ini), BUKAN "localhost" --
      # lihat Bagian 2.3 di docs/tutorial/07-containerization-docker.md
      # untuk penjelasan kenapa ini WAJIB berbeda dari backend/.env.
      DATABASE_URL: "mysql://app_user:app_password_dev@mysql:3306/reservasi_ruang?allowPublicKeyRetrieval=true"
      JWT_SECRET: "ganti-dengan-string-acak-yang-panjang-untuk-produksi"
      PORT: "3000"
    ports:
      - "3000:3000"
    depends_on:
      mysql:
        condition: service_healthy

  frontend:
    build:
      context: ./frontend
    container_name: reservasi-ruang-frontend
    restart: unless-stopped
    ports:
      - "5173:80"
    depends_on:
      - backend

volumes:
  mysql_data:
```

### 3.9 Backend: `package.json` (`"type": "commonjs"`)

Ditambahkan SETELAH ditemukan Bug #1 (Bagian 3.11) -- lihat penjelasan akar masalahnya di sana. Baris baru ditambahkan tepat sebelum `"scripts"`:

```json
{
  "name": "reservasi-ruang-backend",
  "version": "1.0.0",
  "private": true,
  "type": "commonjs",
  "scripts": {
```

### 3.10 Backend: `prisma/schema.prisma` (`moduleFormat`)

Ditambahkan SETELAH ditemukan Bug #2 (Bagian 3.12) -- lihat penjelasan akar masalahnya di sana:

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "cjs"
}
```

Mengubah generator config berarti kode `backend/src/generated/prisma/*` harus di-generate ULANG (`npx prisma generate`, dijalankan native di Mac, di luar Docker) supaya kode yang dipakai `npm run dev`/`npm test` sehari-hari tetap konsisten dengan yang akan dibangun ulang di dalam image Docker. Setelah regenerate, `npm test` (48/48) dan `npm run test:integration` (4/4) dikonfirmasi tetap lulus -- perubahan generator config ini tidak mengubah perilaku fungsional Prisma Client, hanya format modul (CJS vs ESM) kode yang dihasilkannya.

### 3.11 Bug #1: `ReferenceError: exports is not defined in ES module scope`

Percobaan pertama `docker compose up --build` (lihat Bagian 6 untuk urutan lengkapnya): migrasi Prisma (`migrate deploy`) BERHASIL -- membuktikan perbaikan `DATABASE_URL` host `mysql` (Bagian 2.3) sudah benar -- tapi server langsung crash begitu `node dist/server.js` dijalankan:

```
ReferenceError: exports is not defined in ES module scope
    at dist/generated/prisma/client.js:38
```

**Analisis [Medium confidence, karena menyangkut perilaku deteksi-format-modul Node.js yang tidak diverifikasi lewat instrumentasi langsung]:** ketika sebuah file `.js` tidak punya `package.json` terdekat yang menyatakan `"type"` secara eksplisit, Node 22+ memakai heuristik deteksi-sintaks untuk menebak apakah file itu CommonJS atau ESM. Pada file kompleks hasil generate Prisma, heuristik ini bisa salah tebak.

**Perbaikan:** tambahkan `"type": "commonjs"` secara eksplisit di `backend/package.json` (Bagian 3.9), supaya tidak ada ambiguitas sama sekali bagi Node untuk ditebak.

### 3.12 Bug #2: `SyntaxError: Cannot use 'import.meta' outside a module`

Setelah Bug #1 "diperbaiki", `docker compose up --build` lagi -- error BERBEDA muncul di baris yang sama:

```
SyntaxError: Cannot use 'import.meta' outside a module
    at dist/generated/prisma/client.js:38
    globalThis['__dirname'] = path.dirname((0, node_url_1.fileURLToPath)(import.meta.url));
```

Ini membuktikan `"type": "commonjs"` di Bug #1 sebagian benar (ambiguitas format modul sudah hilang), tapi menyingkap akar masalah SESUNGGUHNYA: generator Prisma 7 `"prisma-client"` secara default memilih OUTPUT ESM (memakai `import.meta.url` untuk path file-nya sendiri), lepas dari `"type"` di `package.json` proyek yang memakainya. `tsc` dengan target CommonJS tidak bisa menerjemahkan `import.meta` ke sintaks CJS (tidak ada padanannya), jadi ia diteruskan apa adanya ke `dist/` -- menghasilkan kode hybrid yang rusak.

**Cara verifikasi akar masalah:** digrep langsung isi paket `prisma`/`@prisma/*` yang sudah terinstal (`grep -rln "moduleFormat" node_modules/prisma node_modules/@prisma/*`) untuk memastikan `moduleFormat` benar-benar opsi konfigurasi generator yang dikenali Prisma 7, bukan dugaan asal tebak.

**Perbaikan:** `moduleFormat = "cjs"` ditambahkan ke blok `generator client` di `schema.prisma` (Bagian 3.10), memaksa generator mengeluarkan kode CommonJS murni (tanpa `import.meta`).

### 3.13 Bug #3: `Cannot find module './internal/class.ts'`

Setelah Bug #2 diperbaiki dan `schema.prisma`/kode generated di-regenerate ulang (dikonfirmasi `npm test` 48/48 dan `npm run test:integration` 4/4 tetap lulus di Mac), `docker compose up --build` lagi -- error `import.meta` sudah HILANG (konfirmasi Bug #2 benar-benar teratasi), tapi error BARU muncul:

```
Error: Cannot find module './internal/class.ts'
Require stack:
- /app/dist/generated/prisma/client.js
```

`dist/generated/prisma/client.js` di dalam container berisi `require("./internal/class.ts")` literal dengan ekstensi `.ts` -- padahal `dist/` hanya berisi file `.js` hasil kompilasi, tidak ada `.ts` sama sekali.

**Cara verifikasi akar masalah** (tanpa menebak): kode `backend/src/generated/prisma` yang SUDAH BENAR di Mak Anda (hasil regenerate Bug #2, dengan `tsconfig.json` hadir di direktori saat `prisma generate` dijalankan) disalin ke lingkungan Node terpisah milik Claude, dikompilasi dengan `tsc` murni -- hasilnya BERSIH, `require("./internal/class")` TANPA ekstensi sama sekali. Ini membuktikan kode generated-nya sendiri sudah benar; masalahnya spesifik pada KONTEKS BUILD DOCKER.

**Akar masalah:** di `Dockerfile` (versi sebelumnya), `RUN npx prisma generate` dijalankan SEBELUM `COPY tsconfig.json tsconfig.build.json ./`. Generator `"prisma-client"` membaca `tsconfig.json` proyek untuk menentukan konvensi import path (dengan atau tanpa ekstensi) yang dipakai kode yang dihasilkannya. Di dalam Docker, saat `prisma generate` dijalankan, `tsconfig.json` BELUM ada di direktori kerja (baru di-`COPY` setelahnya) -- generator jatuh ke konvensi default yang BERBEDA dari yang dipakai saat dijalankan native di Mac (yang `tsconfig.json`-nya selalu sudah ada).

**Perbaikan:** urutan `COPY` di `Dockerfile` ditukar -- `COPY tsconfig.json tsconfig.build.json ./` dipindah ke SEBELUM `COPY prisma ./prisma` dan `RUN npx prisma generate` (lihat kode final Bagian 3.4).

### 3.14 Catatan: Satu Galat yang Diagnosisnya BUKAN Bug Kode

Di antara Bug #2 dan Bug #3, `npm run test:integration` sempat dilaporkan gagal total untuk ketiga test suite dengan `Exceeded timeout of 20000 ms for a hook` dan `pool failed to retrieve a connection from pool`. Ini SEMPAT terlihat seperti bug baru, tapi lewat dua pertanyaan klarifikasi langsung (apakah container MySQL sedang berjalan, apakah `npm test` unit lulus sebelumnya) terungkap penyebabnya: container `mysql` sudah dimatikan (`docker compose down` sebelumnya) saat `npm run test:integration` dijalankan -- bukan bug, murni masalah urutan menjalankan perintah. Setelah `docker compose up -d mysql` dipastikan `healthy` lebih dulu, `npm run test:integration` lulus 4/4 seperti seharusnya. Dicatat di sini supaya jelas: bukan semua galat yang muncul selama proses ini adalah bug kode -- membedakan keduanya butuh diagnosis, bukan asumsi.

### 3.15 Bug #4: Zona Waktu WIB Keliru Jadi UTC di Dalam Container (Ditemukan Lewat Browser, BUKAN Lewat `docker compose up`)

Berbeda dari Bug #1-3, bug ini TIDAK muncul saat `docker compose build`/`up` -- container berhasil menyala sepenuhnya (Bug #3 sudah teratasi). Bug ini baru ketahuan saat Pak Farrikh memakai aplikasinya SUNGGUHAN lewat browser di `http://localhost:5173`: mengajukan reservasi dengan jam mulai 04:30, tapi yang tampil di daftar reservasi adalah 11:30 -- selisih tepat +7 jam.

**Lokasi:** `backend/src/controllers/reservasi.controller.ts`, fungsi `createReservasi`:

```ts
const jamMulaiParsed = new Date(`${tanggal}T${jamMulai}:00`);
const jamSelesaiParsed = new Date(`${tanggal}T${jamSelesai}:00`);
```

**Akar masalah:** string tanggal-jam TANPA offset zona waktu (`"2026-12-07T04:30:00"`) menurut spesifikasi JavaScript ditafsirkan sebagai waktu LOKAL PROSES yang menjalankannya -- bukan UTC dan bukan WIB secara otomatis. Di Mac (native dev), timezone sistemnya kebetulan WIB, jadi `04:30` selalu ditafsirkan benar sebagai 04:30 WIB -- bug ini SUDAH ADA sejak kode ini ditulis di Sprint 2, hanya tidak pernah kelihatan. Di dalam container `node:24-alpine`, tidak ada `TZ` yang di-set di `Dockerfile` maupun `docker-compose.yml`, jadi timezone default container adalah UTC -- `04:30` ditafsirkan sebagai 04:30 UTC, tersimpan sebagai `...T04:30:00.000Z`, lalu ditampilkan frontend (yang memakai timezone browser, WIB) sebagai `04:30 + 7 jam = 11:30`.

**Cara verifikasi akar masalah** (bukan dugaan): disimulasikan langsung lewat Node dengan `process.env.TZ` di-set ke `UTC` vs `Asia/Jakarta` meniru dua kondisi (native Mac vs container), hasilnya cocok persis dengan laporan: input 04:30 -> tersimpan sebagai `04:30:00.000Z` di bawah `TZ=UTC` -> tampil 11:30 WIB di frontend. Scope diperiksa lewat `grep` ke seluruh `backend/src`: hanya dua baris ini yang membangun `Date` dari tanggal+jam string gabungan tanpa offset.

**Perbaikan:** sisipkan offset eksplisit `+07:00` (WIB) saat membangun `Date`, supaya parsing-nya deterministik lepas dari timezone environment server (Mac, Docker, atau cloud manapun nanti) -- bukan menambal lewat `TZ` environment variable (yang menambal gejala, bukan akar masalah, dan tetap rapuh kalau suatu saat dideploy ke host lain):

```ts
  const jamMulaiParsed = new Date(`${tanggal}T${jamMulai}:00+07:00`);
  const jamSelesaiParsed = new Date(`${tanggal}T${jamSelesai}:00+07:00`);
```

Diverifikasi BENAR lewat penggunaan nyata: Pak Farrikh mengajukan reservasi jam 05:00, dan yang tampil di aplikasi juga jam 05:00 (7 Desember 2026).

**Catatan terkait, BELUM diperbaiki (disengaja, di luar scope bug ini):** validasi "tanggal sudah lewat" di fungsi yang sama (`hariIni = new Date(); hariIni.setHours(0,0,0,0)` dibandingkan `tanggalParsed`) memiliki kerapuhan serupa secara prinsip (bergantung diam-diam pada timezone proses server), tapi lewat mekanisme yang berbeda. Saat ini kebetulan tidak salah karena container memakai UTC dan tanggal-saja (`new Date("YYYY-MM-DD")`) juga selalu di-parse sebagai UTC oleh spesifikasi JavaScript, jadi keduanya kebetulan konsisten satu sama lain. Ditandai untuk didiskusikan terpisah, bukan diperbaiki diam-diam di luar scope yang disetujui.


---

## 4. Yang SENGAJA Tidak Diubah

- `backend/.env` tetap apa adanya (`localhost`) -- masih dipakai untuk `npm run dev` biasa di luar Docker. Dua cara menjalankan proyek (native vs penuh Docker) hidup berdampingan tanpa saling mengubah konfigurasi.
- `frontend/src/lib/api.ts` tidak diubah sama sekali (lihat Bagian 2.4).
- `backend/tsconfig.json` (yang asli, dengan `tests` di `include`) tidak diubah -- tetap dipakai editor dan `ts-jest`. Hanya ditambah `tsconfig.build.json` sebagai file terpisah.
- `mysql-init/01-grants.sql` tidak berubah -- grants yang sudah ada tetap cukup untuk service backend baru (sama-sama pakai `app_user`).

---

## 5. Cara Menjalankan di Komputer Anda

1. Matikan dulu proses `npm run dev` backend/frontend yang mungkin masih berjalan di terminal (supaya port 3000/5173 tidak bentrok dengan container).
2. Dari root folder proyek:
   ```bash
   docker compose build
   ```
   Perhatikan baik-baik log build backend -- ini titik paling mungkin gagal pertama kali (lihat Bagian 6 soal ekspektasi iterasi).
3. Kalau build sukses:
   ```bash
   docker compose up
   ```
4. Tunggu sampai backend selesai `migrate deploy` dan log menunjukkan server berjalan.
5. Buka `http://localhost:5173` di browser sungguhan (Claude in Chrome atau Chrome Anda langsung) -- coba alur yang SAMA seperti validasi manual Sprint 1-3 (register, login, reservasi, approve, check-in) untuk memastikan seluruh stack yang di-container-kan benar-benar berfungsi, bukan cuma "container-nya nyala".
6. `docker compose down` untuk mematikan semuanya; data MySQL tetap ada di volume `mysql_data` (tidak hilang).

---

## 6. Hasil Verifikasi Nyata (7 Desember 2026)

Dijalankan langsung di Mac Pak Farrikh, bukan di sandbox. Urutan sebenarnya (4 bug ditemukan berurutan, bukan sekali jalan mulus -- pola yang sama seperti `06-testing.md`):

1. **Percobaan 1** -- `docker compose up --build`. Migrasi Prisma (`migrate deploy`) BERHASIL (konfirmasi `DATABASE_URL` host `mysql`, Bagian 2.3, sudah benar), tapi server crash saat start: `ReferenceError: exports is not defined in ES module scope`. Diagnosis: Bug #1 (Bagian 3.11).
2. **Percobaan 2** -- `"type": "commonjs"` ditambahkan ke `backend/package.json` (Bagian 3.9). Error BERUBAH: `SyntaxError: Cannot use 'import.meta' outside a module`. Diagnosis: Bug #2 (Bagian 3.12).
3. **Percobaan 3** -- `moduleFormat = "cjs"` ditambahkan ke `schema.prisma` (Bagian 3.10), kode di-regenerate ulang di Mak (`npm test` 48/48 dan `npm run test:integration` 4/4 tetap lulus). `docker compose up --build` lagi: error `import.meta` hilang, tapi error BARU muncul: `Cannot find module './internal/class.ts'`. Diagnosis: Bug #3 (Bagian 3.13).
   - *Di sela-sela ini*, `npm run test:integration` sempat dilaporkan gagal total dengan galat pool connection timeout -- didiagnosis lewat klarifikasi sebagai BUKAN bug kode, melainkan container `mysql` belum dinyalakan (Bagian 3.14). Setelah `docker compose up -d mysql` dipastikan `healthy`, `npm run test:integration` kembali lulus 4/4.
4. **Percobaan 4** -- urutan `COPY` di `Dockerfile` diperbaiki, `tsconfig.json`/`tsconfig.build.json` di-copy SEBELUM `prisma generate` (Bagian 3.13, kode final Bagian 3.4). `docker compose build backend && docker compose up --build`:
   ```
   Menjalankan migrasi Prisma (migrate deploy)...
   No pending migrations to apply.
   Menjalankan server...
   ```
   Backend berjalan tanpa error. `http://localhost:5173` dicoba di browser sungguhan -- frontend, backend, dan MySQL yang sepenuhnya di-container-kan bekerja bersama.
5. **Validasi manual lanjutan** -- mengajukan reservasi jam 04:30 lewat `http://localhost:5173`, tapi tampil 11:30 di daftar reservasi (selisih tepat +7 jam, bukan masalah container start, tapi masalah ZONA WAKTU). Diagnosis: Bug #4 (Bagian 3.15) -- satu-satunya dari keempat bug ini yang TIDAK ADA hubungannya dengan Docker/TypeScript/Prisma, dan ditemukan lewat PENGGUNAAN APLIKASI, bukan lewat log `docker compose up`.
6. **Percobaan 5** -- offset `+07:00` eksplisit ditambahkan di `reservasi.controller.ts` (Bagian 3.15). Diuji ulang lewat browser: jam masuk 05:00, jam keluar (tampil) 05:00. Dikonfirmasi benar oleh Pak Farrikh.

**Hasil akhir:** `docker compose build` dan `docker compose up` berhasil untuk ketiga service (mysql, backend, frontend), migrasi database otomatis lewat `docker-entrypoint.sh`, dan alur reservasi (termasuk jam yang benar secara WIB) bekerja lewat `http://localhost:5173` -- bukan cuma "container-nya nyala", tapi alur fungsionalnya sungguhan dipakai dan benar.

**Pelajaran dari keempat bug ini:** tiga yang pertama (ESM/CJS, `import.meta`, path generator) HANYA bisa ketahuan dari `docker compose up` sungguhan -- tidak satupun kelihatan dari membaca kode atau dari 48 unit test + 4 integration test yang sudah lulus sejak `06-testing.md`, karena semuanya murni soal bagaimana Node/Prisma berperilaku DI DALAM image Docker yang berbeda dari lingkungan native Mac. Bug keempat (zona waktu) malah sebaliknya: SUDAH ADA sejak Sprint 2 lewat jalur native `npm run dev`, tidak pernah ketahuan karena kebetulan konsisten (Mac dan browser sama-sama WIB), dan baru tersingkap karena containerization mengubah SALAH SATU sisi perbandingan itu (server kini UTC, browser tetap WIB). Keduanya membuktikan hal yang sama: verifikasi lewat eksekusi nyata menemukan kelas bug yang tidak mungkin ditemukan lewat review kode atau test bermock saja.

---

## Checklist Sebelum Lanjut ke Bagian Berikutnya

- [x] Anda sudah review desain di Bagian 2 (terutama 2.3 soal `DATABASE_URL`)
- [x] Review selesai, kode diterapkan ke proyek nyata
- [x] `docker compose build` berhasil untuk ketiga service (mysql, backend, frontend)
- [x] `docker compose up` berhasil, backend menerapkan migrasi otomatis dan server berjalan
- [x] Validasi manual lewat browser terhadap `http://localhost:5173` (bukan `npm run dev` lagi) berhasil untuk alur utama, termasuk perbaikan Bug #4 (zona waktu WIB, Bagian 3.15)
- [x] `research_steps.md` dan `checklist.md` diperbarui dengan status verifikasi sesungguhnya, termasuk keempat bug yang ditemukan, dicatat apa adanya seperti Bagian 3.1-3.3 di `06-testing.md`
