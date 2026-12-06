# Tutorial 10: Retrospektif dan Evaluasi

## Bagian 0: Tentang Dokumen Ini

File ini menutup seri tutorial "Vibe Coding" / AI-assisted development untuk
studi kasus Sistem Reservasi dan Check-in Ruang Diskusi Kampus. Isinya
evaluasi jujur atas keseluruhan proses, termasuk hal-hal yang sempat salah
dan harus diperbaiki di tengah jalan -- bukan versi yang dirapikan seolah
semuanya langsung benar. Ini konsisten dengan prinsip yang dipegang sejak
awal proyek: "jangan menutup-nutupi status".

Seluruh data di dokumen ini diambil dari riwayat nyata yang tercatat di
`docs/research_steps.md` dan `docs/checklist.md` sepanjang pengerjaan
proyek -- bukan rekonstruksi dari ingatan di akhir.

## Bagian 1: Ringkasan Apa yang Dibangun

Sistem reservasi dan check-in ruang diskusi dengan:
- Autentikasi (register/login, role MAHASISWA/ADMIN, JWT) -- Sprint 1.
- Manajemen ruang (CRUD terbatas, tampilan ketersediaan) -- Sprint 1,
  diperluas lagi di file 9 (Tambah Ruang, Kelola Ruang, seed data awal).
- Reservasi dengan validasi bentrok jadwal race-condition-safe (named lock
  MySQL) dan approval admin -- Sprint 2.
- Check-in dengan kode unik, pembatalan oleh mahasiswa, dashboard utilisasi
  ruang untuk admin -- Sprint 3.
- Integration test terhadap MySQL sungguhan (bukan cuma mock) -- file 6.
- Containerization penuh (Docker Compose: MySQL, backend, frontend) dan
  deployment lokal dengan secret terpisah dan health check -- file 7-8.

Semuanya diverifikasi nyata: `npm test` lulus di setiap fase, dan setiap
fitur utama divalidasi manual lewat browser sungguhan (bukan cuma lolos
unit test), bukan sekadar "kode ditulis dan diasumsikan benar".

## Bagian 2: Catatan Penting Soal Tooling yang Dipakai

`docs/checklist.md` menetapkan tool AI utama untuk seri tutorial ini adalah
GitHub Copilot Pro (gratis untuk mahasiswa/dosen terverifikasi GitHub
Education) dengan Google Gemini sebagai fallback -- supaya mahasiswa yang
mengikuti tutorial ini tanpa akses Claude tetap bisa menjalankannya.

Yang perlu digarisbawahi dengan jujur: **seluruh proses pembangunan,
debugging, dan verifikasi nyata yang dinarasikan di `research_steps.md`
dan diringkas di bagian 3-4 di bawah dikerjakan memakai Claude** (lewat
Claude Code, tersambung ke komputer Pak Farrikh lewat device bridge),
BUKAN Copilot atau Gemini. Interaksi dengan Copilot (saran inline di
editor, chat di sidebar) atau Gemini (chat terpisah, copy-paste manual ke
editor) akan terasa berbeda secara mekanis -- tidak ada konsep "device
bridge" atau sesi yang bisa membaca-tulis file proyek langsung dengan izin
eksplisit seperti di sini.

Yang TETAP berlaku lepas dari tool mana yang dipakai, dan itu yang
menjadi inti pembelajaran seri ini:
- AI, tool apa pun, tidak bisa menjalankan `docker`, `npm test`, atau
  `prisma migrate` yang sungguhan di mesin pengguna -- ia hanya bisa
  menulis kode yang *menurutnya* benar berdasarkan pola yang dipelajari.
- Breaking change pada versi library yang dirilis setelah data latih
  model (seperti Prisma 7 di proyek ini) tidak mungkin diketahui AI dari
  ingatannya saja -- harus dicoba nyata.
- Disiplin manusia membaca, menjalankan, dan melaporkan hasil apa adanya
  (termasuk kegagalan) adalah pengaman yang sama pentingnya dengan AI
  itu sendiri, berlaku untuk Copilot, Gemini, Claude, atau tool lain.

## Bagian 3: Rekap Bug Nyata yang Ditemukan Lewat Eksekusi Sungguhan

13 isu teknis nyata tercatat sepanjang proyek. 11 di antaranya HANYA
ketahuan lewat kegagalan nyata saat dieksekusi (bukan dari membaca kode);
2 ketahuan lewat verifikasi mandiri proaktif SEBELUM dicoba jalan penuh.

| # | Fase | Isu | Cara Ketahuan |
|---|---|---|---|
| 1 | Sprint 1 (setup) | Prisma 7 breaking changes (generator, output wajib, prisma.config.ts, driver adapter) | `npm install`/`prisma generate`/`migrate dev` pertama kali di Mac |
| 2 | Sprint 1 (setup) | `app_user` butuh GRANT ALL untuk shadow database | `prisma migrate dev` pertama kali |
| 3 | Sprint 1 (validasi) | `caching_sha2_password` butuh `allowPublicKeyRetrieval=true` | Validasi manual browser (register/login gagal) |
| 4 | Sprint 2 | `status: string` vs union literal `StatusReservasi` (strictFunctionTypes) | `npm test` pertama kali (compile gagal) |
| 5 | Testing | GET_LOCK: `1n !== 1` (bigint vs number) | Integration test smoke (503) |
| 6 | Testing | MVCC REPEATABLE READ: race condition test 200/200 bukan 200/409 | Integration test race condition |
| 7 | Testing | Mock tidak ekspor `Prisma.TransactionIsolationLevel` (regresi dari #6) | `npm test` (unit) setelah perbaikan #6 |
| 8 | Containerization | `tsconfig.json` rootDir/include TS6059 | Verifikasi mandiri `tsc --noEmit` (PROAKTIF, sebelum Docker ditulis) |
| 9 | Containerization | `exports is not defined` (ambiguitas format modul) | `docker compose up --build` |
| 10 | Containerization | `Cannot use import.meta outside a module` | `docker compose up --build` (lanjutan #9) |
| 11 | Containerization | `Cannot find module './internal/class.ts'` (urutan COPY) | `docker compose up --build` (lanjutan #10) |
| 12 | Containerization | Timezone +7 jam (server UTC vs WIB), bug lama sejak Sprint 2 | Penggunaan aplikasi nyata di browser |
| 13 | Deployment | Password mengandung `#` memotong `DATABASE_URL` di parser URL | `docker compose up -d --build` |

Catatan: item 6a (file 9, Tambah Ruang/Kelola Ruang/Seed) TIDAK menambah
baris baru ke tabel ini -- risiko tertinggi yang ditandai eksplisit di
tutorialnya (menyalin `src/` ke stage runtime, memindah `tsx` ke
dependencies) justru berhasil di percobaan pertama, satu-satunya fase
besar dengan rekor itu. Satu insiden terpisah sempat terjadi (halaman
`/admin/ruang` kosong) tapi itu kesalahan prosedur menjalankan (lupa
rebuild image frontend), bukan bug kode, jadi tidak dihitung di tabel ini.

## Bagian 4: Pola yang Berulang dan Kenapa Itu Terjadi

### 4.1 Sandbox/verifikasi statis tidak cukup

Sandbox tempat Claude bekerja tidak bisa menjalankan Docker, `npm install`
penuh, atau terhubung ke domain unduhan binary Prisma
(`binaries.prisma.sh`). Ini bukan batasan sepele -- 11 dari 13 isu di
tabel di atas HANYA bisa ketahuan lewat eksekusi nyata di mesin asli,
tidak satu pun bisa ditemukan dari sandbox Claude sendiri sekeras apa pun
kode dibaca ulang. Dua pengecualian (#1 dan #8) ketahuan justru karena ada
langkah verifikasi mandiri di LUAR sandbox standar (membaca dokumentasi
resmi versi yang dipakai, atau menjalankan `tsc` di lingkungan Node
terpisah) -- bukan dari sandbox itu sendiri.

### 4.2 Kebanyakan bug BUKAN kesalahan logika, tapi ketidakcocokan lingkungan/versi

Dari 13 isu, hanya segelintir yang benar-benar "logika salah" dalam arti
klasik (misalnya #4: tipe data yang terlalu longgar; #12: asumsi timezone
implisit). Mayoritas (Prisma 7 breaking changes, grant MySQL, format
modul Node, urutan COPY di Dockerfile, karakter reserved di URL) adalah
ketidakcocokan antara kode yang ditulis dan detail lingkungan eksekusi
sesungguhnya -- kategori yang secara struktural paling sulit diantisipasi
AI murni dari pola yang dipelajarinya, karena jawabannya bergantung pada
perilaku spesifik versi software, bukan pada logika program itu sendiri.

### 4.3 Disiplin manusia-di-tengah sebagai pengaman, bukan formalitas

Alur kerja yang dipegang konsisten sepanjang proyek: Claude menulis kode,
Pak Farrikh menjalankan perintah sungguhan dan menempel hasil/error apa
adanya ke chat, Claude membaca dan memperbaiki. Pola ini BUKAN basa-basi
proses -- tanpa langkah "tempel error apa adanya", ke-13 isu di atas tidak
akan pernah ketahuan, dan proyek akan terlihat "selesai" di atas kertas
padahal rusak saat benar-benar dipakai. Satu contoh paling eksplisit:
Testing Lebih Dalam (file 6) menemukan GET_LOCK yang hasilnya tidak pernah
diperiksa di kode Sprint 2 yang SUDAH lulus 48 unit test dan SUDAH
divalidasi manual sebelumnya -- bukti bahwa "sudah lolos test" dan "sudah
divalidasi manual" pun tidak menjamin tidak ada bug tersembunyi kalau jenis
pengujiannya (unit test bermock, bukan integration test terhadap database
sungguhan dengan concurrency nyata) tidak menyentuh jenis kegagalan itu.

## Bagian 5: Disiplin yang Dipegang Sepanjang Proyek

Prinsip-prinsip ini (dari `research_steps.md`, "Keputusan Tetap") yang
membedakan proses ini dari "vibe coding" populer yang hanya delegasi penuh
tanpa verifikasi:

- SEMUA kode hasil AI dibaca dan dipahami sebelum diterapkan -- tidak ada
  commit tanpa baca.
- Pola keamanan baku di setiap kode baru: role tidak pernah diambil dari
  request body (cegah privilege escalation), pesan error login identik
  untuk email/password salah (cegah user enumeration), password di-hash
  bcrypt, endpoint dilindungi JWT kecuali login/register.
- Testing berlapis: unit test bermock (cepat, tidak butuh database hidup)
  DAN integration test terhadap MySQL sungguhan (lambat tapi menangkap
  kegagalan yang mock tidak bisa simulasikan, seperti #5 dan #6 di tabel).
- Tutorial ditulis prospektif dulu (desain + kode lengkap), baru direview
  dan didiskusikan manusia, baru diterapkan ke kode nyata setelah
  disetujui -- bukan Claude langsung mengubah kode produksi tanpa jeda
  review.
- Temuan yang berpotensi perlu perbaikan (misalnya GET_LOCK yang tidak
  diperiksa hasilnya, ditemukan saat merancang test di file 6) dilaporkan
  dulu sebelum ditambal, bukan diam-diam diperbaiki.

## Bagian 6: Apa yang Berjalan Baik

- Setiap fase besar (Sprint, Testing, Containerization, Deployment, item
  6a) berakhir dengan validasi manual lewat browser sungguhan, bukan
  berhenti di "unit test lulus". Ini yang mengungkap bug #12 (timezone),
  yang tidak akan pernah ketahuan dari unit test manapun.
- Pola belajar antar-fase terlihat nyata: bug #4 (Sprint 2, tipe
  `status: string`) membuat Sprint 3 secara proaktif memakai pola
  interface yang lebih ketat (`PembuatKodeCheckin`) untuk menghindari
  masalah serupa sebelum dicoba -- dan berhasil, tidak ada bug tipe baru
  di Sprint 3. Pola serupa di file 9 (item 6a): risiko packaging Docker
  ditandai eksplisit sebelum dicoba, dan berhasil di percobaan pertama,
  kontras dengan file 7-8 yang masing-masing butuh beberapa putaran
  perbaikan.
- Gap yang ditemukan lewat penggunaan nyata (bukan lewat kode yang salah,
  tapi cakupan yang kurang -- seperti item 6a: tidak ada cara mengisi
  data Ruang tanpa SQL manual) ditangani dengan proses yang sama
  disiplinnya seperti bug kode: didiskusikan dulu scope-nya, baru ditulis
  tutorial prospektif, baru diterapkan setelah disetujui.

## Bagian 7: Apa yang Bisa Diperbaiki

- **Gap cakupan UI yang dibiarkan terbuka tanpa keputusan eksplisit**:
  field teks `catatanAdmin` di halaman approve/reject admin (dicatat sejak
  Sprint 2) dan tampilan kode check-in di UI admin setelah approve
  (dicatat sejak Sprint 3) -- keduanya sudah didukung backend/API client,
  tapi tidak pernah diputuskan jadi dikerjakan atau sengaja tidak. Ini pola
  yang berisiko terulang seperti item 6a (ditemukan mendadak lewat
  penggunaan nyata di kemudian hari) kalau terus dibiarkan tanpa keputusan.
- **Verifikasi proaktif baru dilakukan 2 dari 13 kali** (#1 dan #8).
  Kedua kasus itu membuktikan sebagian isu BISA ditangkap sebelum gagal
  nyata (membaca dokumentasi resmi versi yang dipakai, menjalankan
  `tsc --noEmit` di lingkungan terpisah) -- pola ini baru dipakai di fase
  Containerization dan seterusnya, bukan sejak awal. Kalau dipakai lebih
  konsisten sejak Sprint 1, sebagian dari 11 bug "ditemukan lewat
  kegagalan" berpotensi berkurang jadi "ditemukan lewat verifikasi
  mandiri" -- meski tidak semua bisa dihindari begitu saja (#5 dan #6,
  soal concurrency dan isolasi transaksi MySQL, secara inheren butuh
  eksekusi nyata dengan beban konkuren, bukan sekadar baca dokumentasi).
- **`npm audit` melaporkan 21 vulnerability** (18 moderate, 3 high) di
  dependency backend, dicatat sejak `research_steps.md` tapi tidak pernah
  ditriase lebih lanjut sepanjang proyek (lihat Bagian 8).

## Bagian 8: Item yang Belum Ditriase

- `npm audit`: 21 vulnerability (18 moderate, 3 high) di dependency
  backend. Belum diperiksa apakah ini vulnerability yang relevan untuk
  jalur eksekusi proyek ini (banyak advisory npm audit berasal dari
  devDependency transitif yang tidak pernah tereksekusi di produksi) atau
  genuinely perlu di-patch. Langkah lanjutan yang disarankan: jalankan
  `npm audit` sungguhan di Mac, baca detail tiap advisory high-severity
  satu per satu (bukan langsung `npm audit fix --force`, yang bisa
  menaikkan versi paket yang sudah sengaja dipin, lihat
  `research_steps.md` bagian "Versi paket yang dipin secara sengaja").
- Field `catatanAdmin` dan tampilan kode check-in di UI admin (lihat
  Bagian 7) -- perlu keputusan eksplisit, bukan dibiarkan menggantung.
- Validasi "tanggal sudah lewat" di `reservasi.controller.ts` punya
  kerapuhan yang sama secara prinsip dengan bug #12 (bergantung diam-diam
  pada timezone proses server), lewat mekanisme berbeda -- saat ini
  kebetulan tidak salah, tapi ditandai sejak file 7 untuk didiskusikan
  terpisah, belum pernah ditindaklanjuti.
- Opsi deployment ke cloud sungguhan (dibahas konseptual di Bagian 2.7
  `08-deployment.md`) belum pernah dicoba -- tetap sebagai bonus terpisah
  kalau/kapan ingin dilanjutkan.

## Bagian 9: Kesimpulan untuk Mahasiswa

Pelajaran inti dari seluruh proses ini bukan "AI bisa menulis kode", tapi:
AI menulis kode yang *terlihat* benar berdasarkan pola yang dipelajarinya,
dan sebagian besar dari pola itu akurat. Yang tidak bisa dijamin AI sendiri
adalah kecocokannya dengan detail lingkungan eksekusi yang sesungguhnya --
versi library yang baru rilis, konfigurasi MySQL, format modul Node di
dalam container, bahkan karakter yang dipilih untuk password. 11 dari 13
isu nyata di proyek ini ada di kategori itu, dan tidak satu pun ketahuan
dari membaca kode, betapa pun telitinya.

Disiplin yang membuat proses ini "AI-assisted development", bukan "vibe
coding" naif, bukan pada seberapa canggih AI yang dipakai (Copilot, Gemini,
atau Claude sekalipun), tapi pada tiga hal yang bisa ditiru siapa pun:
jalankan kodenya sungguhan, baca hasilnya (termasuk kegagalan) apa adanya,
dan jangan anggap "lolos test" sebagai bukti tunggal bahwa sesuatu benar.
