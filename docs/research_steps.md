# Research Steps - Sistem Reservasi dan Check-in Ruang Diskusi Kampus

Dokumen ini adalah pegangan lintas-sesi untuk proyek eksplorasi AI-assisted
development (vibe coding) milik Dr. Eng. Farrikh Alzami, untuk mata kuliah
Proyek Perangkat Lunak di Universitas Dian Nuswantoro. Status proyek ini
PENGAYAAN/SUPLEMEN di luar RPS resmi, tidak masuk bobot nilai wajib.
Audiens saat ini: eksplorasi pribadi Pak Farrikh dulu, sebelum diputuskan
sasaran akhirnya (mahasiswa atau bukan).

Baca file ini SEPENUHNYA sebelum mengerjakan apa pun, di sesi mana pun.
Jangan tanya ulang hal-hal yang statusnya sudah "Keputusan Tetap" di bawah.

## Lokasi Kerja

- Proyek kode nyata: `/Users/alzami/claude_research/ppl` di Mac Pak Farrikh,
  tersambung lewat Claude Desktop (device bridge / mcp__remote-devices__*).
  Setiap sesi baru HARUS memanggil device_request_folder_access untuk
  folder ini sebelum bisa membaca/menulis filenya.
- Dokumen tutorial markdown (untuk mahasiswa) ada di `docs/tutorial/` di
  dalam folder proyek yang sama, bukan lagi terpisah di luar proyek.
- File pelacak progres tutorial: `docs/checklist.md`.
- File ini sendiri: `docs/research_steps.md`.
- Panduan operasional MySQL manual (akses database, set admin, isi ruang
  manual sebagai fallback, debugging, reset data) ada di
  `docs/operasional-mysql.md` -- BUKAN di README.md (sengaja dipisah atas
  permintaan eksplisit Pak Farrikh, lihat checklist.md Sesi 10).

## Keterbatasan Lingkungan (penting, jangan diulang investigasinya)

`device_bash` (shell yang dipakai Claude untuk bekerja di komputer
Pak Farrikh) berjalan di VM Linux terpisah (Cowork sandbox), BUKAN
Terminal macOS asli. Folder yang di-connect memang ter-mount dan
baca/tulis file ke sana benar-benar mengubah disk Mac asli, TAPI
`docker`, `npm install`, `npm test`, dan semua perintah yang butuh
Docker Desktop atau toolchain native Mac TIDAK BISA dijalankan dari
device_bash. Alur kerja yang sudah terbukti jalan:

1. Claude menulis/mengedit file proyek langsung ke folder yang ter-connect.
2. Pak Farrikh menjalankan perintah (docker compose, npm install, npm test,
   npm run dev, dll) sendiri di terminal VSCode miliknya.
3. Pak Farrikh menempel hasil/errornya ke chat, Claude membaca dan
   memperbaiki filenya lagi kalau perlu.

Jangan mencoba menjalankan docker/npm lewat device_bash lagi, itu sudah
diverifikasi tidak bisa (`docker: command not found`, exit 127).

## Keputusan Tetap (tidak perlu ditanya ulang)

- Stack: Node.js + Express + TypeScript (backend), Prisma ORM + MySQL
  (database), React + Vite + TypeScript + Tailwind CSS v4 tanpa Redux
  (frontend), semuanya lewat Docker untuk infrastrukturnya.
- 3 sprint, breakdown PBI sudah difinalisasi di `docs/tutorial/02-...md`.
- Prinsip non-negotiable: SEMUA kode hasil AI harus dibaca dan dipahami
  sebelum di-commit. Tidak ada commit tanpa baca. Ini prinsip inti yang
  membedakan "AI-assisted development" yang disiplin dari "vibe coding"
  populer yang hanya delegasi penuh tanpa verifikasi.
- Pola keamanan wajib diikuti di kode manapun yang baru: role user TIDAK
  PERNAH diambil dari request body (cegah privilege escalation), pesan
  error login dibuat identik untuk email salah vs password salah (cegah
  user enumeration), password di-hash dengan bcrypt, endpoint dilindungi
  JWT kecuali login/register.
- Testing: unit test pakai mock in-memory untuk Prisma Client dan driver
  adapter (lihat bagian "Pola Testing" di bawah), BUKAN test terhadap
  MySQL sungguhan. Prinsip "test tidak butuh database hidup" harus tetap
  dipertahankan di Sprint 2 dan 3.
- Format tutorial: contoh kode yang terisi penuh dan sungguh-sungguh
  terverifikasi jalan, BUKAN template kosong.
- Mode kerja: tulis tutorial secara prospektif dulu, baru direview dan
  didiskusikan.

## Status Saat Ini (per 6 Desember 2026, setelah Sprint 2 selesai dan terverifikasi)

Sprint 1 (PBI-00 s.d. PBI-03: setup, autentikasi, manajemen ruang, dan
tampilan ketersediaan ruang) SUDAH SELESAI dan TERVERIFIKASI NYATA, bukan
cuma di sandbox, DAN sudah divalidasi end-to-end lewat browser sungguhan:

- `docker compose up -d` -> MySQL jalan di container.
- `npm install`, `npx prisma generate`, `npx prisma migrate dev --name init`
  -> semua berhasil di Mac asli Pak Farrikh.
- `npm test` -> 15 dari 15 test lulus, di Mac asli (bukan sandbox Claude).
- Migrasi skema sudah benar-benar diterapkan ke MySQL sungguhan.
- Validasi manual lewat browser sungguhan (bukan cuma unit test):
  register akun baru, login, listing ruang terproteksi JWT, pesan error
  email duplikat ("Email sudah terdaftar."), dan pesan error login
  identik untuk email vs password salah ("Email atau password salah.")
  -- semua sudah dicoba langsung dan berfungsi benar. built-in browser
  (pane di Claude Desktop) GAGAL untuk ini karena fetch dari halaman ke
  port localhost lain diblokir sebagai proteksi SSRF, walau situsnya
  sudah diizinkan lewat request_access; validasi akhirnya dilakukan
  lewat Claude in Chrome (ekstensi di Chrome asli Pak Farrikh), yang
  jaringannya tidak lewat sandbox pane tersebut.
- Dalam proses validasi ditemukan dan diperbaiki satu bug nyata: lihat
  "MySQL 8 caching_sha2_password" di bagian Temuan Teknis Penting.

Sprint 1 sekarang benar-benar tuntas end-to-end, bukan cuma lolos unit test.

Sprint 2 (PBI-04 s.d. PBI-06: reservasi, validasi bentrok jadwal
race-condition-safe, approval admin) SUDAH SELESAI dan TERVERIFIKASI
NYATA juga:

- Kode dari tutorial `docs/tutorial/04-sprint-2-reservasi-dan-approval.md`
  sudah disalin ke `backend/src/` dan `frontend/src/` nyata.
- Saat `npm test` pertama kali dijalankan di Mac asli, ditemukan 3 error
  TypeScript (compile gagal, bukan test gagal) -- lihat "Bug kesalahan
  tipe TypeScript di helper cek bentrok jadwal" di bagian Temuan Teknis
  Penting. Setelah diperbaiki, `npm test` -> 30 dari 30 test lulus (15
  Sprint 1 + 15 Sprint 2 baru), di Mac asli.
- Validasi manual lewat browser sungguhan (Claude in Chrome, sama
  seperti Sprint 1), skenario inti PBI-05/NFR-04: dua mahasiswa
  mengajukan reservasi tumpang tindih (09.00-11.00 dan 10.00-12.00,
  ruang dan tanggal sama) sementara keduanya masih PENDING (diterima
  keduanya, sesuai desain -- bentrok hanya dicek terhadap reservasi
  yang sudah APPROVED). Admin approve reservasi pertama -> berhasil
  (200, status APPROVED). Admin approve reservasi kedua -> DITOLAK
  OTOMATIS oleh server (409, pesan "Reservasi ini bentrok dengan
  reservasi lain yang sudah disetujui pada ruang dan jam yang sama."),
  dikonfirmasi langsung di level network request (bukan cuma pesan di
  UI). Reservasi kedua lalu ditolak (reject) dengan catatan admin, dan
  catatan itu tampil benar di halaman "Reservasi Saya" mahasiswa kedua.
  Ini pembuktian langsung bahwa mekanisme named lock
  (GET_LOCK/RELEASE_LOCK per ruang+tanggal di dalam satu $transaction)
  bekerja benar terhadap MySQL sungguhan, bukan cuma lolos mock.
- Catatan kecil (bukan bug, gap cakupan UI): halaman admin
  (`ReservasiAdminPage.tsx`) belum punya input untuk `catatanAdmin` saat
  approve/reject -- fungsi API client (`reservasiApi.approve`/`reject`)
  sudah mendukung parameter ini, hanya belum ada field teks di UI yang
  memanggilnya. Validasi di atas memverifikasi alur `catatanAdmin` lewat
  panggilan API langsung (fetch manual dari console browser dengan token
  admin yang sama), bukan lewat tombol UI. Perlu diputuskan apakah
  ditambah di sesi Sprint 3 atau dibiarkan (belum ada permintaan
  eksplisit untuk fitur ini dari Pak Farrikh).

Sprint 2 sekarang benar-benar tuntas end-to-end, sama seperti Sprint 1.

Sprint 3 (PBI-07 s.d. PBI-09: check-in kode unik, pembatalan oleh
mahasiswa, dashboard utilisasi ruang) KODE SUDAH DITERAPKAN dan
`npm test` SUDAH LULUS NYATA di Mac asli, TAPI BELUM divalidasi manual
lewat browser:

- Kode dari tutorial `docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md`
  sudah diterapkan ke `backend/src/`, `backend/tests/`, dan
  `frontend/src/` nyata (lib/kodeCheckin.ts, update approveReservasi,
  checkinReservasi, cancelReservasi, dashboard.controller.ts,
  dashboard.routes.ts, update prismaMock.js untuk operator where
  gte/lte/gt/lt, update ReservasiSayaPage.tsx, CheckinPage.tsx baru,
  DashboardPage.tsx baru).
- Satu koreksi teknis dilakukan saat penerapan (belum terlihat di draf
  tutorial): tipe parameter `tx` di `buatKodeCheckinUnik` semula
  diturunkan dari `Parameters<typeof prisma.$transaction>`, berisiko kena
  masalah `strictFunctionTypes` yang sama seperti bug `cekBentrokJadwal`
  di Sprint 2 (karena `$transaction` Prisma punya beberapa overload).
  Diganti ke interface sempit eksplisit (`PembuatKodeCheckin`), mengikuti
  pola `PembacaReservasi` yang sudah terbukti aman di `jadwalBentrok.ts`.
- `npm test` di Mac asli -> 48 dari 48 test lulus (30 Sprint 1+2 lama +
  18 baru: 7 test check-in, 7 test cancel, 4 test dashboard).
- Validasi manual lewat browser sungguhan BELUM dilakukan. Rencana
  langkah-langkahnya ada di Bagian 14 tutorial Sprint 3: approve
  reservasi dekat waktu nyata, cek kode check-in tampil di "Reservasi
  Saya", coba check-in di luar dan di dalam rentang waktu yang
  diizinkan, coba batalkan reservasi, dan cek angka di Dashboard.
- Gap kecil yang sudah dicatat di tutorial (Bagian 14 langkah 6): UI
  admin (`ReservasiAdminPage.tsx`) belum menampilkan kode check-in
  setelah approve (API mengembalikannya di body respons, tapi UI admin
  tidak menampilkannya ke layar) -- sama sifatnya dengan gap
  `catatanAdmin` yang sudah dicatat sejak Sprint 2, belum ada permintaan
  eksplisit untuk menambahkannya.

Validasi manual SUDAH dilakukan lewat browser sungguhan (Claude in
Chrome) untuk seluruh PBI-07, PBI-08, PBI-09:

- **Check-in berhasil di dalam rentang (PBI-07):** reservasi 6 Desember
  2026 23.00-23.48 disetujui, kode check-in `EDUGBY` tampil di
  "Reservasi Saya", check-in diklik pada pukul 22.51 (15.45 menit
  sebelum jam mulai -- masih di dalam rentang 15 menit), berhasil,
  kartu berubah jadi "(sudah check-in)".
- **Check-in ditolak di luar rentang (PBI-07):** reservasi 7 Desember
  2026 00.01-02.00 disetujui, dicoba check-in jauh sebelum rentang 15
  menit diizinkan (puluhan menit lebih awal), ditolak dengan pesan yang
  benar: "Check-in baru dapat dilakukan mulai 15 menit sebelum jam
  mulai."
- Rentang waktu 15 menit sebelum jamMulai (keputusan desain di Bagian
  2.3 tutorial Sprint 3) sudah dikonfirmasi Pak Farrikh sebagai sesuai
  kebutuhan, tidak perlu diubah.
- **Pembatalan berhasil (PBI-08):** reservasi 7 Desember 2026
  00.01-02.00 (status APPROVED, belum check-in) dan reservasi 7
  Desember 2026 03.00-04.00 keduanya dibatalkan lewat tombol
  "Batalkan" di "Reservasi Saya", status berubah menjadi "Dibatalkan"
  dan tombol aksi hilang dari kartu, sesuai desain Bagian 3.1.
- **Dashboard utilisasi ruang benar (PBI-09):** rentang tanggal
  06/11/2026-07/12/2026 menunjukkan Total Reservasi 4 (1 ditolak, 1
  disetujui+checkin, 2 dibatalkan -- seluruh reservasi di rentang ini
  ikut terhitung sebagai totalReservasi, sesuai desain Bagian 4.1),
  Disetujui 1, Check-in Aktual 1, Tingkat Check-in 100%, dan "Ruang
  Diskusi A" tampil benar sebagai ruang dengan utilisasi tertinggi (1
  reservasi disetujui, 1 check-in) di tabel per ruang. Semua angka ini
  konsisten dengan data yang sungguhan dibuat selama validasi di atas.

Sprint 3 sekarang benar-benar tuntas end-to-end, sama seperti Sprint 1
dan 2: kode diterapkan, 48/48 unit test lulus, dan seluruh PBI-07
sampai PBI-09 divalidasi manual lewat browser sungguhan.

## Temuan Teknis Penting (supaya tidak diinvestigasi ulang)

### Prisma 7 breaking changes
Prisma 7.10.1 (versi yang dipakai) membuat perubahan besar dibanding versi
sebelumnya, ditemukan lewat trial-and-error nyata di Mac Pak Farrikh, bukan
dari ingatan Claude (ini terjadi setelah cutoff pengetahuan Claude Januari
2026):
- Generator berubah dari `prisma-client-js` ke `prisma-client`, dengan
  field `output` WAJIB diisi (tidak lagi otomatis ke node_modules).
  Schema sekarang: `output = "../src/generated/prisma"`.
- Properti `url` di blok `datasource` SUDAH TIDAK DIDUKUNG. URL koneksi
  dipindah ke file baru `prisma.config.ts` di root folder backend.
- `PrismaClient` sekarang WAJIB dikonstruksi dengan driver adapter
  (`@prisma/adapter-mariadb` untuk MySQL/MariaDB), bukan otomatis
  membaca `DATABASE_URL` dari schema lagi. Lihat `backend/src/lib/prisma.ts`.
- Konsekuensi untuk testing: mock Jest sekarang menyasar path relatif
  hasil generate (`../generated/prisma/client`) dan package adapter
  (`@prisma/adapter-mariadb`), BUKAN lagi `@prisma/client` langsung.
  Konsekuensinya, unit test sekarang tetap mensyaratkan `prisma generate`
  sudah pernah berhasil dijalankan minimal sekali (supaya ts-jest punya
  tipe TypeScript yang valid untuk di-type-check), walau saat runtime
  test tetap dialihkan ke mock dan tidak pernah menyentuh MySQL asli.

### Docker MySQL: hak akses shadow database
Image resmi `mysql:8.0` dengan env `MYSQL_USER`/`MYSQL_PASSWORD` hanya
memberi user tersebut hak penuh pada database yang disebut di
`MYSQL_DATABASE`, bukan hak global. Prisma Migrate butuh membuat
"shadow database" sementara untuk mendeteksi perubahan skema, yang
butuh hak lebih luas. Solusi yang sudah diterapkan: script
`mysql-init/01-grants.sql` di-mount ke `/docker-entrypoint-initdb.d/`
di `docker-compose.yml`, isinya `GRANT ALL PRIVILEGES ON *.*` untuk
`app_user`. Ini otomatis jalan hanya saat volume data MySQL masih kosong
(container baru pertama kali dibuat). Catatan: pola GRANT ALL ini
eksplisit didokumentasikan sebagai praktik dev-only, bukan untuk
produksi (lihat komentar di file sql-nya).

### MySQL 8 caching_sha2_password: RSA public key error di driver mariadb
Saat validasi manual Sprint 1 (register/login lewat browser sungguhan),
percobaan pertama gagal dengan error Prisma yang membingungkan:
`pool failed to retrieve a connection from pool (active=0 idle=0
limit=10)`. Ini BUKAN masalah privilege/grant seperti shadow database di
atas, dan BUKAN masalah format connection string (`mysql://` otomatis
di-rewrite ke `mariadb://` oleh `@prisma/adapter-mariadb`, sudah dicek
di source code adapter-nya). Akar masalah ada di `cause` paling dalam
dari error tersebut (tidak tampil di log default `npm run dev`, perlu
skrip diagnostik terpisah yang memanggil package `mariadb` langsung
untuk melihatnya): `ER_CANNOT_RETRIEVE_RSA_KEY` - "RSA public key is not
available client side". MySQL 8 default memakai auth plugin
`caching_sha2_password`, yang mensyaratkan pertukaran kunci RSA kalau
koneksi tidak pakai SSL; driver Node `mariadb` menolak mengambil kunci
itu otomatis demi keamanan kecuali diizinkan eksplisit. Ini TIDAK muncul
saat `prisma migrate dev` atau `prisma generate` karena keduanya memakai
engine Prisma sendiri (bukan driver `mariadb` ini), jadi baru kelihatan
saat API runtime jalan, bukan saat setup/migrasi.

Solusi yang sudah diterapkan di `backend/.env`:
```
DATABASE_URL="mysql://app_user:app_password_dev@localhost:3306/reservasi_ruang?allowPublicKeyRetrieval=true"
```
Aman untuk dev lokal (koneksi ke container Docker di mesin sendiri
lewat `localhost`), bukan konfigurasi yang boleh dipakai apa adanya di
produksi tanpa TLS. Catatan tambahan: `tsx watch` TIDAK reload env var
dari `.env` secara otomatis walau filenya berubah (ia hanya watch file
source `src/`), jadi proses backend harus di-restart manual (Ctrl+C lalu
`npm run dev` lagi) setelah `.env` diubah.

### Bug kesalahan tipe TypeScript di helper cek bentrok jadwal (Sprint 2)
Saat `npm test` pertama kali dijalankan terhadap kode Sprint 2 yang baru
disalin ke Mac asli, compile TypeScript gagal (bukan test yang gagal,
tapi ts-jest tidak bisa mem-build project-nya sama sekali) dengan 3
error TS2345/TS2322 di `reservasi.controller.ts`, semuanya menunjuk ke
pemakaian `cekBentrokJadwal` dan filter `status` di `listReservasiAdmin`.

Akar masalah: interface `PembacaReservasi` di `jadwalBentrok.ts` (dibuat
supaya `cekBentrokJadwal` bisa menerima baik `prisma` biasa maupun `tx`
di dalam transaksi) mendeklarasikan field `status` bertipe `string`
polos. Tipe asli yang dihasilkan Prisma untuk `where.status` pada model
`Reservasi` adalah union literal
`StatusReservasi | EnumStatusReservasiFilter | undefined` (dari enum
`StatusReservasi` di schema), BUKAN `string` sembarang. Karena properti
`findMany` di interface itu ditulis dengan sintaks tipe fungsi (bukan
method shorthand), TypeScript memeriksa parameternya secara kontravarian
ketat (`strictFunctionTypes`) -- `string` lebih luas daripada union
literal itu, jadi tidak valid dianggap kompatibel, dan assignment
`prisma`/`tx` ke parameter bertipe `PembacaReservasi` ditolak compiler.
Bug jenis ini TIDAK bisa terdeteksi dari sandbox Claude sama sekali
(sandbox tidak bisa generate Prisma client asli), dan tidak akan
terdeteksi hanya dengan membaca kode sekilas -- baru kelihatan saat
compiler TypeScript menjalankan type-check penuh terhadap tipe hasil
generate Prisma yang sesungguhnya.

Perbaikan: import tipe `StatusReservasi` hasil generate Prisma
(`import { StatusReservasi } from "../generated/prisma/client"`) dan
pakai itu, bukan `string`, di dua tempat: `backend/src/lib/jadwalBentrok.ts`
(field `status` di interface `PembacaReservasi`), dan
`backend/src/controllers/reservasi.controller.ts` (cast
`status as StatusReservasi`, bukan `status as string`, di
`listReservasiAdmin`). Setelah perbaikan ini, ketiga error hilang dan
`npm test` lulus 30/30 di percobaan berikutnya.

### Versi paket yang dipin secara sengaja (jangan diubah tanpa alasan)
Backend: `typescript@5.6.3` (ts-jest 29.x tidak mendukung TS 7.x),
`prisma`/`@prisma/client`/`@prisma/adapter-mariadb` dipin exact ke
`7.10.1` (hindari auto-install release candidate 8.0.0-rc.x).
Frontend: `react`/`react-dom@^19.3.1`, `vite@^8.4.0`,
`@vitejs/plugin-react@^6.3.0`, `typescript@^7.0.2` (frontend tidak
terikat ts-jest, jadi boleh pakai TypeScript versi lebih baru dari
backend). Semua versi ini sudah benar-benar diuji jalan, bukan tebakan.

## Rencana Lanjutan (belum dikerjakan)

Urutan berikut mengikuti breakdown Sprint yang sudah disepakati di
`docs/tutorial/02-backlog-dan-sprint-planning.md`:

1. ~~Validasi manual Sprint 1~~ **(SUDAH SELESAI)** -- lihat "Status Saat
   Ini" di atas: register, login, listing ruang terproteksi JWT, dan
   penanganan error (duplikat email, login salah) sudah diverifikasi
   jalan lewat browser sungguhan.
2. ~~Sprint 2 - Reservasi dan Approval~~ **(SUDAH SELESAI DAN
   TERVERIFIKASI NYATA)** (PBI-04, PBI-05, PBI-06 -> FR-04, FR-05,
   FR-06) -- lihat "Status Saat Ini" di atas untuk detail lengkap:
   `npm test` 30/30 lulus (termasuk perbaikan bug tipe TypeScript di
   `cekBentrokJadwal`/`StatusReservasi`), dan validasi manual browser
   membuktikan skenario bentrok jadwal (PBI-05/NFR-04) bekerja benar
   terhadap MySQL sungguhan: approve pertama 200/APPROVED, approve
   kedua 409/CONFLICT, reject kedua dengan catatan admin tampil benar
   di "Reservasi Saya".
3. ~~Sprint 3 - Check-in, Pembatalan, Dashboard~~ **(SUDAH SELESAI DAN
   TERVERIFIKASI NYATA)** (PBI-07, PBI-08, PBI-09 -> FR-07, FR-08,
   FR-09) -- lihat "Status Saat Ini" di atas untuk detail lengkap:
   `npm test` 48/48 lulus, dan validasi manual browser membuktikan
   check-in (berhasil di dalam rentang, ditolak di luar rentang),
   pembatalan, dan dashboard utilisasi ruang semuanya bekerja benar.
   Tutorial: `docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md`.
4. ~~Testing lebih dalam~~ **(SUDAH SELESAI DAN TERVERIFIKASI NYATA,
   6 Desember 2026)** (`docs/tutorial/06-testing.md`): `npm test` ->
   48/48 lulus. `npm run test:integration` -> 4/4 lulus (smoke e2e,
   race condition approval konkuren x2 skenario, constraint @unique).
   - Infrastruktur: database MySQL terpisah `reservasi_ruang_test`,
     `backend/jest.integration.config.js` (tanpa mock, Prisma Client +
     MySQL sungguhan), `backend/tests/integration/` (4 file test),
     script `npm run test:integration`, `backend/jest.config.js`
     ditambah `testPathIgnorePatterns`.
   - **TIGA bug nyata ditemukan BERURUTAN lewat eksekusi test
     sungguhan** (bukan dari membaca kode, dan bukan sekali jalan
     mulus -- detail lengkap tiap bug ada di
     `docs/tutorial/06-testing.md` Bagian 3.1-3.3):
     1. **Bug #1**: `approveReservasi` sejak Sprint 2 memanggil
        `GET_LOCK` tapi tidak pernah memeriksa hasilnya -- perbaikan
        pertama (`lockResult[0].locked !== 1`) ternyata SALAH karena
        driver `mariadb` bisa mengembalikan nilai numerik sebagai
        `bigint` (`1n`), dan `1n !== 1` selalu `true` di JavaScript,
        jadi kode SELALU menyimpulkan lock gagal walau sebenarnya
        berhasil. Ketahuan karena bahkan smoke test (approval tunggal,
        tanpa concurrency) gagal dengan 503. Diperbaiki dengan
        `Number(...)` sebelum dibandingkan.
     2. **Bug #2**: setelah Bug #1 diperbaiki, test race condition
        (dua approval konkuren untuk jadwal bentrok) mendapat 200/200
        (seharusnya 200/409) -- lock menyerialkan URUTAN EKSEKUSI
        dengan benar, tapi pembacaan data di dalam transaksi tetap
        melihat snapshot lama di bawah isolasi default MySQL
        `REPEATABLE READ` (MVCC staleness; **[Medium confidence]**,
        tidak diverifikasi lewat instrumentasi langsung, hanya lewat
        hasil test). Diperbaiki dengan
        `{ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }`
        pada `$transaction` approve.
     3. **Bug #3 (regresi dari perbaikan Bug #2)**: `npm test` yang
        tadinya 48/48 jadi 12 gagal (500) -- `Prisma` ditambahkan ke
        import controller dari `../generated/prisma/client`, tapi
        `tests/mocks/prismaMock.js` tidak mengekspor `Prisma` sama
        sekali (cuma `PrismaClient`, `resetMockDatabase`), jadi
        `Prisma.TransactionIsolationLevel.ReadCommitted` melempar
        TypeError di bawah mock. Diperbaiki dengan menambah export
        `Prisma.TransactionIsolationLevel` ke mock.
   - Setelah ketiga perbaikan: `npm test` 48/48 DAN
     `npm run test:integration` 4/4 lulus BERSAMAAN, diverifikasi nyata.
   - Pelajaran: tidak satu pun dari ketiga bug ini pernah ketahuan dari
     48 unit test Sprint 1-3 yang sudah lulus sejak awal -- hanya
     integration test terhadap MySQL sungguhan yang mengungkapnya.
5. **Containerization penuh** (`docs/tutorial/07-containerization-docker.md`):
   **SELESAI DAN TERVERIFIKASI NYATA** (7 Desember 2026). `docker
   compose build` dan `docker compose up` berhasil untuk ketiga service
   (mysql, backend, frontend); validasi manual lewat browser terhadap
   `http://localhost:5173` berhasil untuk alur reservasi end-to-end,
   termasuk jam yang benar secara WIB. Rincian:
   - **Temuan proaktif, diverifikasi SEBELUM Docker ditulis**: `npm run
     build` backend SEBENARNYA sudah rusak sejak Sprint 1 --
     `tsconfig.json` punya `rootDir: "src"` tapi `include` juga
     mencakup `tests/` (di luar rootDir), ditolak tegas oleh `tsc`
     murni (error TS6059). Lolos selama ini karena `tsx watch` (dev)
     dan `ts-jest` (test) tidak menegakkan aturan ini seketat `tsc`.
     Diperbaiki dengan `backend/tsconfig.build.json` baru (extends
     tsconfig.json, include hanya "src"), tsconfig.json asli tidak
     diubah.
   - **Bug #1-3, ketahuan BERURUTAN lewat `docker compose up --build`
     sungguhan di Mac** (bukan dari membaca kode): (1)
     `ReferenceError: exports is not defined in ES module scope` --
     ambiguitas deteksi format modul Node, diperbaiki dengan
     `"type": "commonjs"` eksplisit di `backend/package.json`; (2)
     `SyntaxError: Cannot use 'import.meta' outside a module` --
     generator Prisma 7 `"prisma-client"` defaultnya memilih output
     ESM lepas dari `"type"` proyek, diperbaiki dengan
     `moduleFormat = "cjs"` di blok `generator client` pada
     `schema.prisma` (kode generated di-regenerate ulang di Mac,
     `npm test` 48/48 dan `npm run test:integration` 4/4 dikonfirmasi
     tetap lulus); (3) `Cannot find module './internal/class.ts'` --
     di dalam Docker, `prisma generate` dijalankan SEBELUM
     `tsconfig.json` di-`COPY` ke image, jadi generator jatuh ke
     konvensi import-path berbeda dari yang dipakai native di Mac
     (yang `tsconfig.json`-nya selalu sudah ada), diperbaiki dengan
     menukar urutan `COPY` di `Dockerfile` (tsconfig SEBELUM
     `prisma generate`). Riwayat lengkap dan cara verifikasi tiap bug:
     `docs/tutorial/07-containerization-docker.md` Bagian 3.11-3.13.
   - **Satu galat yang BUKAN bug kode**: `npm run test:integration`
     sempat gagal total dengan pool connection timeout -- didiagnosis
     lewat klarifikasi sebagai container `mysql` yang belum dinyalakan,
     bukan bug (Bagian 3.14).
   - **Bug #4, ketahuan lewat PENGGUNAAN APLIKASI di browser** (bukan
     dari `docker compose up`, dan BUKAN bug containerization --
     bug lama di fitur reservasi yang baru tersingkap sekarang):
     reservasi jam 04:30 tampil sebagai 11:30 (selisih tepat +7 jam).
     Akar masalah: `new Date(\`${tanggal}T${jamMulai}:00\`)` di
     `reservasi.controller.ts` tanpa offset zona waktu ditafsirkan
     sebagai waktu LOKAL PROSES SERVER, bukan WIB secara otomatis --
     di Mac (native) kebetulan benar karena timezone sistemnya WIB,
     di dalam container `node:24-alpine` (timezone default UTC, tidak
     di-set di manapun) jadi salah. SUDAH ADA sejak Sprint 2, baru
     tersingkap karena containerization mengubah salah satu sisi
     perbandingan (server kini UTC, browser tetap WIB). Diperbaiki
     dengan offset eksplisit `+07:00` saat membangun `Date` (bukan
     lewat `TZ` environment variable, supaya deterministik lepas dari
     environment server manapun). Diverifikasi benar: jam 05:00 masuk,
     jam 05:00 tampil. Detail: Bagian 3.15.
   - File baru: `backend/Dockerfile` (2 stage, migrate deploy otomatis
     lewat `docker-entrypoint.sh`), `backend/.dockerignore` (penting:
     mengecualikan `src/generated` supaya hasil `prisma generate` di
     dalam image tidak tertimpa file lokal Mac), `frontend/Dockerfile`
     (2 stage, nginx + SPA fallback `try_files`), `frontend/nginx.conf`,
     `frontend/.dockerignore`.
   - `backend/package.json`: `prisma` dipindah dari devDependencies ke
     dependencies (dibutuhkan CLI-nya di image produksi untuk
     `migrate deploy` saat container start); `"type": "commonjs"`
     ditambahkan (lihat Bug #1 di atas).
   - `docker-compose.yml` diperluas: service `backend` dan `frontend`
     ditambahkan. **Detail paling penting**: `DATABASE_URL` untuk
     container backend memakai host `mysql` (nama service), BUKAN
     `localhost` seperti di `backend/.env` -- gotcha klasik jaringan
     Docker Compose (dua container adalah dua "mesin" terpisah).
     `backend/.env` SENGAJA tidak diubah, tetap dipakai untuk
     `npm run dev` native di luar Docker.
   - Frontend SENGAJA tidak memakai reverse proxy -- `api.ts` tetap
     memanggil `http://localhost:3000` langsung (port backend tetap
     di-publish ke host), jadi nol perubahan kode frontend.
   - **Catatan terkait, belum diperbaiki (disengaja, di luar scope)**:
     validasi "tanggal sudah lewat" di `reservasi.controller.ts`
     memiliki kerapuhan serupa secara prinsip dengan Bug #4 (bergantung
     diam-diam pada timezone proses server), lewat mekanisme berbeda.
     Saat ini kebetulan tidak salah (tanggal-saja selalu di-parse UTC
     oleh spesifikasi JavaScript, konsisten dengan container ber-UTC).
     Ditandai untuk didiskusikan terpisah.
6. **Deployment** (`docs/tutorial/08-deployment.md`): **SELESAI DAN
   TERVERIFIKASI NYATA** (7 Desember 2026). Secret (JWT_SECRET, password
   MySQL) dipisah dari `docker-compose.yml` lewat root `.env` +
   `.env.example` (variable substitution bawaan Docker Compose), health
   check baru untuk `backend` lewat `/api/health`, `.gitignore` baru
   (proyek ini dicek belum pernah di-`git init`). `docker compose up -d
   --build` berhasil penuh untuk ketiga service, validasi manual browser
   (register, login, admin, reservasi) dan `curl /api/health` ->
   `{"status":"ok"}` semua berhasil.
   - **Bug #1, ketahuan lewat `docker compose up` sungguhan** (bukan dari
     membaca kode): password MySQL yang dipilih mengandung karakter `#`
     -- di dalam URL, `#` menandai awal *fragment identifier*, jadi
     ketika password itu ditempel ke `DATABASE_URL`, parser URL memotong
     string di situ, menyisakan host yang salah tebak (`app_user`,
     bukan `mysql`). Diverifikasi akar masalahnya lewat `docker compose
     config` (menampilkan hasil substitusi `${VARIABEL}` tanpa
     menyalakan apa pun). Diperbaiki dengan password yang hanya berisi
     huruf/angka (`openssl rand -hex 16`) + `docker compose down -v`
     untuk membersihkan volume MySQL lama yang terlanjur dibuat dengan
     kredensial salah. `.env.example` diperbarui dengan peringatan
     eksplisit soal karakter URL-reserved, supaya tidak terulang.
     Detail lengkap: `docs/tutorial/08-deployment.md` Bagian 3.5.
   - docker compose up penuh sudah terbukti sebagai bukti konsep utama
     (sesuai rencana); opsional cloud deploy (Bagian 2.7 tutorial) belum
     dicoba, tetap sebagai bonus terpisah kalau/kapan ingin dilanjutkan.
6a. **Gap ditemukan lewat penggunaan nyata (7 Desember 2026, saat
    validasi Deployment)**: TIDAK ADA cara membuat data `Ruang` baru
    selain langsung lewat SQL. `POST /api/ruang` (admin-only, lihat
    `backend/src/routes/ruang.routes.ts`) sudah ada sejak Sprint 1, TAPI
    frontend TIDAK PERNAH punya form/tombol "Tambah Ruang" untuk admin,
    dan tidak ada seed script Prisma (`prisma/seed.ts`) sama sekali.
    Selama ini tidak ketahuan karena database dev lama tidak pernah
    benar-benar kosong dari nol lagi (data ruang dari sesi-sesi awal
    tetap terbawa). Baru tersingkap sekarang karena `docker compose
    down -v` (dibutuhkan untuk perbaikan password Deployment, lihat item
    6/checklist.md) menghapus volume MySQL bersih-bersih. Unblock
    sementara: INSERT manual lewat `docker compose exec mysql mysql`.
    BELUM diputuskan/dikerjakan: form "Tambah Ruang" di
    `RuangListPage.tsx`/halaman baru (dilindungi `role === "ADMIN"` di
    frontend DAN `requireRole("ADMIN")` di backend yang sudah ada), atau
    alternatifnya `prisma/seed.ts` + `prisma db seed` untuk data awal.
    Didiskusikan dulu scope-nya sebelum dikerjakan -- BUKAN diasumsikan
    otomatis termasuk salah satu tutorial yang sudah direncanakan di
    atas.

    **Update (sesi terpisah, mulai 7 Desember 2026)**: desain gap ini
    sudah didiskusikan dan disepakati dengan Pak Farrikh (scope
    diperluas jadi "kelola ruang": form Tambah Ruang + halaman admin
    untuk menonaktifkan/mengaktifkan ruang; proteksi role ADMIN di
    frontend pakai guard eksplisit saat mount; `prisma/seed.ts` dibuat
    idempoten dan diwire otomatis ke `docker-entrypoint.sh`, bukan cuma
    manual). Tutorial prospektif lengkap (desain + kode penuh) SUDAH
    DITULIS di `docs/tutorial/09-fitur-tambah-ruang-dan-seed.md`,
    DISETUJUI Pak Farrikh, kode DITERAPKAN ke proyek nyata, dan
    SELESAI TERVERIFIKASI NYATA (7 Desember 2026): `npm test` 50/50
    lulus (48 lama + 2 baru untuk query `?semua=true`), validasi manual
    browser untuk form Tambah Ruang dan toggle aktif/nonaktif di
    halaman Kelola Ruang berhasil, guard role ADMIN di frontend
    terbukti bekerja (mahasiswa yang mengakses `/admin/ruang` langsung
    ter-redirect ke `/ruang`), dan yang paling penting -- risiko
    tertinggi di Bagian 5.3/7 tutorial (menyalin `src/` dari stage
    builder ke stage runtime `backend/Dockerfile`, plus `tsx` dipindah
    ke `dependencies`, supaya `tsx` bisa menjalankan `prisma/seed.ts`
    di dalam container produksi) TERBUKTI BEKERJA BENAR lewat
    `docker compose down -v && docker compose up -d --build` pada
    percobaan pertama: log backend menunjukkan migrate deploy berhasil
    lalu "Seed selesai: 3 ruang contoh ditambahkan." tanpa error,
    berbeda dari pola containerization/deployment sebelumnya (file 7,
    8) yang masing-masing baru jalan setelah beberapa bug nyata
    diperbaiki berurutan. Lihat `checklist.md` Sesi 10 untuk detail
    lengkap dan daftar file yang diubah. Gap item 6a sekarang tuntas
    end-to-end.
7. ~~Retrospektif dan evaluasi~~ **(SELESAI, DITULIS DAN DISETUJUI PAK
   FARRIKH)** (`docs/tutorial/10-retrospektif-dan-evaluasi.md`, diubah
   nomornya dari 09 karena file `09-fitur-tambah-ruang-dan-seed.md` kini
   menempati nomor itu -- lihat item 6a di atas): evaluasi jujur proses
   AI-assisted development ini, berisi tabel rekap 13 isu teknis nyata
   sepanjang proyek (11 ketahuan lewat kegagalan eksekusi, 2 lewat
   verifikasi proaktif), analisis pola, dan daftar item belum ditriase.
8. **Buku panduan Word** (SELESAI, 7 Desember 2026): disusun dari seri
   tutorial 01-10 + `docs/operasional-mysql.md`, direstrukturisasi jadi
   10 Bagian + Lampiran, kode berupa ringkasan + potongan kunci, sampul
   memakai logo Udinus dan nama "Dr. Eng. Farrikh Alzami, M.Kom". Dibuat
   dengan skill `docx`, diverifikasi lewat render PDF sebelum dikirim
   (dua bug ditemukan dan diperbaiki lewat verifikasi ini: bullet list
   hilang karena array tidak di-spread, dan logo sampul terpotong karena
   warisan `spacing.line` default dokumen). 24 halaman. Dikirim ke Pak
   Farrikh dan disalin ke `docs/Buku Panduan - Pengembangan Perangkat
   Lunak Berbantuan AI.docx`. Detail lengkap: `checklist.md` Sesi 11.

Item kecil belum ditriase (tidak mendesak): `npm audit` melaporkan 21
vulnerability (18 moderate, 3 high) di dependency backend. Layak dibahas
di bagian retrospektif, tidak menghalangi kelanjutan Sprint 2.

## Cara Memulai Sesi Baru

1. Minta akses folder `/Users/alzami/claude_research/ppl` (device bridge).
2. Baca file ini sampai habis.
3. Baca `docs/checklist.md` untuk status tutorial markdown.
4. Baru lanjutkan ke item pertama yang belum selesai di "Rencana Lanjutan".
