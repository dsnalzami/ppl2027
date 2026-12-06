# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 8: Deployment (Docker Compose Siap-Demonstrasi + Opsi Cloud sebagai Bonus)

> Dokumen ini melanjutkan `07-containerization-docker.md`. Pastikan Containerization Penuh sudah berjalan di komputer Anda (`docker compose build`/`up` berhasil untuk ketiga service, validasi manual lewat `http://localhost:5173` berhasil) sebelum lanjut ke bagian ini.

---

## 0. Catatan Verifikasi

**STATUS: SELESAI DAN TERVERIFIKASI NYATA** (7 Desember 2026). `docker compose up -d --build` berhasil, `docker compose ps` menunjukkan `mysql` DAN `backend` sama-sama `healthy`. Validasi manual lewat `http://localhost:5173` berhasil (register, login, admin, tambah ruang, reservasi). `curl http://localhost:3000/api/health` mengembalikan `{"status":"ok"}`.

Berbeda dari dugaan awal di catatan ini (sebelum diterapkan): perubahan di bagian ini memang murni file konfigurasi teks, TAPI satu bug nyata tetap ditemukan lewat eksekusi sungguhan, bukan dari membaca kode -- lihat Bagian 3.5. Pola yang sama seperti `06-testing.md` dan `07-containerization-docker.md`: verifikasi lewat eksekusi nyata menemukan sesuatu yang review kode saja tidak akan menangkap.

---

## 1. Kenapa "Deployment" Berbeda dari "Containerization"

`07-containerization-docker.md` membuktikan seluruh stack (backend, frontend, MySQL) bisa dibungkus Docker dan berjalan bersama-sama lewat satu perintah (`docker compose up`). Itu pencapaian penting, tapi konfigurasi yang dipakai di sana masih konfigurasi PENGEMBANGAN, dengan beberapa hal yang secara sadar belum layak disebut "siap didemonstrasikan sebagai deployment":

1. **Secret ditulis literal di `docker-compose.yml`**: `JWT_SECRET: "ganti-dengan-string-acak-yang-panjang-untuk-produksi"` dan password MySQL (`root_password_dev`, `app_password_dev`) tertulis apa adanya di file yang (kalau proyek ini suatu saat dimasukkan ke git, lihat Bagian 2.1) akan ikut ter-commit. Siapa pun yang membaca tutorial atau repo ini tahu persis isi `JWT_SECRET`-nya -- itu berarti siapa pun bisa memalsukan token JWT yang valid untuk sistem ini.
2. **Tidak ada health check untuk backend dan frontend**, hanya untuk MySQL. `docker compose ps` bisa saja melaporkan backend "running" padahal prosesnya baru saja crash dan sedang di-restart terus-menerus oleh `restart: unless-stopped` -- "running" tidak sama dengan "siap melayani permintaan".
3. **Tidak ada pemisahan tegas antara nilai config untuk dev vs untuk demonstrasi/deployment** -- semuanya satu file yang sama.

Fokus Bagian 8 ini: menjadikan `docker-compose.yml` yang SUDAH ADA siap didemonstrasikan sebagai deployment sungguhan -- TETAP berjalan di komputer yang sama (sesuai rencana yang sudah dicatat di `docs/research_steps.md`: *"docker compose up penuh sebagai bukti konsep utama, opsional cloud deploy sebagai bonus"*) -- ditambah satu bagian OPSIONAL (Bagian 2.6) tentang bagaimana stack yang SAMA PERSIS bisa dipindah ke server cloud sungguhan, yang sengaja ditulis sebagai panduan konseptual, BUKAN kode yang akan diterapkan atau dieksekusi di sesi ini (butuh akun cloud, domain, dan keputusan yang hanya Anda yang bisa ambil).

---

## 2. Keputusan Desain

### 2.1 Pemisahan Secret dari `docker-compose.yml` Lewat Root `.env`

Docker Compose, TANPA konfigurasi tambahan apa pun, otomatis membaca file bernama `.env` di direktori yang sama dengan `docker-compose.yml` (kalau ada), dan memakai isinya untuk menggantikan placeholder `${NAMA_VARIABEL}` di MANA PUN di dalam `docker-compose.yml` sebelum file itu diproses. Ini mekanisme BAWAAN Docker Compose (variable substitution), bukan sesuatu yang perlu ditulis manual.

Ini BERBEDA dari `env_file:` di level service (yang sudah dipakai `backend/.env` untuk `npm run dev` native) -- `env_file:` menyuntik variabel LANGSUNG ke environment proses DI DALAM container saat runtime, sedangkan `.env` di root proyek dipakai Docker Compose untuk mengisi placeholder DI DALAM TEKS `docker-compose.yml` itu sendiri, SEBELUM container dibuat. Keduanya berbeda mekanisme, dan di sini yang dipakai adalah yang kedua.

**Desain:** `docker-compose.yml` diubah supaya nilai literal (password, `JWT_SECRET`) diganti `${VARIABEL}`. Nilai sungguhannya ditaruh di `.env` baru di root proyek (TIDAK dikomit ke git -- lihat Bagian 2.2). Supaya orang lain (atau Anda sendiri di komputer lain) tahu variabel APA SAJA yang dibutuhkan tanpa melihat nilai sungguhannya, dibuat juga `.env.example` (nama variabel saja, nilai placeholder yang jelas-jelas bukan nilai asli, AMAN dikomit).

### 2.2 `.gitignore` Baru -- Proyek Ini Belum Jadi Git Repository

Saya cek: folder proyek ini (`/Users/alzami/claude_research/ppl`) **saat ini belum diinisialisasi sebagai git repository sama sekali** (tidak ada folder `.git`). Itu artinya belum ada risiko secret ter-commit SEKARANG, tapi `docs/modul-08-version-control-git.md` ada di materi kuliah Anda, jadi kemungkinan besar proyek ini (atau proyek mahasiswa yang mengikuti pola yang sama) akan dimasukkan ke git di titik tertentu. `.gitignore` disiapkan DI SINI, lebih dulu, supaya begitu `git init` dilakukan kapan pun nanti, secret TIDAK PERNAH ter-commit sejak awal -- bukan ditambal belakangan setelah terlanjur ter-commit (yang jauh lebih sulit diperbaiki, karena riwayat git menyimpan secret lama walau filenya sudah dihapus di commit berikutnya).

### 2.3 `JWT_SECRET` yang Sungguh-Sungguh Acak

String placeholder saat ini (`"ganti-dengan-string-acak-yang-panjang-untuk-produksi"`) sengaja dibuat terlihat jelas sebagai placeholder, TAPI kalau tidak benar-benar diganti, itu string YANG SAMA untuk setiap orang yang mengikuti tutorial ini -- bukan rahasia sama sekali. `.env.example` (Bagian 3.1) mencantumkan perintah untuk men-generate nilai sungguhan: `openssl rand -hex 32` (tersedia bawaan di macOS, menghasilkan 64 karakter heksadesimal acak kriptografis).

### 2.4 Health Check untuk Backend (Bukan Cuma MySQL)

`backend/src/app.ts` SUDAH punya endpoint `GET /api/health` (dibuat sejak awal, belum pernah dipakai eksplisit oleh `docker-compose.yml`). Ditambahkan `healthcheck:` di service `backend`, memanggil endpoint itu.

**Pilihan implementasi, dan alasannya:** dipakai `node -e "require('http').get(...)"` murni, BUKAN `curl`/`wget`. Alasannya: image runtime backend adalah `node:24-alpine`, dan saya TIDAK bisa memastikan `curl` atau `wget` tersedia di situ tanpa menginstalnya secara eksplisit (menambah ukuran image untuk fitur yang Node sendiri sudah bisa lakukan tanpa dependency tambahan). Memakai Node bawaan image menghindari asumsi yang tidak terverifikasi.

Untuk frontend (`nginx:alpine`), health check EKSPLISIT **SENGAJA TIDAK ditambahkan** di bagian ini -- bergantung pada `wget`/`curl` yang ketersediaannya di image `nginx:alpine` tidak saya pastikan langsung (berbeda dari backend, di sini tidak ada cara dependency-free yang setara dengan `node -e`). Ditandai sebagai perbaikan lanjutan yang BELUM dikerjakan (Bagian 4), bukan ditutup-tutupi seolah sudah lengkap.

### 2.5 `depends_on: condition: service_healthy` untuk Frontend -> Backend

Sebelumnya `frontend` hanya `depends_on: [backend]` tanpa syarat (compose hanya menunggu container backend START, bukan menunggu backend SIAP). Dengan health check baru di Bagian 2.4, `frontend` sekarang bisa menunggu backend benar-benar `healthy` dulu. Catatan: ini TIDAK krusial secara fungsional (browser Anda yang memanggil backend langsung, bukan container frontend/nginx -- lihat Bagian 2.4 di `07-containerization-docker.md`), tapi berguna supaya urutan start-up di log `docker compose up` lebih masuk akal untuk dibaca.

### 2.6 Hal yang DIBAHAS Tapi SENGAJA TIDAK Diubah

- **MySQL `GRANT ALL PRIVILEGES` (dev-only)**: sudah didokumentasikan secara eksplisit sebagai praktik dev-only sejak Bagian "Docker MySQL: hak akses shadow database" di `research_steps.md`. Mengubahnya ke hak akses minimal yang TEPAT untuk kebutuhan Prisma Migrate (termasuk pembuatan shadow database) butuh pengujian langsung yang TIDAK bisa saya lakukan dari sandbox (jaringan Prisma diblokir, dan kesalahan grant bisa diam-diam menggagalkan migrasi dengan cara yang membingungkan). Daripada menebak dan berisiko merusak migrasi yang sudah terbukti jalan, ini dibiarkan seperti sekarang, dengan catatan tegas: **kalau stack ini suatu saat benar-benar dipindah ke server publik (Bagian 2.7), baris `GRANT ALL PRIVILEGES ON *.*` ini WAJIB ditinjau ulang dulu, jangan dipakai apa adanya.**
- **TLS untuk koneksi MySQL** (`allowPublicKeyRetrieval=true` tanpa SSL): sudah didokumentasikan sebagai solusi dev-lokal di `research_steps.md` ("aman untuk dev lokal ... bukan konfigurasi yang boleh dipakai apa adanya di produksi tanpa TLS"). Tetap seperti itu di sini juga -- mengaktifkan TLS MySQL sungguhan butuh sertifikat dan konfigurasi tambahan di luar scope "docker compose jalan di komputer sendiri".

### 2.7 OPSIONAL/BONUS: Memindahkan Stack yang Sama ke Server Cloud Sungguhan

Bagian ini SENGAJA ditulis sebagai panduan konseptual (prosa, bukan kode yang akan diterapkan), karena memerlukan akun cloud, domain, dan anggaran/keputusan yang sepenuhnya milik Anda -- bukan sesuatu yang bisa atau sebaiknya saya jalankan sendiri.

Gambaran umum langkah-langkahnya, kalau suatu saat ingin dicoba:

1. **Sewa satu server/VM** dari penyedia cloud mana pun (DigitalOcean, AWS EC2, GCP Compute Engine, Oracle Cloud -- beberapa punya tingkatan gratis terbatas). Pilih image Linux (Ubuntu paling umum untuk tutorial semacam ini).
2. **Install Docker Engine dan Docker Compose plugin** di server itu (dokumentasi resmi Docker punya skrip instalasi untuk Ubuntu).
3. **Salin kode proyek ke server** -- paling rapi lewat `git clone` (kalau proyek sudah jadi git repository dan di-push ke GitHub/GitLab; lihat Bagian 2.2 soal `.gitignore` yang sudah disiapkan untuk momen ini), alternatif lain `scp`/`rsync` folder proyek langsung.
4. **Buat `.env` LANGSUNG DI SERVER** (bukan disalin dari laptop Anda) dengan nilai secret BARU yang berbeda dari dev lokal -- lihat Bagian 2.3.
5. **Tinjau ulang Bagian 2.6** (grant MySQL, TLS) SEBELUM server ini benar-benar terhubung ke internet publik -- keduanya ditandai sebagai "belum aman untuk produksi" secara eksplisit di dokumen ini.
6. **Jalankan `docker compose up -d --build`** persis seperti di komputer Anda sendiri.
7. **Reverse proxy + TLS untuk domain publik** (di luar scope dokumen ini): kalau ingin diakses lewat domain (`https://reservasi.contoh.ac.id`, misalnya) alih-alih `http://alamat-ip:5173`, dibutuhkan reverse proxy tambahan (misalnya Caddy, yang mengurus sertifikat TLS otomatis lewat Let's Encrypt, atau nginx + certbot manual) di DEPAN service `frontend`/`backend`. Ini perubahan arsitektur tambahan (mirip yang disebut sebagai alternatif di Bagian 2.4 `07-containerization-docker.md`), bukan sekadar menjalankan compose yang sudah ada.

Kalau Bagian ini ingin benar-benar dicoba, sebaiknya didiskusikan dulu sebagai topik terpisah (pilihan provider, anggaran, domain) -- bukan diasumsikan sebagai bagian dari "kode yang diterapkan" di Bagian 3 dokumen ini.

---

## 3. Implementasi

### 3.1 Root `.env.example` (baru, AMAN dikomit -- hanya nama variabel dan placeholder, bukan nilai asli)

**`.env.example` (baru, di root proyek):**

```
# Salin file ini jadi `.env` (TANPA akhiran .example) di root proyek yang
# sama, lalu isi nilai SUNGGUHAN di bawah ini. File `.env` (bukan
# `.env.example`) TIDAK BOLEH dikomit ke git -- lihat `.gitignore`.

# PENTING: MYSQL_PASSWORD ditempel ke dalam DATABASE_URL (sebuah URL) di
# docker-compose.yml, jadi JANGAN pakai karakter yang punya arti khusus
# di URL: # @ : / ? % & = atau spasi. Karakter itu bisa membuat URL-nya
# terpotong/salah parse (pernah terjadi nyata -- lihat Bagian 3.5). Paling
# aman: generate otomatis, cuma berisi huruf dan angka heksadesimal:
#   openssl rand -hex 16
MYSQL_ROOT_PASSWORD=ganti-dengan-password-kuat-root
MYSQL_DATABASE=reservasi_ruang
MYSQL_USER=app_user
MYSQL_PASSWORD=ganti-dengan-password-kuat-app-user

# Generate dengan: openssl rand -hex 32
JWT_SECRET=ganti-dengan-hasil-openssl-rand-hex-32
```

*(Catatan: ini versi .env.example SETELAH diperbaiki pasca Bug di Bagian 3.5 -- ditulis di sini langsung dalam bentuk final, bukan "ditulis prospektif lalu baru ketahuan salah", karena dokumen ini sudah diedit ulang setelah verifikasi nyata selesai.)*

### 3.2 `.gitignore` (baru, root proyek)

```
# Secret sungguhan -- jangan pernah dikomit
.env
backend/.env
backend/.env.test

# Dependencies dan hasil build
node_modules/
dist/

# OS/editor
.DS_Store
```

### 3.3 `docker-compose.yml` (diubah, full replace)

```yaml
services:
  mysql:
    image: mysql:8.0
    container_name: reservasi-ruang-mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: ${MYSQL_DATABASE}
      MYSQL_USER: ${MYSQL_USER}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
    ports:
      - "3306:3306"
    volumes:
      - mysql_data:/var/lib/mysql
      - ./mysql-init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-u", "root", "-p${MYSQL_ROOT_PASSWORD}"]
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
      DATABASE_URL: "mysql://${MYSQL_USER}:${MYSQL_PASSWORD}@mysql:3306/${MYSQL_DATABASE}?allowPublicKeyRetrieval=true"
      JWT_SECRET: ${JWT_SECRET}
      PORT: "3000"
    ports:
      - "3000:3000"
    depends_on:
      mysql:
        condition: service_healthy
    healthcheck:
      # Dependency-free: pakai Node bawaan image (bukan curl/wget, yang
      # ketersediaannya di node:24-alpine tidak dipastikan) untuk
      # memanggil endpoint GET /api/health yang sudah ada di
      # backend/src/app.ts. Lihat Bagian 2.4.
      test: ["CMD", "node", "-e", "require('http').get('http://localhost:3000/api/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 10s

  frontend:
    build:
      context: ./frontend
    container_name: reservasi-ruang-frontend
    restart: unless-stopped
    ports:
      - "5173:80"
    depends_on:
      backend:
        condition: service_healthy

volumes:
  mysql_data:
```

### 3.4 `README.md` (diubah, menambah petunjuk menjalankan lewat Docker penuh)

Bagian "Menjalankan Sprint 1" yang ada sekarang (jalan manual `npm run dev` per service) TETAP dipertahankan apa adanya (masih valid untuk dev sehari-hari dan dipakai `tsx watch`). Ditambahkan satu bagian BARU setelahnya:

```markdown
## Menjalankan Seluruh Stack Lewat Docker (Backend + Frontend + MySQL)

1. Salin `.env.example` jadi `.env`, isi nilai sungguhan (lihat komentar
   di dalam filenya untuk cara generate `JWT_SECRET`).
2. `docker compose up -d --build`
3. Tunggu sampai `docker compose ps` menunjukkan backend dan mysql
   berstatus `healthy`.
4. Buka `http://localhost:5173` di browser.
5. `docker compose down` untuk mematikan (data MySQL tetap ada di
   volume `mysql_data`).

Lihat `docs/tutorial/07-containerization-docker.md` dan
`docs/tutorial/08-deployment.md` untuk penjelasan lengkap desainnya.
```

### 3.5 Bug #1: Karakter `#` di Password Merusak `DATABASE_URL` (Ditemukan Lewat `docker compose up` Sungguhan)

Percobaan pertama menerapkan Bagian 3.1-3.3: `.env` dibuat dengan `MYSQL_PASSWORD` dan `MYSQL_ROOT_PASSWORD` yang dipilih bebas oleh Pak Farrikh (mengandung karakter `#`). `docker compose up -d --build` -- MySQL berhasil `healthy`, TAPI backend terus `Restarting`, log menunjukkan:

```
Error: P1001: Can't reach database server at `app_user:3306`
Please make sure your database server is running at `app_user:3306`.
```

Host yang gagal dihubungi adalah `app_user` -- BUKAN `mysql` (nama service yang seharusnya, lihat Bagian 2.3 `07-containerization-docker.md`). Ini jelas aneh: `docker-compose.yml` menulis `@mysql:3306` secara literal, bukan `@${sesuatu}`.

**Cara verifikasi akar masalah** (bukan dugaan): `docker compose config` dijalankan -- perintah ini TIDAK menyalakan apa pun, hanya menampilkan `docker-compose.yml` SETELAH semua `${VARIABEL}` disubstitusi. Hasilnya:

```
DATABASE_URL: mysql://app_user:#ppl2027@mysql:3306/reservasi_ruang?allowPublicKeyRetrieval=true
```

**Akar masalah:** `MYSQL_PASSWORD` yang dipilih mengandung karakter `#`. Di dalam sebuah URL, `#` adalah karakter RESERVED yang menandai awal *fragment identifier* -- semua karakter setelah `#` pertama dianggap fragment (bukan bagian host/path), bukan data literal. Begitu password itu ditempel ke `DATABASE_URL`, parser URL yang dipakai Prisma memotong string tepat di `#`, menyisakan sisa `mysql://app_user:` yang tidak lagi punya `@` (sudah ikut terpotong) -- parser lalu jatuh ke penafsiran bahwa `app_user` adalah host (bukan `mysql`), dengan port memakai default MySQL (kebetulan 3306 juga).

**Kenapa MySQL-nya sendiri tetap `healthy` walau passwordnya sama:** `MYSQL_ROOT_PASSWORD` (nilainya juga mengandung `#`) dipakai di health check sebagai argumen command-line biasa (`mysqladmin ... -p#nilai`, bentuk array `CMD` tanpa shell), BUKAN ditempel ke sebuah URL -- jadi `#`-nya tidak funsional khusus di situ. Bug ini SPESIFIK untuk nilai yang masuk ke dalam string URL (`MYSQL_PASSWORD` lewat `DATABASE_URL`), bukan untuk `MYSQL_PASSWORD`/`MYSQL_ROOT_PASSWORD` secara umum.

**Perbaikan:** ganti password dengan nilai yang hanya berisi huruf dan angka (`openssl rand -hex 16`), lalu `docker compose down -v` (menghapus volume MySQL lama yang sudah terlanjur dibuat dengan user/password LAMA) dan `docker compose up -d --build` ulang. **Perbaikan tutorial** (bukan cuma perbaikan sesaat di Mac Pak Farrikh): `.env.example` (Bagian 3.1) ditambah komentar peringatan eksplisit, supaya siapa pun yang mengikuti tutorial ini berikutnya tidak mengulang kesalahan yang sama.

**Pelajaran:** ini BUKAN bug di `docker-compose.yml` atau mekanisme variable substitution Docker Compose -- keduanya bekerja persis seperti dirancang (mengganti `${VARIABEL}` dengan nilai `.env` apa adanya, termasuk karakter `#`-nya). Bug-nya murni di lapisan BERIKUTNYA: nilai itu ditempel ke sebuah URL tanpa di-escape, dan URL punya aturan sintaksnya sendiri soal karakter mana yang reserved. Satu-satunya cara ini ketahuan adalah dengan benar-benar menjalankan `docker compose up` dan membaca log backend yang crash -- tidak kelihatan dari membaca `docker-compose.yml` atau `.env.example` saja.

---

## 4. Yang SENGAJA Tidak Diubah / Belum Dikerjakan

- MySQL `GRANT ALL PRIVILEGES` (dev-only) tetap seperti sekarang -- lihat alasan di Bagian 2.6.
- TLS untuk koneksi MySQL tetap seperti sekarang -- lihat alasan di Bagian 2.6.
- Health check untuk service `frontend` (nginx) BELUM ditambahkan -- lihat alasan di Bagian 2.4.
- Deployment ke server cloud sungguhan TIDAK dieksekusi di sesi ini -- hanya dibahas konseptual di Bagian 2.7, menunggu keputusan terpisah dari Anda kalau ingin benar-benar dicoba.
- `backend/.env` dan `backend/.env.test` (dipakai `npm run dev`/`npm test` native di luar Docker) TIDAK diubah isinya -- hanya ditambahkan ke `.gitignore` (Bagian 3.2) supaya tidak pernah ter-commit kalau proyek ini di-`git init` nanti.

---

## 5. Cara Menjalankan di Komputer Anda

1. Generate `JWT_SECRET` sungguhan:
   ```bash
   openssl rand -hex 32
   ```
2. Dari root folder proyek, salin `.env.example` jadi `.env`:
   ```bash
   cp .env.example .env
   ```
   Lalu edit `.env`, isi `JWT_SECRET` dengan hasil langkah 1, dan ganti kedua password MySQL dengan nilai Anda sendiri (boleh beda dari nilai dev yang ada di `backend/.env` sekarang -- keduanya independen).
3. Matikan dulu stack lama kalau masih berjalan:
   ```bash
   docker compose down
   ```
4. Build dan jalankan ulang dengan konfigurasi baru:
   ```bash
   docker compose up -d --build
   ```
5. Pantau statusnya:
   ```bash
   docker compose ps
   ```
   Tunggu sampai `mysql` DAN `backend` sama-sama menunjukkan `healthy` (sebelumnya hanya `mysql` yang punya health check).
6. Buka `http://localhost:5173` di browser, coba alur reservasi seperti biasa untuk memastikan tidak ada yang rusak akibat perubahan `${VARIABEL}`.
7. (Opsional, sanity check tambahan) coba panggil health check backend langsung:
   ```bash
   curl http://localhost:3000/api/health
   ```
   Harus mengembalikan `{"status":"ok"}`.

---

## 6. Hasil Verifikasi Nyata (7 Desember 2026)

Dijalankan langsung di Mac Pak Farrikh, bukan di sandbox:

1. **Percobaan 1** -- `.env` dibuat dengan password pilihan bebas (mengandung `#`). `docker compose up -d --build`: `mysql` `healthy`, `backend` terus `Restarting`. Diagnosis via `docker compose logs backend` dan `docker compose config`: Bug #1 (Bagian 3.5) -- karakter `#` di `MYSQL_PASSWORD` merusak `DATABASE_URL`.
2. **Percobaan 2** -- password diganti (hanya huruf/angka, `openssl rand -hex 16`), `docker compose down -v` (membersihkan volume MySQL lama) lalu `docker compose up -d --build` ulang: ketiga service (`mysql`, `backend`, `frontend`) berhasil, `mysql` dan `backend` sama-sama `healthy`.
3. **Validasi manual lewat `http://localhost:5173`**: register akun baru (database bersih dari `down -v`, akun lama dari sesi testing sebelumnya ikut terhapus -- bukan bug, konsekuensi normal dari `-v`), login berhasil. Admin role diset manual lewat `UPDATE users SET role='ADMIN'` langsung ke MySQL (role memang sengaja tidak bisa diatur lewat API publik, lihat komentar di `auth.controller.ts`), login ulang untuk token baru.
   - **Temuan terpisah, di luar scope Bagian 8 ini**: `/ruang` kosong setelah database bersih -- ternyata TIDAK ADA form "Tambah Ruang" di frontend sama sekali (gap lama sejak Sprint 1, baru tersingkap sekarang karena database baru benar-benar kosong dari nol). Diunblock sementara lewat `INSERT` SQL manual ke tabel `ruang`. Dicatat sebagai temuan terpisah di `research_steps.md` item 6a untuk ditindaklanjuti di sesi lain (bukan bagian dari scope Deployment ini, dan sengaja TIDAK ditutup-tutupi sebagai "sudah lengkap" di tutorial ini).
4. Setelah ruang ada: reservasi berhasil dibuat dan diajukan lewat UI.
5. `curl http://localhost:3000/api/health` -> `{"status":"ok"}`.

**Hasil akhir:** `docker compose up -d --build` dengan secret yang dipisah lewat `.env` root berhasil penuh untuk ketiga service, health check `backend` berfungsi, dan alur aplikasi (register, login, admin, reservasi) bekerja benar di atas konfigurasi deployment yang baru -- bukan cuma "container-nya nyala".

**Keputusan soal Bagian 2.7 (cloud sungguhan):** belum dicoba di sesi ini, tetap sebagai bonus opsional untuk topik terpisah kalau/kapan ingin dilanjutkan.

---

## Checklist Sebelum Lanjut ke Bagian Berikutnya

- [x] Anda sudah review desain di Bagian 2 (terutama 2.1 soal mekanisme `.env` root dan 2.6 soal hal yang sengaja belum diubah)
- [x] Review selesai, kode diterapkan ke proyek nyata (`.env.example`, `.gitignore`, `docker-compose.yml`, `README.md`)
- [x] `.env` sungguhan sudah dibuat di Mac Anda (TIDAK dikomit), dengan `JWT_SECRET` hasil `openssl rand -hex 32`
- [x] `docker compose up -d --build` berhasil, `docker compose ps` menunjukkan `mysql` dan `backend` sama-sama `healthy`
- [x] Validasi manual lewat `http://localhost:5173` berhasil untuk alur utama, termasuk perbaikan Bug #1 (password, Bagian 3.5)
- [x] `GET /api/health` lewat `curl` mengembalikan `{"status":"ok"}`
- [x] Diputuskan bersama: Bagian 2.7 (deployment cloud sungguhan) TIDAK dicoba di sesi ini, tetap opsional untuk nanti
- [x] `research_steps.md` dan `checklist.md` diperbarui dengan status verifikasi sesungguhnya, termasuk Bug #1 dan temuan terpisah soal form "Tambah Ruang" (item 6a)
