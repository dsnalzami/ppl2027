# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 6: Testing Lebih Dalam, Integration Test dengan MySQL Sungguhan

> Dokumen ini melanjutkan `05-sprint-3-checkin-pembatalan-dashboard.md`. Pastikan Sprint 1, 2, dan 3 sudah berjalan di komputer Anda (48/48 unit test lulus, dan seluruh validasi manual lewat browser sudah dilakukan) sebelum lanjut ke bagian ini.

---

## 0. Catatan Verifikasi

**STATUS: SELESAI DAN TERVERIFIKASI NYATA** (6 Desember 2026). `npm test` -> 48/48 lulus. `npm run test:integration` -> 4/4 lulus, termasuk test race condition approval konkuren terhadap MySQL sungguhan (Bagian 4.5).

Bagian ini awalnya ditulis prospektif seperti sprint-sprint sebelumnya, TAPI proses verifikasinya tidak semulus Sprint 1-3: tiga bug nyata ditemukan secara BERURUTAN, masing-masing hanya ketahuan setelah benar-benar menjalankan test terhadap MySQL sungguhan, bukan dari membaca kode. Riwayat lengkapnya didokumentasikan di Bagian 3.2-3.4 -- sengaja TIDAK dirapikan jadi seolah-olah langsung benar sejak awal, karena riwayat ini justru pelajaran paling berharga dari bagian ini: unit test bermock yang 100% lulus TIDAK membuktikan kode bebas bug concurrency, dan review kode yang hati-hati sekalipun bisa melewatkan bug yang hanya muncul saat kode benar-benar dijalankan.

---

## 1. Kenapa Integration Test Diperlukan: Apa yang Tidak Bisa Dibuktikan Mock

Seluruh 48 unit test yang sudah lulus (Sprint 1-3) berjalan terhadap `tests/mocks/prismaMock.js`, bukan MySQL sungguhan. Mock ini sangat berguna untuk kecepatan (test selesai dalam hitungan detik, tidak perlu Docker menyala), tapi punya keterbatasan yang SUDAH didokumentasikan sejak ditulis -- lihat komentar di `prismaMock.js` pada method `$queryRawUnsafe` dan `$transaction`:

> "Dipakai untuk GET_LOCK / RELEASE_LOCK di approveReservasi. Mock ini satu proses dan sinkron per panggilan (tidak ada concurrency sungguhan di dalam satu proses Jest yang berjalan --runInBand), jadi cukup kembalikan hasil 'berhasil' tanpa logika lock sungguhan. Ini TIDAK menguji perilaku lock yang sesungguhnya."

Konsekuensinya: unit test `"mengembalikan 409 jika reservasi kedua bentrok dengan reservasi pertama yang sudah disetujui lebih dulu"` (Sprint 2, `reservasi.test.ts`) memang membuktikan **logika deteksi bentrok** berjalan benar, tapi mengirim kedua approval secara **berurutan** (`await approve1` selesai dulu, baru `approve2` dikirim). Test itu TIDAK pernah membuktikan bahwa `GET_LOCK`/`RELEASE_LOCK` sungguhan di MySQL benar-benar menyerialkan dua request yang datang **bersamaan** -- justru itu inti dari NFR-04 dan alasan PBI-05 diberi estimasi setinggi PBI-01 (lihat `02-backlog-dan-sprint-planning.md`, Bagian 1.2). Mock yang selalu mengembalikan "lock berhasil" tanpa pernah benar-benar menahan proses lain membuat celah ini tidak pernah teruji.

Hal lain yang tidak bisa dibuktikan mock secara meyakinkan:

- **Constraint `@unique`** (misalnya pada `kodeCheckin`) sungguhan ditegakkan oleh MySQL, bukan cuma oleh logika aplikasi (`buatKodeCheckinUnik`) yang mengandalkan pengecekan lebih dulu.
- **Pemetaan skema** (`@map`, `@db.Date`) benar-benar menghasilkan kolom dan tipe data yang dimaksud di MySQL sungguhan, bukan cuma objek JavaScript yang kebetulan terlihat benar di memori.
- **Foreign key sungguhan**: mock tidak pernah menolak `reservasi.userId` yang tidak merujuk ke `User` yang ada, sementara MySQL sungguhan akan menolaknya.

Integration test pada bagian ini dirancang khusus untuk menutup celah-celah ini, bukan mengulang apa yang sudah dibuktikan unit test.

### 1.1 Temuan: Hasil `GET_LOCK` Tidak Pernah Diperiksa

Saat merancang integration test di atas, ditemukan satu hal di kode `approveReservasi` (`backend/src/controllers/reservasi.controller.ts`, sudah ada sejak Sprint 2 dan lulus 48/48 unit test serta tervalidasi manual) yang terlewat:

```typescript
await tx.$queryRawUnsafe("SELECT GET_LOCK(?, 10) AS locked", lockKey);
```

`GET_LOCK(nama, timeout)` di MySQL mengembalikan **1** kalau kunci berhasil diperoleh, **0** kalau gagal karena menunggu lebih dari `timeout` detik (di sini 10 detik), dan **NULL** kalau terjadi error. Baris kode di atas memanggil `GET_LOCK` tapi **tidak pernah memeriksa hasilnya** -- hasil query dibuang begitu saja, dan kode di bawahnya (baca ulang data, cek bentrok, update status) tetap berjalan seolah-olah kunci sudah pasti didapat.

Kenapa ini tidak pernah terdeteksi sebelumnya:

- **Unit test bermock** tidak bisa mendeteksinya karena mock `$queryRawUnsafe` selalu mengembalikan `[{ locked: 1 }]` tanpa syarat (lihat kutipan di atas), jadi path "lock gagal" tidak pernah benar-benar dilatih.
- **Validasi manual** di Sprint 2 (dua approval dikirim lewat browser, satu demi satu secara manual oleh manusia) juga tidak memicu kondisi ini, karena jeda waktu antara dua klik manusia jauh lebih dari cukup untuk `GET_LOCK` berhasil tanpa pernah mendekati timeout 10 detik.
- Baru kelihatan sekarang, saat merancang test yang BENAR-BENAR mengirim dua request bersamaan lewat `Promise.all` terhadap MySQL sungguhan (Bagian 4.5 di bawah) -- walau bahkan test itu sendiri hampir pasti tetap lulus walau bug ini belum diperbaiki (penjelasannya di bawah), karena pada kondisi normal `GET_LOCK` selalu berhasil jauh di bawah 10 detik.

**Dampak nyata**: pada kondisi normal (beban rendah, seperti pemakaian kampus sehari-hari), bug ini kemungkinan besar **tidak pernah terpicu** -- `GET_LOCK` akan berhasil dalam hitungan milidetik. Bug ini baru benar-benar berbahaya dalam skenario langka: kalau sesi database lain memegang kunci yang sama lebih dari 10 detik (misalnya karena bug lain, koneksi macet, atau beban sangat tinggi), approval yang gagal mendapat kunci akan tetap lanjut memproses **tanpa perlindungan lock sama sekali**, membuka kembali persis race condition yang NFR-04 dan desain named lock ini seharusnya cegah. Ini kontradiksi langsung dengan niat yang sudah dituliskan di komentar kode yang sama (`"GET_LOCK dan RELEASE_LOCK HARUS terjadi di koneksi yang sama..."`) -- niatnya sudah benar, implementasinya belum lengkap.

**Perbaikan yang diusulkan** (Bagian 3): memeriksa hasil `GET_LOCK`, dan kalau gagal (bukan 1), mengembalikan error yang jelas (503, "coba lagi") alih-alih diam-diam melanjutkan tanpa proteksi. ** Ini mengubah kode yang sudah terverifikasi -- mohon direview sebelum diterapkan.**

---

## 2. Desain Infrastruktur Test Integrasi

### 2.1 Database Test Terpisah

Integration test akan menghapus seluruh isi tabel sebelum setiap test (Bagian 2.4), supaya setiap test berjalan dari kondisi bersih dan hasilnya bisa diprediksi. Kalau ini dijalankan terhadap database `reservasi_ruang` yang sama dengan yang dipakai untuk validasi manual lewat browser, seluruh data yang baru saja Anda buat (ruang, reservasi, hasil percobaan check-in) akan ikut terhapus setiap kali `npm run test:integration` dijalankan.

Karena itu, dibuat database MySQL terpisah: **`reservasi_ruang_test`**, di container MySQL yang sama (tidak perlu container baru), hanya nama database yang berbeda. `app_user` sudah punya `GRANT ALL PRIVILEGES ON *.*` sejak Sprint 1 (lihat `mysql-init/01-grants.sql`), jadi tidak perlu grant tambahan untuk mengakses database baru ini.

### 2.2 Konfigurasi Jest Terpisah

`jest.config.js` yang sudah ada memetakan `../generated/prisma/client` dan `@prisma/adapter-mariadb` ke mock lewat `moduleNameMapper` -- ini WAJIB tetap berlaku untuk unit test (supaya tetap cepat dan tidak butuh Docker menyala), tapi JUSTRU harus TIDAK berlaku untuk integration test (supaya benar-benar memakai Prisma Client dan driver MySQL sungguhan). Karena itu dibuat file konfigurasi Jest kedua, `jest.integration.config.js`, yang tidak punya `moduleNameMapper` sama sekali, dan hanya menyasar file test di folder terpisah `tests/integration/`.

`jest.config.js` yang lama diperbarui sedikit, menambahkan `testPathIgnorePatterns`, supaya menjalankan `npm test` (unit test) tidak ikut mencoba menjalankan file di `tests/integration/` (yang butuh MySQL menyala dan akan gagal kalau tidak).

### 2.3 Override `DATABASE_URL` Lewat `setupFiles`

`backend/src/lib/prisma.ts` membaca `process.env.DATABASE_URL` **sekali**, pada saat modul itu pertama kali di-import (`new PrismaMariaDb(process.env.DATABASE_URL as string)` dieksekusi di top-level module, bukan di dalam fungsi). Supaya integration test tersambung ke `reservasi_ruang_test`, bukan `reservasi_ruang`, `process.env.DATABASE_URL` harus sudah diubah SEBELUM `lib/prisma.ts` (lewat `src/app.ts`) pertama kali di-import oleh file test mana pun.

Jest punya opsi `setupFiles` (bukan `setupFilesAfterEach`) yang berjalan tepat untuk kebutuhan ini: dieksekusi sebelum framework test dan sebelum file test itu sendiri di-require. Karena itu `jest.integration.config.js` menunjuk ke `tests/integration/env.setup.js`, sebuah file JavaScript polos (bukan TypeScript, supaya tidak bergantung pada transform ts-jest untuk langkah paling awal ini) yang mengubah `process.env.DATABASE_URL` sebelum apa pun lain terjadi.

### 2.4 Isolasi Antar Test

Setiap test integrasi memanggil fungsi `bersihkanDatabase()` di `beforeEach`, yang menghapus seluruh isi tabel `reservasi`, lalu `ruang`, lalu `user` -- urutan ini PENTING karena `reservasi` punya foreign key ke `user` dan `ruang` (lihat `schema.prisma`), jadi baris anak harus dihapus lebih dulu sebelum baris induknya, atau MySQL akan menolak penghapusan karena melanggar constraint foreign key.

### 2.5 Script `npm` Baru

`npm test` (unit test, bermock) TIDAK berubah perilakunya -- tetap cepat, tidak butuh Docker menyala, cocok dijalankan sesering mungkin selama coding. `npm run test:integration` adalah perintah BARU, terpisah, yang mensyaratkan:

- `docker compose up -d` sudah berjalan (MySQL menyala).
- Database `reservasi_ruang_test` sudah dibuat dan migrasinya sudah diterapkan (langkah manual satu kali, lihat Bagian 5).

---

## 3. Perbaikan yang Diterapkan: Memeriksa Hasil `GET_LOCK` (Bug #1 dari 3)

**Status: diterapkan dan diverifikasi.** Ini mengubah fungsi `approveReservasi` yang sudah ada sejak Sprint 2 (lihat Bagian 1.1 untuk alasan awal perbaikan ini diusulkan). Sebagaimana diceritakan di Bagian 3.2 dan 3.3, perbaikan ini BENAR tapi TIDAK CUKUP dengan sendirinya -- dua bug lain baru ketahuan setelah ini diterapkan dan diuji.

**Ubah bagian awal callback `$transaction` di `approveReservasi`, dari:**

```typescript
  const hasil = await prisma.$transaction(async (tx) => {
    // GET_LOCK dan RELEASE_LOCK HARUS terjadi di koneksi yang sama,
    // karena itu seluruh langkah berikut ini dibungkus satu $transaction
    // (Prisma menjamin satu transaksi memakai satu koneksi yang sama).
    await tx.$queryRawUnsafe("SELECT GET_LOCK(?, 10) AS locked", lockKey);

    try {
```

**menjadi (versi FINAL, setelah Bug #1 di bawah ini ditemukan dan diperbaiki -- lihat Bagian 3.1):**

```typescript
  const hasil = await prisma.$transaction(async (tx) => {
    // GET_LOCK dan RELEASE_LOCK HARUS terjadi di koneksi yang sama,
    // karena itu seluruh langkah berikut ini dibungkus satu $transaction
    // (Prisma menjamin satu transaksi memakai satu koneksi yang sama).
    const lockResult = await tx.$queryRawUnsafe<{ locked: unknown }[]>(
      "SELECT GET_LOCK(?, 10) AS locked",
      lockKey
    );

    // GET_LOCK mengembalikan 1 (berhasil), 0 (timeout setelah 10 detik),
    // atau NULL (error). Hasil ini TIDAK diperiksa sejak kode ini
    // ditulis di Sprint 2 -- ditemukan saat merancang integration test
    // (lihat Bagian 1.1). Tanpa pengecekan ini, approval tetap lanjut
    // memproses TANPA perlindungan lock kalau GET_LOCK gagal, yang
    // membuka kembali race condition yang named lock ini seharusnya
    // mencegah (NFR-04).
    //
    // Number(...) WAJIB di sini: driver mariadb bisa mengembalikan
    // nilai numerik hasil query mentah sebagai tipe JavaScript bigint
    // (mis. 1n), bukan number (1). Lihat Bagian 3.1 untuk cerita
    // lengkap kenapa ini ketahuan lewat integration test, bukan dari
    // membaca kode.
    const nilaiLocked = lockResult[0] ? Number(lockResult[0].locked) : NaN;
    if (nilaiLocked !== 1) {
      return { kind: "LOCK_TIMEOUT" } as HasilApprove;
    }

    try {
```

### 3.1 Bug #1: Perbandingan `!== 1` Salah Mendeteksi Lock yang Sebenarnya Berhasil

Penerapan PERTAMA perbaikan Bagian 3 memakai `lockResult[0].locked !== 1` apa adanya, tanpa konversi tipe. Hasilnya: `npm run test:integration` gagal, termasuk test SMOKE yang paling sederhana (satu approval tunggal, TANPA concurrency sama sekali) -- ini sinyal penting bahwa masalahnya BUKAN soal race condition, tapi soal logika dasar yang salah.

Akar masalah: driver `mariadb` (yang dipakai `@prisma/adapter-mariadb`) bisa mengembalikan nilai numerik hasil query mentah sebagai tipe JavaScript `bigint` (misalnya `1n`), bukan `number` (`1`). Di JavaScript, `1n !== 1` selalu `true` (BigInt dan Number tidak pernah dianggap sama oleh `!==`), jadi kode SELALU menyimpulkan lock gagal walau MySQL sebenarnya berhasil memberikannya. Konsekuensi lebih serius: karena `return` terjadi SEBELUM blok `try/finally` yang memanggil `RELEASE_LOCK`, lock yang sebenarnya berhasil diperoleh itu TIDAK PERNAH dilepas secara eksplisit (untungnya named lock MySQL terikat ke sesi, jadi otomatis lepas saat proses Jest berakhir -- tidak ada lock yang nyangkut permanen di server).

**Perbaikan:** bungkus dengan `Number(...)` sebelum dibandingkan, supaya tipe bigint/number/string dari driver apa pun disamakan dulu. Ini sudah tercermin di kode final Bagian 3 di atas.

### 3.2 Bug #2: Lock Benar, Tapi Pembacaan Data Tetap Basi (MVCC `REPEATABLE READ`)

Setelah Bug #1 diperbaiki, `npm test` (unit, bermock) tetap 48/48 lulus, TAPI `npm run test:integration` masih gagal -- kali ini test race condition (Bagian 4.5) mendapat **200 DAN 200** untuk dua approval yang jadwalnya bentrok (seharusnya satu 200, satu 409). Smoke test dan constraint test sudah lulus di titik ini, jadi locknya sendiri sudah benar-benar berhasil diperoleh (bukan lagi soal Bug #1) -- tapi dua approval yang semestinya saling menghalangi malah SAMA-SAMA dianggap tidak bentrok.

**Analisis** *(diberi label kepercayaan karena ini menyangkut perilaku internal MySQL yang tidak diverifikasi lewat instrumentasi langsung, hanya lewat hasil test)* **[Medium confidence]**: MySQL secara default memakai isolasi transaksi `REPEATABLE READ`. `GET_LOCK` memang menyerialkan URUTAN EKSEKUSI dua approval yang bentrok (approval kedua menunggu approval pertama selesai) -- itu bekerja benar. Tapi `GET_LOCK` TIDAK dengan sendirinya menjamin pembacaan data di approval kedua (`tx.reservasi.findUnique` dan `cekBentrokJadwal` di dalam `try` block) benar-benar melihat data TERBARU yang baru saja di-commit approval pertama. Di bawah `REPEATABLE READ`, snapshot transaksi kedua bisa sudah "dibekukan" pada titik SEBELUM ia selesai menunggu lock, sehingga walau urutan tulis sudah benar secara temporal, urutan BACA-nya tetap melihat data lama -- dua approval yang bentrok pun sama-sama lolos.

**Perbaikan:** set isolasi transaksi approve secara eksplisit ke `READ COMMITTED` (bukan default `REPEATABLE READ`), supaya setiap `SELECT` di dalam transaksi selalu membaca data terbaru yang sudah commit, bukan snapshot yang mungkin sudah usang:

```typescript
  const hasil = await prisma.$transaction(
    async (tx) => {
      // ... isi callback TIDAK berubah dari Bagian 3 di atas ...
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
  );
```

(Memerlukan tambahan `Prisma` ke import di baris atas file: `import { StatusReservasi, Prisma } from "../generated/prisma/client";`.)

Perbaikan ini diverifikasi BENAR secara empiris: setelah diterapkan, `npm run test:integration` Bagian 4.5 lulus (200/409 seperti seharusnya), bukan sekadar diasumsikan benar dari penalaran teoritis saja.

### 3.3 Bug #3: Mock Tidak Mengekspor `Prisma.TransactionIsolationLevel`

Setelah Bug #2 diperbaiki, `npm run test:integration` lulus 4/4 -- TAPI `npm test` (unit, bermock) yang sebelumnya 48/48 lulus, JUSTRU jadi 12 GAGAL dengan status 500 pada seluruh endpoint yang memanggil `approveReservasi`. Ini regresi yang jelas dari perbaikan Bagian 3.2, bukan test yang flaky.

**Akar masalah:** controller mengimpor `{ StatusReservasi, Prisma }` dari `../generated/prisma/client`. Lewat `moduleNameMapper` di `jest.config.js`, path itu diarahkan ke `tests/mocks/prismaMock.js` untuk unit test. Mock itu sebelumnya HANYA mengekspor `{ PrismaClient, resetMockDatabase }` -- tidak ada `Prisma`. Selama ini aman karena `StatusReservasi` cuma dipakai sebagai TIPE TypeScript (dihapus compiler, tidak pernah dirujuk sebagai nilai saat runtime), tapi `Prisma.TransactionIsolationLevel.ReadCommitted` di Bagian 3.2 dipakai sebagai NILAI sungguhan -- begitu `Prisma` ternyata `undefined` di bawah mock, baris itu melempar `TypeError`, dan setiap approval di unit test crash dengan 500.

**Perbaikan:** tambahkan export `Prisma.TransactionIsolationLevel` ke `prismaMock.js` (nilai stringnya tidak fungsional secara nyata di mock -- `$transaction` mock mengabaikan argumen `options` sama sekali -- yang penting cuma supaya aksesnya tidak melempar error):

```javascript
const Prisma = {
  TransactionIsolationLevel: {
    ReadUncommitted: "ReadUncommitted",
    ReadCommitted: "ReadCommitted",
    RepeatableRead: "RepeatableRead",
    Serializable: "Serializable",
  },
};

module.exports = { PrismaClient, resetMockDatabase, Prisma };
```

Setelah ini, `npm test` kembali 48/48 DAN `npm run test:integration` tetap 4/4 -- keduanya hijau bersamaan, diverifikasi nyata di Mac Pak Farrikh pada 6 Desember 2026.

**Pelajaran dari ketiga bug ini:** setiap satu diperbaiki lewat MENJALANKAN test sungguhan (bukan dari membaca kode lebih teliti), dan masing-masing baru kelihatan SETELAH perbaikan sebelumnya diterapkan -- bug #2 tersembunyi di balik bug #1, bug #3 adalah REGRESI dari perbaikan bug #2. Ini pembuktian langsung kenapa integration test terhadap database sungguhan (bukan cuma unit test bermock) bernilai: ketiga bug ini TIDAK ADA SATU PUN yang bisa ketahuan dari 48 unit test yang sudah lulus sejak Sprint 1-3.

**Tambahkan satu varian baru ke union type `HasilApprove`, dari:**

```typescript
type HasilApprove =
  | { kind: "NOT_FOUND" }
  | { kind: "INVALID_STATUS" }
  | { kind: "CONFLICT" }
  | { kind: "OK"; reservasi: unknown };
```

**menjadi:**

```typescript
type HasilApprove =
  | { kind: "NOT_FOUND" }
  | { kind: "INVALID_STATUS" }
  | { kind: "CONFLICT" }
  | { kind: "LOCK_TIMEOUT" }
  | { kind: "OK"; reservasi: unknown };
```

**Tambahkan satu `case` baru di switch penerjemah hasil, dari:**

```typescript
  switch (hasil.kind) {
    case "NOT_FOUND":
      res.status(404).json({ message: "Reservasi tidak ditemukan." });
      return;
```

**menjadi:**

```typescript
  switch (hasil.kind) {
    case "NOT_FOUND":
      res.status(404).json({ message: "Reservasi tidak ditemukan." });
      return;
    case "LOCK_TIMEOUT":
      res.status(503).json({
        message:
          "Ruang dan tanggal ini sedang diproses permintaan lain, coba setujui/tolak lagi beberapa saat lagi.",
      });
      return;
```

**Catatan kompatibilitas dengan unit test yang sudah ada:** `tests/mocks/prismaMock.js` method `$queryRawUnsafe` selalu mengembalikan `[{ locked: 1 }]` tanpa syarat (lihat kutipannya di Bagian 1), dan `Number(1)` tetap `1`, jadi `nilaiLocked !== 1` TIDAK PERNAH benar di bawah mock untuk pengecekan GET_LOCK itu sendiri. **TAPI** perbaikan Bagian 3.2 (`isolationLevel: ReadCommitted`) ternyata MEMANG mengharuskan satu perubahan di mock -- lihat Bagian 3.3: mock perlu diberi tambahan export `Prisma.TransactionIsolationLevel`, atau 12 unit test gagal dengan 500. Setelah tambahan itu, seluruh 48 unit test lulus lagi seperti semula.

---

## 4. Implementasi Test Integrasi

### 4.1 Konfigurasi Jest

**backend/jest.integration.config.js (baru):**

```javascript
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/integration/**/*.integration.test.ts"],
  setupFiles: ["<rootDir>/tests/integration/env.setup.js"],
  testTimeout: 20000,
};
```

**backend/jest.config.js (ubah, tambahkan `testPathIgnorePatterns`):**

```javascript
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  moduleNameMapper: {
    "^\\.\\./generated/prisma/client$": "<rootDir>/tests/mocks/prismaMock.js",
    "^@prisma/adapter-mariadb$": "<rootDir>/tests/mocks/prismaAdapterMock.js",
  },
  testMatch: ["**/tests/**/*.test.ts"],
  testPathIgnorePatterns: ["<rootDir>/tests/integration/"],
  clearMocks: true,
};
```

### 4.2 Override Environment untuk Test Integrasi

**backend/tests/integration/env.setup.js (baru):**

```javascript
// Dijalankan Jest SEBELUM file test integrasi mana pun di-require
// (lewat setupFiles di jest.integration.config.js). Ini satu-satunya
// titik yang mengarahkan backend/src/lib/prisma.ts ke database TEST
// terpisah (reservasi_ruang_test), bukan database development
// (reservasi_ruang) yang datanya dipakai untuk validasi manual lewat
// browser. Lihat Bagian 2.1 dan 2.3 di tutorial untuk alasannya.
process.env.DATABASE_URL =
  "mysql://app_user:app_password_dev@localhost:3306/reservasi_ruang_test?allowPublicKeyRetrieval=true";
process.env.JWT_SECRET = "rahasia-untuk-testing-integrasi";
```

### 4.3 Pembersih Database Antar Test

**backend/tests/integration/dbCleanup.ts (baru):**

```typescript
import prisma from "../../src/lib/prisma";

// Urutan penghapusan PENTING: reservasi punya foreign key ke user dan
// ruang (lihat schema.prisma), jadi harus dihapus lebih dulu sebelum
// user/ruang induknya, atau MySQL akan menolak dengan error foreign
// key constraint violation.
export async function bersihkanDatabase(): Promise<void> {
  await prisma.reservasi.deleteMany();
  await prisma.ruang.deleteMany();
  await prisma.user.deleteMany();
}
```

### 4.4 Test: Alur Utama End-to-End

**Prompt yang diberikan ke AI coding agent:**

> Buatkan integration test yang menjalankan alur lengkap lewat HTTP (supertest) terhadap MySQL sungguhan: register admin, naikkan rolenya langsung lewat Prisma Client, login, buat ruang, register dan login mahasiswa, ajukan reservasi, approve, lalu verifikasi langsung ke database bahwa baris tersimpan dengan tipe data yang benar.

**backend/tests/integration/smoke.integration.test.ts (baru):**

```typescript
import request from "supertest";
import createApp from "../../src/app";
import prisma from "../../src/lib/prisma";
import { bersihkanDatabase } from "./dbCleanup";

const app = createApp();

beforeEach(async () => {
  await bersihkanDatabase();
});

afterAll(async () => {
  await bersihkanDatabase();
  await prisma.$disconnect();
});

describe("Alur utama end-to-end terhadap MySQL sungguhan", () => {
  it("register, login, buat ruang, ajukan reservasi, dan approve berhasil lewat database nyata", async () => {
    const admin = await request(app)
      .post("/api/auth/register")
      .send({ nama: "Admin Integrasi", email: "admin.integrasi@example.com", password: "passwordAdmin123" });
    expect(admin.status).toBe(201);

    // Register tidak punya cara mengatur role lewat API (role selalu
    // default MAHASISWA, desain yang sama sejak Sprint 1), jadi di sini
    // role admin diset langsung lewat Prisma Client sungguhan, menirukan
    // cara admin pertama kali diberi hak akses secara manual (lihat
    // 03-sprint-1-setup-auth-manajemen-ruang.md Bagian 8 langkah 5).
    await prisma.user.update({ where: { id: admin.body.id }, data: { role: "ADMIN" } });

    const loginAdmin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin.integrasi@example.com", password: "passwordAdmin123" });
    expect(loginAdmin.status).toBe(200);
    const tokenAdmin = loginAdmin.body.token as string;

    await request(app)
      .post("/api/auth/register")
      .send({ nama: "Mahasiswa Integrasi", email: "mhs.integrasi@example.com", password: "passwordMhs123" });

    const loginMahasiswa = await request(app)
      .post("/api/auth/login")
      .send({ email: "mhs.integrasi@example.com", password: "passwordMhs123" });
    const tokenMahasiswa = loginMahasiswa.body.token as string;

    const ruang = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({ nama: "Ruang Integrasi", lokasi: "Gedung Test", kapasitas: 6 });
    expect(ruang.status).toBe(201);

    const besok = new Date();
    besok.setDate(besok.getDate() + 1);
    const tanggal = besok.toISOString().slice(0, 10);

    const reservasi = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa}`)
      .send({ ruangId: ruang.body.id, tanggal, jamMulai: "09:00", jamSelesai: "11:00", tujuan: "Uji integrasi" });
    expect(reservasi.status).toBe(201);
    expect(reservasi.body.status).toBe("PENDING");

    const disetujui = await request(app)
      .put(`/api/reservasi/${reservasi.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin}`)
      .send({});
    expect(disetujui.status).toBe(200);
    expect(disetujui.body.status).toBe("APPROVED");
    expect(disetujui.body.kodeCheckin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    // Memverifikasi LANGSUNG lewat Prisma Client sungguhan (bukan cuma
    // lewat respons API) bahwa baris benar-benar tersimpan di MySQL
    // dengan tipe kolom yang benar -- ini nilai tambah nyata integration
    // test dibanding unit test bermock (Bagian 1 di tutorial).
    const baris = await prisma.reservasi.findUniqueOrThrow({ where: { id: reservasi.body.id } });
    expect(baris.tanggal).toBeInstanceOf(Date);
    expect(baris.status).toBe("APPROVED");
  });
});
```

### 4.5 Test: Race Condition Approval Konkuren Sungguhan

Ini test paling penting di seluruh bagian ini -- lihat Bagian 1 untuk alasannya.

**Prompt yang diberikan ke AI coding agent:**

> Buatkan integration test yang membuat dua reservasi dengan jadwal yang bentrok di ruang dan tanggal yang sama, lalu mengirim DUA approval secara bersamaan (Promise.all, bukan berurutan) terhadap MySQL sungguhan. Verifikasi hanya satu yang berhasil (200) dan satu ditolak (409), lalu verifikasi ulang langsung ke database bahwa benar-benar hanya ada satu baris APPROVED. Tambahkan juga test kedua yang membuktikan dua approval konkuren untuk ruang/tanggal yang TIDAK bentrok tetap sama-sama berhasil, supaya terbukti lock tidak menyerialkan secara berlebihan.

**backend/tests/integration/racecondition.integration.test.ts (baru):**

```typescript
import request from "supertest";
import createApp from "../../src/app";
import prisma from "../../src/lib/prisma";
import { signToken } from "../../src/lib/jwt";
import { bersihkanDatabase } from "./dbCleanup";

const app = createApp();

async function buatUserDanRuang() {
  const admin = await prisma.user.create({
    data: { nama: "Admin Race", email: "admin.race@example.com", passwordHash: "x", role: "ADMIN" },
  });
  const mhs1 = await prisma.user.create({
    data: { nama: "Mhs Race 1", email: "mhs1.race@example.com", passwordHash: "x", role: "MAHASISWA" },
  });
  const mhs2 = await prisma.user.create({
    data: { nama: "Mhs Race 2", email: "mhs2.race@example.com", passwordHash: "x", role: "MAHASISWA" },
  });
  const ruang = await prisma.ruang.create({
    data: { nama: "Ruang Race", lokasi: "Gedung Test", kapasitas: 6 },
  });
  return { admin, mhs1, mhs2, ruang };
}

function besokISO(): string {
  const besok = new Date();
  besok.setDate(besok.getDate() + 1);
  return besok.toISOString().slice(0, 10);
}

beforeEach(async () => {
  await bersihkanDatabase();
});

afterAll(async () => {
  await bersihkanDatabase();
  await prisma.$disconnect();
});

describe("Race condition approval konkuren terhadap MySQL sungguhan (NFR-04)", () => {
  it("dari dua approval yang dikirim BERSAMAAN untuk jadwal yang bentrok, hanya satu yang berhasil", async () => {
    const { admin, mhs1, mhs2, ruang } = await buatUserDanRuang();
    const tokenAdmin = signToken({ userId: admin.id, role: "ADMIN" });
    const tanggal = besokISO();

    const req1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${signToken({ userId: mhs1.id, role: "MAHASISWA" })}`)
      .send({ ruangId: ruang.id, tanggal, jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const req2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${signToken({ userId: mhs2.id, role: "MAHASISWA" })}`)
      .send({ ruangId: ruang.id, tanggal, jamMulai: "10:00", jamSelesai: "12:00", tujuan: "B" });

    expect(req1.status).toBe(201);
    expect(req2.status).toBe(201);

    // Titik intinya: KEDUA approval dikirim BERSAMAAN lewat Promise.all,
    // bukan menunggu satu selesai dulu baru mengirim yang kedua seperti
    // unit test bermock di Sprint 2. Ini satu-satunya cara membuktikan
    // GET_LOCK/RELEASE_LOCK sungguhan di MySQL benar-benar menyerialkan
    // dua request yang datang bersamaan.
    const [approve1, approve2] = await Promise.all([
      request(app)
        .put(`/api/reservasi/${req1.body.id}/approve`)
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({}),
      request(app)
        .put(`/api/reservasi/${req2.body.id}/approve`)
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({}),
    ]);

    const statuses = [approve1.status, approve2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    // Diperiksa ulang LANGSUNG ke database (bukan cuma kode status HTTP
    // respons), untuk menyingkirkan kemungkinan keduanya ternyata
    // sama-sama tertulis APPROVED oleh race condition yang lolos.
    const approvedDiDatabase = await prisma.reservasi.findMany({
      where: { ruangId: ruang.id, status: "APPROVED" },
    });
    expect(approvedDiDatabase).toHaveLength(1);
  }, 20000);

  it("dua approval konkuren untuk ruang berbeda tetap sama-sama berhasil (lock tidak menyerialkan berlebihan)", async () => {
    const { admin, mhs1, mhs2, ruang } = await buatUserDanRuang();
    const ruangLain = await prisma.ruang.create({
      data: { nama: "Ruang Lain", lokasi: "Gedung Test", kapasitas: 6 },
    });
    const tokenAdmin = signToken({ userId: admin.id, role: "ADMIN" });
    const tanggal = besokISO();

    const req1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${signToken({ userId: mhs1.id, role: "MAHASISWA" })}`)
      .send({ ruangId: ruang.id, tanggal, jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const req2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${signToken({ userId: mhs2.id, role: "MAHASISWA" })}`)
      .send({ ruangId: ruangLain.id, tanggal, jamMulai: "09:00", jamSelesai: "11:00", tujuan: "B" });

    const [approve1, approve2] = await Promise.all([
      request(app)
        .put(`/api/reservasi/${req1.body.id}/approve`)
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({}),
      request(app)
        .put(`/api/reservasi/${req2.body.id}/approve`)
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .send({}),
    ]);

    expect(approve1.status).toBe(200);
    expect(approve2.status).toBe(200);
  }, 20000);
});
```

**Catatan jujur tentang keterbatasan test ini:** test di atas membuktikan perilaku BENAR pada kondisi normal (lock berhasil didapat, keduanya memproses secara serial untuk ruang+tanggal yang sama). Test ini TIDAK secara khusus memaksa kondisi `GET_LOCK` gagal/timeout (Bagian 1.1) -- mensimulasikan itu dengan andal membutuhkan koneksi database mentah terpisah di luar Prisma untuk menahan lock secara artifisial lebih dari 10 detik, yang menambah kerumitan dan potensi ketidakstabilan test (timing-sensitive) yang tidak sepadan dengan manfaatnya untuk skenario yang sangat jarang terjadi ini. Perbaikan di Bagian 3 tetap diterapkan sebagai pertahanan berlapis (defensive coding) berdasarkan penalaran kode, bukan dibuktikan lewat test otomatis -- ini keterbatasan yang disadari, bukan terlewat.

### 4.6 Test: Constraint `@unique` Ditegakkan MySQL Sungguhan

**backend/tests/integration/constraint.integration.test.ts (baru):**

```typescript
import prisma from "../../src/lib/prisma";
import { bersihkanDatabase } from "./dbCleanup";

beforeEach(async () => {
  await bersihkanDatabase();
});

afterAll(async () => {
  await bersihkanDatabase();
  await prisma.$disconnect();
});

describe("Constraint @unique kodeCheckin ditegakkan MySQL sungguhan (jaring pengaman terakhir)", () => {
  it("menolak insert kedua dengan kodeCheckin yang sama persis", async () => {
    const ruang = await prisma.ruang.create({
      data: { nama: "Ruang Constraint", lokasi: "Gedung Test", kapasitas: 4 },
    });
    const user = await prisma.user.create({
      data: { nama: "User Constraint", email: "user.constraint@example.com", passwordHash: "x", role: "MAHASISWA" },
    });

    const besok = new Date();
    besok.setDate(besok.getDate() + 1);
    const tanggalISO = besok.toISOString().slice(0, 10);

    await prisma.reservasi.create({
      data: {
        userId: user.id,
        ruangId: ruang.id,
        tanggal: besok,
        jamMulai: new Date(`${tanggalISO}T09:00:00`),
        jamSelesai: new Date(`${tanggalISO}T11:00:00`),
        tujuan: "A",
        status: "APPROVED",
        kodeCheckin: "ABC123",
      },
    });

    // Ini SENGAJA memakai Prisma Client langsung, bukan lewat
    // buatKodeCheckinUnik (yang memang dirancang untuk tidak pernah
    // sampai ke titik ini dalam pemakaian normal) -- test ini
    // membuktikan jaring pengaman TERAKHIR di level database, bukan
    // jalur normal aplikasi. Lihat Bagian 2.2 di
    // docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md.
    await expect(
      prisma.reservasi.create({
        data: {
          userId: user.id,
          ruangId: ruang.id,
          tanggal: besok,
          jamMulai: new Date(`${tanggalISO}T13:00:00`),
          jamSelesai: new Date(`${tanggalISO}T15:00:00`),
          tujuan: "B",
          status: "APPROVED",
          kodeCheckin: "ABC123",
        },
      })
    ).rejects.toThrow();
  });
});
```

### 4.7 Script `package.json`

**Tambahkan ke bagian `scripts` di `backend/package.json`:**

```json
    "test:integration": "jest --config jest.integration.config.js --runInBand"
```

---

## 5. Cara Menjalankan di Komputer Anda

1. Pastikan MySQL menyala: `docker compose up -d` (dari root folder proyek, bukan dari `backend/`).
2. Buat database test (sekali saja; container MySQL Anda sudah berjalan sebelumnya jadi `mysql-init/` tidak akan jalan otomatis lagi untuk perubahan baru):
   ```bash
   docker exec -it reservasi-ruang-mysql mysql -uroot -proot_password_dev \
     -e "CREATE DATABASE IF NOT EXISTS reservasi_ruang_test;"
   ```
3. Terapkan migrasi yang sudah ada ke database test tersebut (memakai `migrate deploy`, BUKAN `migrate dev`, karena skema tidak berubah, hanya perlu diterapkan ke database baru):
   ```bash
   cd backend
   DATABASE_URL="mysql://app_user:app_password_dev@localhost:3306/reservasi_ruang_test?allowPublicKeyRetrieval=true" npx prisma migrate deploy
   ```
4. Jalankan integration test:
   ```bash
   npm run test:integration
   ```
   Hasil yang diharapkan: seluruh test di Bagian 4 lulus (4 file: smoke, race condition x2 skenario, constraint).
5. Pastikan `npm test` (unit test bermock, 48 test) masih lulus semua seperti sebelumnya -- infrastruktur baru ini TIDAK boleh mengganggu unit test yang sudah ada.

---

## 6. Hasil Verifikasi Nyata (6 Desember 2026)

Dijalankan langsung di Mac Pak Farrikh, bukan di sandbox. Urutan sebenarnya (3 iterasi, bukan sekali jalan mulus):

1. **Percobaan 1** -- perbaikan Bagian 3 (versi awal, tanpa `Number(...)`) diterapkan. `npm test` -> 48/48 lulus. `npm run test:integration` -> **3 dari 4 GAGAL** (smoke 503, race condition 500/503, hanya constraint yang lulus). Diagnosis: Bug #1 (Bagian 3.1).
2. **Percobaan 2** -- `Number(...)` ditambahkan. `npm test` -> tetap 48/48. `npm run test:integration` -> smoke dan constraint lulus, TAPI race condition masih gagal (200/200, bukan 200/409). Diagnosis: Bug #2 (Bagian 3.2).
3. **Percobaan 3** -- `isolationLevel: ReadCommitted` ditambahkan. `npm run test:integration` -> **4/4 lulus**, TAPI `npm test` (unit) jadi **12 GAGAL** (regresi). Diagnosis: Bug #3 (Bagian 3.3).
4. **Percobaan 4** -- mock `prismaMock.js` ditambah export `Prisma.TransactionIsolationLevel`. Hasil akhir:
   ```
   npm test                  -> Test Suites: 4 passed, 4 total | Tests: 48 passed, 48 total
   npm run test:integration  -> Test Suites: 3 passed, 3 total | Tests: 4 passed, 4 total
   ```
   Keduanya hijau BERSAMAAN. Test race condition (Bagian 4.5) membuktikan NFR-04 benar-benar bekerja terhadap concurrency sungguhan (dua approval konkuren untuk jadwal bentrok: 200 dan 409, bukan 200/200 seperti sebelum Bug #2 diperbaiki), bukan cuma logika berurutan seperti unit test Sprint 2.

---

## Checklist Sebelum Lanjut ke Bagian Berikutnya

- [x] Perbaikan `GET_LOCK` (Bagian 3) diterapkan, termasuk dua perbaikan susulan (Bagian 3.2, 3.3) yang ketahuan lewat pengujian nyata
- [x] `npm test` (unit, 48 test) lulus semua
- [x] Database `reservasi_ruang_test` sudah dibuat dan migrasinya diterapkan
- [x] `npm run test:integration` (4 test) lulus semua, dicatat di Bagian 6 dan `research_steps.md`
- [x] Test race condition (Bagian 4.5) terbukti membedakan 200/409 yang benar untuk jadwal bentrok di bawah concurrency sungguhan (bukan 200/200 seperti sebelum Bug #2 diperbaiki)
- [x] Test constraint `@unique` (Bagian 4.6) lulus, membuktikan jaring pengaman level database bekerja
- [x] Dokumen ini diperbarui (Bagian 0, 3.1-3.3, dan 6) mencerminkan riwayat debugging sesungguhnya, bukan versi yang dirapikan
