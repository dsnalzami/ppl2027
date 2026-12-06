# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 5: Sprint 3, Check-in, Pembatalan, dan Dashboard Utilisasi

> Dokumen ini melanjutkan `04-sprint-2-reservasi-dan-approval.md`. Pastikan Sprint 1 dan Sprint 2 sudah berjalan di komputer Anda (migrasi, 30/30 unit test, dan validasi manual lewat browser skenario bentrok jadwal) sebelum lanjut ke bagian ini.

---

## 0. Catatan Verifikasi

Sama seperti Sprint 2, kode pada dokumen ini **ditulis prospektif** (ditulis dulu, belum dijalankan di Mac asli). Urutan kerja: tutorial ditulis lebih dulu secara lengkap, direview dan didiskusikan, baru setelah disetujui diterapkan ke `backend/` dan `frontend/` nyata dan diverifikasi (`npm test`, lalu validasi manual lewat browser), pada sesi kerja berikutnya. Bagian ini akan diperbarui untuk mencerminkan status verifikasi sesungguhnya setelah itu terjadi, bukan dibiarkan menyimpang diam-diam dari kode nyata (lihat `research_steps.md` untuk prinsip ini).

---

## 1. Struktur Folder Tambahan Sprint 3

Berikut file yang **baru ditambahkan atau diperbarui** di atas struktur akhir Sprint 2 (lihat Bagian 1 di `04-sprint-2-reservasi-dan-approval.md` untuk struktur sebelumnya):

```
backend/
  src/
    lib/
      kodeCheckin.ts              <- baru
    controllers/
      reservasi.controller.ts     <- diperbarui (checkinReservasi, cancelReservasi, approveReservasi)
      dashboard.controller.ts     <- baru
    routes/
      reservasi.routes.ts         <- diperbarui
      dashboard.routes.ts         <- baru
    app.ts                        <- diperbarui (mount /api/dashboard)
  tests/
    reservasi.test.ts             <- diperbarui (tambah describe checkin & cancel)
    dashboard.test.ts             <- baru
    mocks/
      prismaMock.js                <- diperbarui (operator where gte/lte/gt/lt)

frontend/
  src/
    pages/
      CheckinPage.tsx              <- baru
      DashboardPage.tsx            <- baru
      ReservasiSayaPage.tsx        <- diperbarui (tombol check-in & batalkan)
      RuangListPage.tsx            <- diperbarui (tautan navigasi)
    lib/
      api.ts                       <- diperbarui
    App.tsx                        <- diperbarui (route baru)
```

Tidak ada perubahan skema database. Kolom `kodeCheckin` dan `waktuCheckin` pada model `Reservasi` sudah ada sejak migrasi Sprint 1 (lihat catatan penyesuaian backlog di `research_steps.md`: skema tabel `reservasi` memang sengaja dirancang sejak awal untuk mengantisipasi kebutuhan Sprint 3 ini), jadi tidak perlu `prisma migrate dev` baru untuk Sprint 3.

---

## 2. Desain FR-07: Check-in dengan Kode Unik (PBI-07)

### 2.1 Kapan Kode Dibuat

FR-07 berbunyi: mahasiswa menerima kode check-in unik untuk **setiap reservasi yang disetujui**. Artinya kode baru punya makna setelah admin meng-approve, bukan sejak pengajuan pertama kali dibuat (saat status masih PENDING, reservasi bisa saja berakhir REJECTED dan kodenya tidak akan pernah dipakai). Kode karena itu dibuat di dalam `approveReservasi`, tepat saat status diubah menjadi `APPROVED`, bukan di `createReservasi`.

Konsekuensi langsung: kode dibuat **di dalam transaksi named-lock yang sama** yang sudah dibangun di Sprint 2 (Bagian 2.3 di `04-sprint-2-reservasi-dan-approval.md`). Ini kebetulan menguntungkan, bukan desain tambahan baru: karena pembuatan kode butuh cek keunikan ke tabel yang sama, menumpangkannya ke transaksi yang sudah ada menghindari perlu transaksi atau lock kedua.

### 2.2 Format Kode

Kode dibuat 6 karakter, dari alfabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (huruf kapital dan angka, SENGAJA tanpa `0`, `O`, `1`, `I` karena keempat karakter itu mudah tertukar saat dibaca manusia dari layar HP lalu diketik ulang secara manual, baik di `CheckinPage` maupun saat didiktekan lisan di lokasi ruang). Ini keputusan UX, bukan keamanan; ruang kode yang dihasilkan (32 karakter, 6 posisi = 32^6 ≈ 1,07 miliar kombinasi) tetap jauh lebih dari cukup untuk skala kampus.

Keunikan dijamin lewat kombinasi dua lapis:
- **Constraint skema**: `kodeCheckin String? @unique` (sudah ada sejak Sprint 1).
- **Pengecekan aplikasi sebelum insert**: `buatKodeCheckinUnik` mencoba generate dan cek ke database hingga 5 kali sebelum menyerah. Ini BUKAN pengganti constraint database (constraint tetap jadi jaring pengaman terakhir kalau dua approval untuk kode yang sama persis terjadi tepat bersamaan — skenario yang sudah mustahil terjadi berkat named lock Sprint 2, karena approval sendiri sudah serial per ruang+tanggal, tapi generate kode bisa saja collision dengan kode milik ruang+tanggal lain yang tidak dikunci sama sekali), hanya optimisasi supaya kegagalan constraint jarang sekali terjadi di jalur normal.

### 2.3 Rentang Waktu Check-in yang Diizinkan

FR-07 menyebut "dalam rentang waktu yang ditentukan" tanpa merinci. Keputusan konkret yang diambil di sini:

- **Batas awal**: 15 menit sebelum `jamMulai`. Alasan: memberi toleransi kedatangan lebih awal yang wajar, sambil tetap mencegah check-in jauh-jauh hari sebelum slot waktunya (yang tidak ada gunanya untuk mencatat kehadiran aktual).
- **Batas akhir**: `jamSelesai`. Setelah slot waktu reservasi berakhir, check-in ditolak -- kehadiran yang dicatat setelah slot berakhir tidak lagi mencerminkan kehadiran aktual pada rentang waktu yang dipesan.

Di luar rentang ini sistem menolak dengan 409 dan pesan yang menyebutkan alasannya (terlalu awal / sudah berakhir), bukan pesan generik, karena ini bukan kasus keamanan sensitif (berbeda dari kasus 2.4 di bawah) -- memberi tahu mahasiswa kenapa ditolak justru membantu mereka memperbaiki tindakan berikutnya.

Sistem ini **tidak** mengubah status reservasi menjadi apa pun secara otomatis kalau batas akhir terlewat tanpa check-in (tidak ada auto-cancel atau auto-mark "tidak hadir"). Itu di luar cakupan FR-07 sampai FR-09; `waktuCheckin` yang tetap `null` pada reservasi `APPROVED` yang sudah lewat jamnya sudah cukup sebagai sinyal "disetujui tapi tidak hadir" untuk kebutuhan dashboard di Bagian 4.

### 2.4 Kenapa Error "Kode Tidak Ditemukan" Dibuat Identik untuk Dua Kasus Berbeda

Endpoint check-in menerima `kodeCheckin` saja (bukan ID reservasi di URL), karena skenario pemakaiannya adalah mahasiswa mengetik atau menunjukkan kode singkat itu, bukan ID database. Ini berarti ada dua kemungkinan kegagalan "lookup":

1. Kode yang diketik memang tidak ada sama sekali di database.
2. Kode itu ada, tapi adalah milik reservasi mahasiswa LAIN.

Kedua kasus ini SENGAJA dikembalikan sebagai respons 404 yang identik ("Kode check-in tidak ditemukan."), bukan 404 untuk kasus pertama dan 403 untuk kasus kedua. Ini pola yang sama persis dengan alasan di balik pesan error login yang identik untuk email salah vs password salah (`research_steps.md`, bagian Keputusan Tetap): membedakan keduanya di respons API membuka celah enumerasi -- seseorang yang mencoba-coba kode acak bisa membedakan "kode ini valid tapi bukan milik saya" dari "kode ini sama sekali tidak ada", yang balik memberi informasi (misalnya menyingkat ruang pencarian brute-force, atau mengonfirmasi keberadaan reservasi tertentu). Prinsip yang sama diterapkan pula di `cancelReservasi` pada Bagian 3 di bawah.

---

## 3. Desain FR-08: Pembatalan oleh Mahasiswa (PBI-08)

### 3.1 Status yang Boleh Dibatalkan

FR-08: mahasiswa dapat membatalkan reservasi miliknya sendiri selama belum melewati jam mulai. Aturan konkret yang diterapkan:

- Hanya reservasi berstatus `PENDING` atau `APPROVED` yang boleh dibatalkan. Reservasi yang sudah `REJECTED` atau `CANCELLED` ditolak dengan 409 (sudah berada di status akhir, tidak ada state lanjutan yang masuk akal untuk "dibatalkan lagi").
- Reservasi yang sudah pernah check-in (`waktuCheckin` terisi) ditolak dibatalkan dengan 409 tersendiri. Begitu mahasiswa sudah check-in, slot ruang itu secara aktual sudah dipakai; "membatalkan" penggunaan yang sudah terjadi tidak punya arti operasional dan akan merusak keakuratan data `waktuCheckin` untuk dashboard di Bagian 4.
- Harus terjadi sebelum `jamMulai`. Begitu `jamMulai` terlewat, baik dipakai (check-in) maupun tidak, pembatalan tidak lagi relevan -- kalau tidak check-in dan tidak dibatalkan, itu memang akan tercatat sebagai "disetujui tapi tidak hadir" secara alami tanpa perlu aksi tambahan (lihat Bagian 2.3).

Urutan pengecekan di kode sengaja: status dulu, baru `waktuCheckin`, baru waktu. Urutan ini tidak memengaruhi correctness (semua kondisi harus independen benar), hanya memengaruhi pesan error mana yang diterima user ketika beberapa kondisi gagal sekaligus; status salah dianggap paling mendasar untuk dilaporkan lebih dulu.

### 3.2 Kenapa Error "Tidak Ditemukan" Juga Dibuat Identik di Sini

Sama seperti Bagian 2.4, `cancelReservasi` menerima ID reservasi lewat URL (`PUT /api/reservasi/:id/cancel`). Reservasi yang ID-nya tidak ada di database, dan reservasi yang ID-nya ada tapi kepunyaan mahasiswa lain, keduanya dikembalikan sebagai 404 yang identik ("Reservasi tidak ditemukan."), bukan 403 untuk kasus kedua. Alasannya sama: ID reservasi berurutan (auto-increment), sehingga kalau dibedakan 403 vs 404, seseorang bisa menebak-nebak ID lalu memastikan keberadaan reservasi milik mahasiswa lain satu per satu hanya dari kode status HTTP yang berbeda.

---

## 4. Desain FR-09: Dashboard Utilisasi Ruang (PBI-09)

### 4.1 Definisi Metrik

FR-09: admin dapat melihat dashboard ringkas berisi jumlah reservasi, tingkat check-in aktual terhadap reservasi, dan ruang dengan utilisasi tertinggi pada periode tertentu. Ini diterjemahkan menjadi satu endpoint `GET /api/dashboard/utilisasi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD` yang mengembalikan:

- `totalReservasi`: jumlah seluruh baris reservasi (semua status) pada rentang tanggal tersebut. Ini mengukur volume permintaan, termasuk yang ditolak/dibatalkan -- berguna untuk melihat apakah kapasitas ruang yang ada sudah mencukupi permintaan.
- `totalApproved`: jumlah reservasi berstatus APPROVED pada rentang tersebut. Ini acuan "penggunaan yang sah" dari ruang.
- `totalCheckin`: dari yang APPROVED, berapa yang benar-benar memiliki `waktuCheckin` terisi (hadir sungguhan).
- `tingkatCheckin`: persentase `totalCheckin` terhadap `totalApproved` (dibulatkan satu desimal), yaitu metrik utama "tingkat check-in aktual terhadap reservasi" yang diminta FR-09. Sengaja dihitung terhadap `totalApproved`, BUKAN terhadap `totalReservasi`: reservasi yang `PENDING`/`REJECTED`/`CANCELLED` memang tidak mungkin check-in sama sekali (tidak disetujui), jadi memasukkannya ke penyebut akan membuat metrik ini secara struktural selalu rendah dan tidak mencerminkan "orang yang dapat izin pakai ruang, seberapa sering benar-benar datang".
- `utilisasiPerRuang`: daftar per ruang (termasuk ruang dengan nol reservasi pada periode tersebut, supaya admin bisa lihat ruang yang kurang diminati, bukan hanya yang ramai), berisi `jumlahApproved` dan `jumlahCheckin`, diurutkan menurun berdasarkan `jumlahApproved`.
- `ruangUtilisasiTertinggi`: entri pertama dari `utilisasiPerRuang` (atau `null` kalau tidak ada ruang sama sekali), sebagai jawaban langsung atas "ruang dengan utilisasi tertinggi" tanpa memaksa frontend menghitung ulang.

### 4.2 Kenapa Agregasi Dilakukan di Kode Aplikasi, Bukan `groupBy` Prisma

Prisma mendukung `groupBy`, yang secara teori lebih efisien (agregasi dikerjakan MySQL, bukan menarik seluruh baris lalu menghitung di Node). Pendekatan itu SENGAJA tidak dipakai di sini, dengan pertimbangan konsisten dengan keputusan tetap proyek ini (`research_steps.md`): seluruh unit test proyek ini memakai mock Prisma Client in-memory (`tests/mocks/prismaMock.js`), bukan MySQL sungguhan, dan `groupBy` adalah operasi yang jauh lebih rumit untuk ditiru dengan benar oleh mock sederhana (perlu meniru `_count`, `_sum`, `having`, dan seterusnya) dibanding `findMany` biasa. Untuk skala data sebuah sistem reservasi ruang diskusi kampus (jumlah ruang puluhan, jumlah reservasi per periode paling banyak ribuan baris), menarik seluruh baris dalam rentang tanggal lalu mengagregasi di JavaScript bukan masalah performa yang nyata, dan tetap mempertahankan prinsip "test tidak butuh database hidup" tanpa menambah kerumitan mock. Ini trade-off eksplisit: kalau skala data membesar jauh di masa depan (ribuan ruang atau jutaan reservasi), `groupBy` di level database akan jadi pilihan yang lebih tepat, dan itu dicatat sebagai keterbatasan yang disadari, bukan terlewat.

### 4.3 Pembaruan Mock: Operator `where` Bergaya Rentang (`gte`/`lte`)

Konsekuensi langsung dari desain di atas: `getDashboardUtilisasi` tetap perlu memfilter *baris* berdasarkan rentang tanggal di level query (`where: { tanggal: { gte: dariParsed, lte: sampaiParsed } }`), supaya di produksi (MySQL sungguhan) pemfilteran tetap terjadi di database, bukan menarik SELURUH isi tabel `reservasi` sepanjang masa lalu ke memori Node setiap kali dashboard dibuka. Prisma asli mendukung operator ini secara native, tapi `tests/mocks/prismaMock.js` sejauh Sprint 2 hanya mendukung pencocokan kesetaraan langsung (`record[key] === value`) di fungsi `matchWhere`-nya (lihat Bagian 0 di `04-sprint-2-reservasi-dan-approval.md`).

Ini pola yang sama seperti saat Sprint 2 menambah dukungan `$transaction`/`$queryRawUnsafe` ke mock karena fitur barunya butuh itu (lihat struktur folder di Bagian 1 dokumen itu) -- mock diperbarui bertahap seiring fitur baru yang menyentuh bagian Prisma yang belum pernah dipakai sebelumnya, bukan ditulis lengkap sejak awal. `matchWhere` diperluas untuk mengenali value berbentuk objek dengan kunci `gte`/`lte`/`gt`/`lt` (subset operator Prisma yang dipakai proyek ini), dan sengaja melempar error eksplisit untuk operator lain yang belum didukung (`in`, `not`, `contains`, dst), supaya kalau suatu saat kode aplikasi diam-diam mulai memakai operator yang mock-nya tidak benar-benar mensimulasikan, test akan gagal dengan jelas alih-alih diam-diam memberi hasil yang salah.

---

## 5. Implementasi Backend: PBI-07 (Check-in)

### 5.1 Generator Kode Check-in

**Prompt yang diberikan ke AI coding agent:**

> Buatkan fungsi yang menghasilkan kode check-in acak 6 karakter, memakai alfabet huruf kapital dan angka tanpa karakter yang mudah tertukar (tanpa 0, O, 1, I), menggunakan modul `crypto` bawaan Node (`randomInt`), bukan `Math.random`.

**backend/src/lib/kodeCheckin.ts:**

```typescript
import { randomInt } from "crypto";

// Tanpa 0, O, 1, I: keempat karakter ini sering tertukar saat dibaca dari
// layar kecil lalu diketik ulang manusia. Ini keputusan keterbacaan, bukan
// keamanan -- lihat Bagian 2.2 di tutorial untuk perhitungan ruang kodenya.
const ALFABET_KODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PANJANG_KODE = 6;

// randomInt (bukan Math.random) dipakai karena ini cryptographically
// secure pseudo-random number generator bawaan Node, menghindari kode
// check-in yang bisa ditebak polanya.
export function buatKodeCheckin(): string {
  let kode = "";
  for (let i = 0; i < PANJANG_KODE; i++) {
    kode += ALFABET_KODE[randomInt(ALFABET_KODE.length)];
  }
  return kode;
}
```

### 5.2 Update `approveReservasi`: Generate Kode Saat Disetujui

Bagian ini **mengganti** fungsi `approveReservasi` di `backend/src/controllers/reservasi.controller.ts` yang sudah ada sejak Sprint 2, menambahkan generate kode check-in unik sebelum `tx.reservasi.update` di cabang `OK`. Bagian lain fungsi ini (lock, baca ulang, cek bentrok) TIDAK berubah dari Sprint 2.

**Tambahan import dan helper, taruh di atas definisi `approveReservasi`:**

```typescript
import { buatKodeCheckin } from "../lib/kodeCheckin";

// Dipanggil di dalam transaksi approve yang sudah ada (named lock Sprint
// 2), supaya pengecekan keunikan memakai koneksi/transaksi yang sama.
// Ini BUKAN pengganti constraint @unique di schema.prisma -- itu tetap
// jadi jaring pengaman terakhir, ini hanya mengurangi kemungkinan
// constraint itu benar-benar terpicu di jalur normal. Lihat Bagian 2.2.
async function buatKodeCheckinUnik(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]
): Promise<string> {
  const MAKS_PERCOBAAN = 5;
  for (let percobaan = 0; percobaan < MAKS_PERCOBAAN; percobaan++) {
    const kandidat = buatKodeCheckin();
    const sudahAda = await tx.reservasi.findUnique({ where: { kodeCheckin: kandidat } });
    if (!sudahAda) {
      return kandidat;
    }
  }
  throw new Error("Gagal membuat kode check-in unik setelah beberapa kali percobaan.");
}
```

**Di dalam `approveReservasi`, ubah cabang `OK` dari:**

```typescript
      const diperbarui = await tx.reservasi.update({
        where: { id },
        data: {
          status: "APPROVED",
          ...(catatanAdmin !== undefined && { catatanAdmin }),
        },
      });

      return { kind: "OK", reservasi: diperbarui } as HasilApprove;
```

**menjadi:**

```typescript
      const kodeCheckin = await buatKodeCheckinUnik(tx);

      const diperbarui = await tx.reservasi.update({
        where: { id },
        data: {
          status: "APPROVED",
          kodeCheckin,
          ...(catatanAdmin !== undefined && { catatanAdmin }),
        },
      });

      return { kind: "OK", reservasi: diperbarui } as HasilApprove;
```

Tidak ada perubahan lain di `approveReservasi` -- lock, baca ulang data, dan pengecekan bentrok tetap persis seperti Sprint 2.

### 5.3 Endpoint Check-in

**Prompt yang diberikan ke AI coding agent:**

> Buatkan endpoint POST /api/reservasi/checkin yang menerima { kodeCheckin } di body, dipakai oleh mahasiswa yang sudah login. Cari reservasi berdasarkan kodeCheckin, pastikan itu milik user yang login, pastikan statusnya APPROVED, pastikan belum pernah check-in, dan pastikan waktu sekarang berada dalam rentang 15 menit sebelum jamMulai sampai jamSelesai. Kalau semua syarat terpenuhi, isi waktuCheckin dengan waktu sekarang.

**Tambahkan ke `backend/src/controllers/reservasi.controller.ts`:**

```typescript
const BATAS_AWAL_CHECKIN_MENIT = 15;

export async function checkinReservasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { kodeCheckin } = req.body;

  if (!kodeCheckin || typeof kodeCheckin !== "string") {
    res.status(400).json({ message: "kodeCheckin wajib diisi." });
    return;
  }

  const reservasi = await prisma.reservasi.findUnique({ where: { kodeCheckin } });

  // Kode yang tidak ditemukan DAN kode yang ditemukan tapi milik user lain
  // SENGAJA diberi respons 404 yang identik. Lihat Bagian 2.4 di tutorial
  // untuk alasan lengkapnya (mencegah enumerasi, pola yang sama dengan
  // pesan error login di Sprint 1).
  if (!reservasi || reservasi.userId !== userId) {
    res.status(404).json({ message: "Kode check-in tidak ditemukan." });
    return;
  }

  if (reservasi.status !== "APPROVED") {
    res.status(409).json({ message: "Hanya reservasi berstatus APPROVED yang dapat check-in." });
    return;
  }

  if (reservasi.waktuCheckin) {
    res.status(409).json({ message: "Reservasi ini sudah pernah check-in." });
    return;
  }

  const sekarang = new Date();
  const batasAwal = new Date(reservasi.jamMulai.getTime() - BATAS_AWAL_CHECKIN_MENIT * 60 * 1000);

  if (sekarang < batasAwal) {
    res.status(409).json({
      message: `Check-in baru dapat dilakukan mulai ${BATAS_AWAL_CHECKIN_MENIT} menit sebelum jam mulai.`,
    });
    return;
  }

  if (sekarang > reservasi.jamSelesai) {
    res.status(409).json({ message: "Waktu check-in untuk reservasi ini sudah berakhir." });
    return;
  }

  const diperbarui = await prisma.reservasi.update({
    where: { id: reservasi.id },
    data: { waktuCheckin: sekarang },
  });

  res.status(200).json(diperbarui);
}
```

**Catatan desain:** endpoint ini sengaja TIDAK menerima ID reservasi di URL, hanya `kodeCheckin` di body. Ini mencerminkan skenario pemakaian nyata: mahasiswa tahu kode 6 karakternya, bukan ID database internal.

---

## 6. Implementasi Backend: PBI-08 (Pembatalan)

**Prompt yang diberikan ke AI coding agent:**

> Buatkan endpoint PUT /api/reservasi/:id/cancel yang hanya dapat dipakai oleh mahasiswa pemilik reservasi tersebut, hanya untuk reservasi berstatus PENDING atau APPROVED, hanya jika belum pernah check-in, dan hanya sebelum jam mulai reservasi tersebut.

**Tambahkan ke `backend/src/controllers/reservasi.controller.ts`:**

```typescript
export async function cancelReservasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const id = Number(req.params.id);

  if (Number.isNaN(id)) {
    res.status(400).json({ message: "ID reservasi tidak valid." });
    return;
  }

  const reservasi = await prisma.reservasi.findUnique({ where: { id } });

  // Sama seperti check-in (Bagian 2.4): reservasi yang tidak ada dan
  // reservasi milik user lain diberi respons 404 yang identik.
  if (!reservasi || reservasi.userId !== userId) {
    res.status(404).json({ message: "Reservasi tidak ditemukan." });
    return;
  }

  if (reservasi.status !== "PENDING" && reservasi.status !== "APPROVED") {
    res.status(409).json({ message: "Reservasi dengan status ini tidak dapat dibatalkan." });
    return;
  }

  if (reservasi.waktuCheckin) {
    res.status(409).json({ message: "Reservasi yang sudah check-in tidak dapat dibatalkan." });
    return;
  }

  if (new Date() >= reservasi.jamMulai) {
    res.status(409).json({ message: "Reservasi yang sudah melewati jam mulai tidak dapat dibatalkan." });
    return;
  }

  const diperbarui = await prisma.reservasi.update({
    where: { id },
    data: { status: "CANCELLED" },
  });

  res.status(200).json(diperbarui);
}
```

---

## 7. Implementasi Backend: PBI-09 (Dashboard Utilisasi)

### 7.1 Perbarui Mock: Dukungan Operator Rentang

**Ganti isi `tests/mocks/prismaMock.js` bagian `matchWhere`** (hanya fungsi ini yang berubah, sisa file tetap sama seperti Sprint 2) dari:

```javascript
function matchWhere(record, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (value instanceof Date) {
      return record[key] instanceof Date && record[key].getTime() === value.getTime();
    }
    return record[key] === value;
  });
}
```

**menjadi:**

```javascript
const OPERATOR_RENTANG = new Set(["gte", "lte", "gt", "lt"]);

// Operator bergaya Prisma yang dipakai di dashboard utilisasi ruang
// (Bagian 7.2 tutorial Sprint 3) untuk memfilter rentang tanggal. Sengaja
// HANYA mendukung subset ini (bukan seluruh operator Prisma seperti "in",
// "not", "contains"), dan melempar error eksplisit untuk operator lain
// yang belum didukung, supaya kalau kode aplikasi diam-diam mulai
// memakai operator yang belum disimulasikan mock ini, test gagal dengan
// jelas -- bukan diam-diam memberi hasil salah. Lihat Bagian 4.3.
function cocokkanNilai(nilaiRecord, nilaiWhere) {
  const isOperatorRentang =
    nilaiWhere !== null && typeof nilaiWhere === "object" && !(nilaiWhere instanceof Date);

  if (isOperatorRentang) {
    return Object.entries(nilaiWhere).every(([operator, batas]) => {
      if (!OPERATOR_RENTANG.has(operator)) {
        throw new Error(`Operator where "${operator}" belum didukung oleh prismaMock.js.`);
      }
      switch (operator) {
        case "gte":
          return nilaiRecord >= batas;
        case "lte":
          return nilaiRecord <= batas;
        case "gt":
          return nilaiRecord > batas;
        case "lt":
          return nilaiRecord < batas;
        default:
          return false;
      }
    });
  }

  if (nilaiWhere instanceof Date) {
    return nilaiRecord instanceof Date && nilaiRecord.getTime() === nilaiWhere.getTime();
  }

  return nilaiRecord === nilaiWhere;
}

function matchWhere(record, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => cocokkanNilai(record[key], value));
}
```

Tidak ada perubahan lain di `prismaMock.js` atau `prismaMock.d.ts` -- kelas `PrismaClient`, `$transaction`, `$queryRawUnsafe`, dan `resetMockDatabase` tetap sama seperti Sprint 2.

### 7.2 Controller Dashboard

**Prompt yang diberikan ke AI coding agent:**

> Buatkan endpoint GET /api/dashboard/utilisasi yang hanya bisa diakses admin, menerima parameter query dari dan sampai (format YYYY-MM-DD), dan mengembalikan ringkasan: total reservasi, total yang disetujui, total yang check-in, persentase tingkat check-in, serta daftar utilisasi per ruang diurutkan dari yang paling banyak disetujui.

**backend/src/controllers/dashboard.controller.ts:**

```typescript
import { Response } from "express";
import prisma from "../lib/prisma";
import { AuthenticatedRequest } from "../middleware/auth.middleware";

const FORMAT_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

interface UtilisasiRuang {
  ruangId: number;
  namaRuang: string;
  jumlahApproved: number;
  jumlahCheckin: number;
}

export async function getDashboardUtilisasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { dari, sampai } = req.query;

  if (
    typeof dari !== "string" ||
    typeof sampai !== "string" ||
    !FORMAT_TANGGAL.test(dari) ||
    !FORMAT_TANGGAL.test(sampai)
  ) {
    res.status(400).json({ message: "Parameter dari dan sampai (format YYYY-MM-DD) wajib diisi." });
    return;
  }

  const dariParsed = new Date(dari);
  const sampaiParsed = new Date(sampai);

  if (Number.isNaN(dariParsed.getTime()) || Number.isNaN(sampaiParsed.getTime())) {
    res.status(400).json({ message: "Format tanggal tidak valid." });
    return;
  }

  if (dariParsed > sampaiParsed) {
    res.status(400).json({ message: "Tanggal dari tidak boleh lebih besar dari tanggal sampai." });
    return;
  }

  // Pemfilteran rentang tanggal tetap dilakukan lewat where (gte/lte) di
  // level query, bukan menarik seluruh tabel lalu memfilter di JS,
  // supaya tetap efisien di MySQL sungguhan. Lihat Bagian 4.2-4.3 di
  // tutorial untuk kenapa agregasinya sendiri (bukan pemfilteran rentang
  // tanggalnya) yang dikerjakan di JS, bukan lewat Prisma groupBy.
  const reservasiPeriode = await prisma.reservasi.findMany({
    where: { tanggal: { gte: dariParsed, lte: sampaiParsed } },
  });

  const daftarRuang = await prisma.ruang.findMany({});

  const perRuang = new Map<number, UtilisasiRuang>();
  for (const ruang of daftarRuang) {
    perRuang.set(ruang.id, {
      ruangId: ruang.id,
      namaRuang: ruang.nama,
      jumlahApproved: 0,
      jumlahCheckin: 0,
    });
  }

  let totalApproved = 0;
  let totalCheckin = 0;

  for (const r of reservasiPeriode) {
    if (r.status !== "APPROVED") {
      continue;
    }
    totalApproved += 1;
    if (r.waktuCheckin) {
      totalCheckin += 1;
    }

    const entri = perRuang.get(r.ruangId);
    if (entri) {
      entri.jumlahApproved += 1;
      if (r.waktuCheckin) {
        entri.jumlahCheckin += 1;
      }
    }
  }

  const utilisasiPerRuang = Array.from(perRuang.values()).sort(
    (a, b) => b.jumlahApproved - a.jumlahApproved
  );

  res.status(200).json({
    periode: { dari, sampai },
    totalReservasi: reservasiPeriode.length,
    totalApproved,
    totalCheckin,
    tingkatCheckin: totalApproved === 0 ? 0 : Math.round((totalCheckin / totalApproved) * 1000) / 10,
    utilisasiPerRuang,
    ruangUtilisasiTertinggi: utilisasiPerRuang[0] ?? null,
  });
}
```

### 7.3 Routes Dashboard

**backend/src/routes/dashboard.routes.ts (baru):**

```typescript
import { Router } from "express";
import { getDashboardUtilisasi } from "../controllers/dashboard.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/utilisasi", requireAuth, requireRole("ADMIN"), getDashboardUtilisasi);

export default router;
```

### 7.4 Update Routes Reservasi dan Mount App

**backend/src/routes/reservasi.routes.ts (lengkap, menggantikan versi Sprint 2):**

```typescript
import { Router } from "express";
import {
  createReservasi,
  listReservasiSaya,
  listReservasiAdmin,
  approveReservasi,
  rejectReservasi,
  checkinReservasi,
  cancelReservasi,
} from "../controllers/reservasi.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.post("/", requireAuth, createReservasi);
router.post("/checkin", requireAuth, checkinReservasi);
router.get("/saya", requireAuth, listReservasiSaya);
router.get("/", requireAuth, requireRole("ADMIN"), listReservasiAdmin);
router.put("/:id/approve", requireAuth, requireRole("ADMIN"), approveReservasi);
router.put("/:id/reject", requireAuth, requireRole("ADMIN"), rejectReservasi);
router.put("/:id/cancel", requireAuth, cancelReservasi);

export default router;
```

**backend/src/app.ts (lengkap, menggantikan versi Sprint 2):**

```typescript
import express, { Express } from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import ruangRoutes from "./routes/ruang.routes";
import reservasiRoutes from "./routes/reservasi.routes";
import dashboardRoutes from "./routes/dashboard.routes";

function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use("/api/auth", authRoutes);
  app.use("/api/ruang", ruangRoutes);
  app.use("/api/reservasi", reservasiRoutes);
  app.use("/api/dashboard", dashboardRoutes);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  return app;
}

export default createApp;
```

---

## 8. Unit Test Backend

### 8.1 Catatan Teknik Pengujian Baru: Mengendalikan Waktu dengan Jest Fake Timers

Sprint 1 dan 2 tidak pernah perlu mengendalikan jam sistem saat test berjalan. Sprint 3 berbeda: `checkinReservasi` dan `cancelReservasi` sama-sama bergantung pada `new Date()` saat ini dibandingkan terhadap `jamMulai`/`jamSelesai` reservasi. Supaya test deterministik (tidak gagal secara acak tergantung jam berapa `npm test` kebetulan dijalankan), test yang menyentuh logika waktu memakai `jest.useFakeTimers()` dan `jest.setSystemTime(...)` untuk membekukan "sekarang" ke titik waktu tertentu, lalu `jest.useRealTimers()` di `afterEach` supaya tidak membocorkan jam palsu ke describe block lain.

### 8.2 Tambahan Test Check-in dan Pembatalan

**Tambahkan ke `backend/tests/reservasi.test.ts`** (di bawah `describe("PUT /api/reservasi/:id/reject", ...)` yang sudah ada sejak Sprint 2; import dan setup di bagian atas file TIDAK berubah):

```typescript
describe("POST /api/reservasi/checkin", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  async function buatDanApproveReservasi(
    ruangId: number,
    tanggal: string,
    jamMulai: string,
    jamSelesai: string,
    userId = 2
  ) {
    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(userId)}`)
      .send({ ruangId, tanggal, jamMulai, jamSelesai, tujuan: "Diskusi" });

    const disetujui = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    return disetujui.body;
  }

  it("menghasilkan kodeCheckin 6 karakter saat reservasi disetujui", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00");

    expect(reservasi.kodeCheckin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it("mahasiswa berhasil check-in dalam rentang waktu yang diizinkan", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00");

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T08:50:00"));

    const response = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });

    expect(response.status).toBe(200);
    expect(response.body.waktuCheckin).not.toBeNull();
  });

  it("menolak check-in lebih dari 15 menit sebelum jam mulai", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00");

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T08:00:00"));

    const response = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });

    expect(response.status).toBe(409);
  });

  it("menolak check-in setelah jam selesai", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00");

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T11:30:00"));

    const response = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });

    expect(response.status).toBe(409);
  });

  it("menolak check-in dua kali untuk kode yang sama", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00");

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T09:05:00"));

    const pertama = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });
    expect(pertama.status).toBe(200);

    const kedua = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });
    expect(kedua.status).toBe(409);
  });

  it("menolak kode check-in yang tidak ditemukan", async () => {
    const response = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: "ZZZZZZ" });

    expect(response.status).toBe(404);
  });

  it("menolak kode check-in milik mahasiswa lain (404, bukan 403, lihat Bagian 2.4)", async () => {
    const ruangId = await buatRuang();
    const reservasi = await buatDanApproveReservasi(ruangId, "2026-12-10", "09:00", "11:00", 2);

    const response = await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ kodeCheckin: reservasi.kodeCheckin });

    expect(response.status).toBe(404);
  });
});

describe("PUT /api/reservasi/:id/cancel", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("mahasiswa berhasil membatalkan reservasi PENDING miliknya sebelum jam mulai", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("CANCELLED");
  });

  it("mahasiswa berhasil membatalkan reservasi APPROVED miliknya sebelum jam mulai", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("CANCELLED");
  });

  it("menolak membatalkan reservasi milik mahasiswa lain (404, bukan 403)", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send();

    expect(response.status).toBe(404);
  });

  it("menolak membatalkan reservasi yang sudah melewati jam mulai", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T09:30:00"));

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(409);
  });

  it("menolak membatalkan reservasi yang sudah check-in", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const disetujui = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T08:55:00"));

    await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ kodeCheckin: disetujui.body.kodeCheckin });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(409);
  });

  it("menolak membatalkan reservasi yang sudah REJECTED", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/reject`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/cancel`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(409);
  });

  it("mengembalikan 404 untuk reservasi yang tidak ada", async () => {
    const response = await request(app)
      .put("/api/reservasi/999/cancel")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send();

    expect(response.status).toBe(404);
  });
});
```

### 8.3 Test Dashboard Utilisasi

**backend/tests/dashboard.test.ts (baru):**

```typescript
import request from "supertest";
import createApp from "../src/app";
import { signToken } from "../src/lib/jwt";
import { resetMockDatabase } from "./mocks/prismaMock";

process.env.JWT_SECRET = "rahasia-untuk-testing-saja";

const app = createApp();

const tokenAdmin = () => signToken({ userId: 1, role: "ADMIN" });
const tokenMahasiswa = (userId = 2) => signToken({ userId, role: "MAHASISWA" });

beforeEach(() => {
  resetMockDatabase();
});

afterEach(() => {
  jest.useRealTimers();
});

async function buatRuang(nama: string) {
  const response = await request(app)
    .post("/api/ruang")
    .set("Authorization", `Bearer ${tokenAdmin()}`)
    .send({ nama, lokasi: "Gedung A", kapasitas: 8 });
  return response.body.id as number;
}

describe("GET /api/dashboard/utilisasi", () => {
  it("mahasiswa ditolak mengakses dashboard", async () => {
    const response = await request(app)
      .get("/api/dashboard/utilisasi?dari=2026-12-01&sampai=2026-12-31")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(403);
  });

  it("menolak parameter tanggal yang tidak diisi atau tidak valid", async () => {
    const response = await request(app)
      .get("/api/dashboard/utilisasi")
      .set("Authorization", `Bearer ${tokenAdmin()}`);

    expect(response.status).toBe(400);
  });

  it("menolak jika tanggal dari lebih besar dari tanggal sampai", async () => {
    const response = await request(app)
      .get("/api/dashboard/utilisasi?dari=2026-12-31&sampai=2026-12-01")
      .set("Authorization", `Bearer ${tokenAdmin()}`);

    expect(response.status).toBe(400);
  });

  it("menghitung total, tingkat check-in, dan utilisasi per ruang dengan benar", async () => {
    const ruangA = await buatRuang("Ruang A");
    const ruangB = await buatRuang("Ruang B");

    // Ruang A: 2 APPROVED dalam periode, 1 di antaranya check-in.
    const r1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId: ruangA, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });
    const r1Approved = await request(app)
      .put(`/api/reservasi/${r1.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    const r2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ ruangId: ruangA, tanggal: "2026-12-11", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "B" });
    await request(app)
      .put(`/api/reservasi/${r2.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    // Ruang B: 1 PENDING (tidak dihitung sebagai approved), di luar periode.
    await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId: ruangB, tanggal: "2027-01-05", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "C" });

    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-10T09:05:00"));

    await request(app)
      .post("/api/reservasi/checkin")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ kodeCheckin: r1Approved.body.kodeCheckin });

    const response = await request(app)
      .get("/api/dashboard/utilisasi?dari=2026-12-01&sampai=2026-12-31")
      .set("Authorization", `Bearer ${tokenAdmin()}`);

    expect(response.status).toBe(200);
    expect(response.body.totalReservasi).toBe(2);
    expect(response.body.totalApproved).toBe(2);
    expect(response.body.totalCheckin).toBe(1);
    expect(response.body.tingkatCheckin).toBe(50);
    expect(response.body.ruangUtilisasiTertinggi.namaRuang).toBe("Ruang A");
    expect(response.body.ruangUtilisasiTertinggi.jumlahApproved).toBe(2);

    const entriRuangB = response.body.utilisasiPerRuang.find(
      (u: { namaRuang: string }) => u.namaRuang === "Ruang B"
    );
    expect(entriRuangB.jumlahApproved).toBe(0);
  });
});
```

---

## 9. Frontend: Update `api.ts`

**Tambahkan ke `frontend/src/lib/api.ts`** (field baru di interface `Reservasi` yang sudah ada, plus fungsi dan tipe baru; bagian lain file TIDAK berubah):

**Ubah interface `Reservasi` dari:**

```typescript
export interface Reservasi {
  id: number;
  userId: number;
  ruangId: number;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
  status: StatusReservasi;
  catatanAdmin: string | null;
  createdAt: string;
}
```

**menjadi:**

```typescript
export interface Reservasi {
  id: number;
  userId: number;
  ruangId: number;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
  status: StatusReservasi;
  catatanAdmin: string | null;
  kodeCheckin: string | null;
  waktuCheckin: string | null;
  createdAt: string;
}

export interface UtilisasiRuang {
  ruangId: number;
  namaRuang: string;
  jumlahApproved: number;
  jumlahCheckin: number;
}

export interface DashboardUtilisasi {
  periode: { dari: string; sampai: string };
  totalReservasi: number;
  totalApproved: number;
  totalCheckin: number;
  tingkatCheckin: number;
  utilisasiPerRuang: UtilisasiRuang[];
  ruangUtilisasiTertinggi: UtilisasiRuang | null;
}
```

**Tambahkan dua fungsi baru ke objek `reservasiApi` yang sudah ada** (setelah `reject`):

```typescript
  checkin: (kodeCheckin: string) =>
    request<Reservasi>("/api/reservasi/checkin", {
      method: "POST",
      body: JSON.stringify({ kodeCheckin }),
    }),
  cancel: (id: number) =>
    request<Reservasi>(`/api/reservasi/${id}/cancel`, {
      method: "PUT",
    }),
```

**Tambahkan objek baru di akhir file:**

```typescript
export const dashboardApi = {
  utilisasi: (dari: string, sampai: string) =>
    request<DashboardUtilisasi>(`/api/dashboard/utilisasi?dari=${dari}&sampai=${sampai}`),
};
```

---

## 10. Frontend: Update `ReservasiSayaPage.tsx`

Halaman ini (sudah ada sejak Sprint 2) diperluas dengan: menampilkan kode check-in untuk reservasi APPROVED yang belum check-in, tombol "Check-in Sekarang" yang langsung memakai kode tersebut, dan tombol "Batalkan" untuk reservasi yang masih boleh dibatalkan (lihat Bagian 3.1 untuk aturan lengkapnya -- halaman ini hanya menyembunyikan tombol untuk UX, pengecekan sesungguhnya tetap sepenuhnya di backend seperti dijelaskan pola yang sama di `04-sprint-2-reservasi-dan-approval.md` Bagian 7).

**frontend/src/pages/ReservasiSayaPage.tsx (lengkap, menggantikan versi Sprint 2):**

```tsx
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { reservasiApi, Reservasi, ApiError } from "../lib/api";

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", { year: "numeric", month: "long", day: "numeric" });
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

const LABEL_STATUS: Record<string, string> = {
  PENDING: "Menunggu Persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

const WARNA_STATUS: Record<string, string> = {
  PENDING: "bg-yellow-50 text-yellow-700",
  APPROVED: "bg-green-50 text-green-700",
  REJECTED: "bg-red-50 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-600",
};

// Hanya untuk mengatur tampilan tombol (UX semata). Keputusan yang
// sesungguhnya mengikat tetap sepenuhnya di backend (Bagian 3.1 dan 3.2
// tutorial Sprint 3) -- halaman ini boleh saja menampilkan tombol yang
// ternyata ditolak backend (misalnya karena jamMulai baru saja terlewat
// sesaat sebelum tombol diklik), dan itu wajar.
function bisaDibatalkan(r: Reservasi): boolean {
  if (r.status !== "PENDING" && r.status !== "APPROVED") return false;
  if (r.waktuCheckin) return false;
  return new Date() < new Date(r.jamMulai);
}

function bisaCheckin(r: Reservasi): boolean {
  return r.status === "APPROVED" && !r.waktuCheckin && !!r.kodeCheckin;
}

export default function ReservasiSayaPage() {
  const navigate = useNavigate();
  const [daftar, setDaftar] = useState<Reservasi[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    reservasiApi
      .listSaya()
      .then(setDaftar)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        setError("Gagal memuat reservasi.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    muatUlang();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  async function handleCheckin(r: Reservasi) {
    if (!r.kodeCheckin) return;
    setMemproses(r.id);
    setError(null);
    try {
      await reservasiApi.checkin(r.kodeCheckin);
      muatUlang();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setMemproses(null);
    }
  }

  async function handleCancel(id: number) {
    setMemproses(id);
    setError(null);
    try {
      await reservasiApi.cancel(id);
      muatUlang();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setMemproses(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Reservasi Saya</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/checkin" className="text-slate-600 underline">
              Check-in Manual
            </Link>
            <Link to="/ruang" className="text-slate-600 underline">
              Kembali ke daftar ruang
            </Link>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data reservasi...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftar.length === 0 && (
          <p className="text-sm text-slate-500">Anda belum pernah mengajukan reservasi.</p>
        )}

        <div className="space-y-3">
          {daftar.map((r) => (
            <div key={r.id} className="rounded-lg bg-white p-4 shadow">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-800">
                  {formatTanggal(r.tanggal)}, {formatJam(r.jamMulai)} - {formatJam(r.jamSelesai)}
                </span>
                <span className={`rounded px-2 py-1 text-xs font-medium ${WARNA_STATUS[r.status]}`}>
                  {LABEL_STATUS[r.status]}
                </span>
              </div>
              <p className="text-sm text-slate-600">{r.tujuan}</p>
              {r.catatanAdmin && (
                <p className="mt-1 text-xs text-slate-500">Catatan admin: {r.catatanAdmin}</p>
              )}

              {r.status === "APPROVED" && r.kodeCheckin && (
                <p className="mt-2 text-xs text-slate-500">
                  Kode check-in:{" "}
                  <span className="font-mono text-sm font-semibold text-slate-800">{r.kodeCheckin}</span>
                  {r.waktuCheckin && " (sudah check-in)"}
                </p>
              )}

              {(bisaCheckin(r) || bisaDibatalkan(r)) && (
                <div className="mt-3 flex gap-2">
                  {bisaCheckin(r) && (
                    <button
                      onClick={() => handleCheckin(r)}
                      disabled={memproses === r.id}
                      className="rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                    >
                      Check-in Sekarang
                    </button>
                  )}
                  {bisaDibatalkan(r) && (
                    <button
                      onClick={() => handleCancel(r.id)}
                      disabled={memproses === r.id}
                      className="rounded border border-red-700 px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-50"
                    >
                      Batalkan
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

---

## 11. Frontend: Halaman Check-in Manual

Halaman tambahan untuk skenario di mana mahasiswa memasukkan kode check-in secara manual (misalnya kode diteruskan lisan, atau dipakai dari perangkat kiosk bersama di dekat ruang diskusi), terpisah dari tombol cepat di `ReservasiSayaPage`.

**frontend/src/pages/CheckinPage.tsx (baru):**

```tsx
import { useState, FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { reservasiApi, ApiError } from "../lib/api";

export default function CheckinPage() {
  const navigate = useNavigate();
  const [kode, setKode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    setError(null);
    setSukses(null);
    setLoading(true);

    try {
      const reservasi = await reservasiApi.checkin(kode.trim().toUpperCase());
      setSukses(`Check-in berhasil untuk reservasi tanggal ${reservasi.tanggal}.`);
      setKode("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Check-in Manual</h1>
        <p className="text-sm text-slate-600">
          Masukkan kode check-in 6 karakter yang Anda terima setelah reservasi disetujui.
        </p>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {sukses && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">{sukses}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Kode Check-in</label>
          <input
            type="text"
            required
            maxLength={6}
            value={kode}
            onChange={(e) => setKode(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-center font-mono text-lg uppercase tracking-widest"
            placeholder="ABC123"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Memproses..." : "Check-in"}
        </button>

        <Link to="/reservasi/saya" className="block text-center text-sm text-slate-600 underline">
          Kembali ke Reservasi Saya
        </Link>
      </form>
    </div>
  );
}
```

---

## 12. Frontend: Halaman Dashboard Admin

**frontend/src/pages/DashboardPage.tsx (baru):**

```tsx
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { dashboardApi, DashboardUtilisasi, ApiError } from "../lib/api";

function tanggalHariIni(): string {
  return new Date().toISOString().slice(0, 10);
}

function tanggalNHariLalu(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [dari, setDari] = useState(tanggalNHariLalu(30));
  const [sampai, setSampai] = useState(tanggalHariIni());
  const [data, setData] = useState<DashboardUtilisasi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function muat() {
    setLoading(true);
    setError(null);
    dashboardApi
      .utilisasi(dari, sampai)
      .then(setData)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        if (err instanceof ApiError && err.status === 403) {
          setError("Hanya admin yang dapat mengakses halaman ini.");
          return;
        }
        setError("Gagal memuat data dashboard.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Dashboard Utilisasi Ruang</h1>
          <Link to="/ruang" className="text-sm text-slate-600 underline">
            Kembali ke daftar ruang
          </Link>
        </div>

        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-lg bg-white p-4 shadow">
          <div>
            <label className="block text-xs font-medium text-slate-700">Dari Tanggal</label>
            <input
              type="date"
              value={dari}
              onChange={(e) => setDari(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Sampai Tanggal</label>
            <input
              type="date"
              value={sampai}
              onChange={(e) => setSampai(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            onClick={muat}
            className="rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white"
          >
            Tampilkan
          </button>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data dashboard...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && data && (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalReservasi}</p>
                <p className="text-xs text-slate-500">Total Reservasi</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalApproved}</p>
                <p className="text-xs text-slate-500">Disetujui</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalCheckin}</p>
                <p className="text-xs text-slate-500">Check-in Aktual</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.tingkatCheckin}%</p>
                <p className="text-xs text-slate-500">Tingkat Check-in</p>
              </div>
            </div>

            {data.ruangUtilisasiTertinggi && (
              <p className="mb-4 rounded bg-slate-100 px-3 py-2 text-sm text-slate-700">
                Ruang dengan utilisasi tertinggi pada periode ini:{" "}
                <span className="font-semibold">{data.ruangUtilisasiTertinggi.namaRuang}</span> (
                {data.ruangUtilisasiTertinggi.jumlahApproved} reservasi disetujui)
              </p>
            )}

            <div className="overflow-hidden rounded-lg bg-white shadow">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-2">Ruang</th>
                    <th className="px-4 py-2">Disetujui</th>
                    <th className="px-4 py-2">Check-in</th>
                  </tr>
                </thead>
                <tbody>
                  {data.utilisasiPerRuang.map((u) => (
                    <tr key={u.ruangId} className="border-t border-slate-100">
                      <td className="px-4 py-2">{u.namaRuang}</td>
                      <td className="px-4 py-2">{u.jumlahApproved}</td>
                      <td className="px-4 py-2">{u.jumlahCheckin}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
```

---

## 13. Frontend: Routing dan Navigasi

**frontend/src/App.tsx (lengkap, menggantikan versi Sprint 2):**

```tsx
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import RuangListPage from "./pages/RuangListPage";
import ReservasiFormPage from "./pages/ReservasiFormPage";
import ReservasiSayaPage from "./pages/ReservasiSayaPage";
import ReservasiAdminPage from "./pages/ReservasiAdminPage";
import CheckinPage from "./pages/CheckinPage";
import DashboardPage from "./pages/DashboardPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/ruang" element={<RuangListPage />} />
        <Route path="/ruang/:ruangId/reservasi" element={<ReservasiFormPage />} />
        <Route path="/reservasi/saya" element={<ReservasiSayaPage />} />
        <Route path="/admin/reservasi" element={<ReservasiAdminPage />} />
        <Route path="/checkin" element={<CheckinPage />} />
        <Route path="/admin/dashboard" element={<DashboardPage />} />
      </Routes>
    </BrowserRouter>
  );
}
```

**Di `frontend/src/pages/RuangListPage.tsx`, tambahkan satu tautan navigasi untuk admin.** Ubah blok tautan di header dari:

```tsx
            {user?.role === "ADMIN" && (
              <Link to="/admin/reservasi" className="text-slate-600 underline">
                Kelola Reservasi
              </Link>
            )}
```

**menjadi:**

```tsx
            {user?.role === "ADMIN" && (
              <>
                <Link to="/admin/reservasi" className="text-slate-600 underline">
                  Kelola Reservasi
                </Link>
                <Link to="/admin/dashboard" className="text-slate-600 underline">
                  Dashboard
                </Link>
              </>
            )}
```

Sama seperti `/admin/reservasi` di Sprint 2, `/admin/dashboard` TIDAK dijaga di level routing frontend terhadap role -- keamanan sesungguhnya tetap sepenuhnya di backend lewat `requireRole("ADMIN")` (Bagian 7.3), dan `DashboardPage` sudah menangani respons 403 dengan pesan yang jelas.

---

## 14. Rencana Verifikasi Manual (Belum Dijalankan)

Sesuai Bagian 0, ini rencana yang akan dijalankan di Mac asli pada sesi berikutnya setelah tutorial ini direview dan kodenya diterapkan, bukan klaim bahwa sudah terjadi:

1. Jalankan `npm test` di `backend/`. Hasil yang diharapkan: seluruh test Sprint 1 + Sprint 2 (30 test) ditambah seluruh test baru di Bagian 8 dokumen ini lulus semua.
2. Login sebagai mahasiswa, ajukan reservasi untuk waktu yang tidak lama lagi dari sekarang (misalnya 10-15 menit ke depan, bukan tanggal jauh di masa depan seperti pada unit test, supaya rentang check-in bisa diuji nyata tanpa menunggu lama).
3. Login sebagai admin, setujui reservasi tersebut di "Kelola Reservasi". Catat kode check-in yang tampil di respons (belum ada di UI admin, lihat catatan di langkah 6 di bawah).
4. Login kembali sebagai mahasiswa, buka "Reservasi Saya". Pastikan kode check-in tampil di kartu reservasi yang APPROVED, dan tombol "Check-in Sekarang" muncul.
5. Sebelum masuk rentang 15 menit menjelang jam mulai, klik "Check-in Sekarang": harus ditolak dengan pesan "terlalu awal". Tunggu hingga masuk rentang tersebut, klik lagi: harus berhasil, kartu menunjukkan "(sudah check-in)" dan tombol "Batalkan" ikut hilang (karena `waktuCheckin` sudah terisi).
6. Catat di UI admin (`ReservasiAdminPage`) **belum pernah menampilkan** kode check-in reservasi yang disetujuinya (API mengembalikannya di body respons `approve`, tapi UI admin saat ini tidak menampilkan body respons itu ke layar) -- ini gap kecil yang sama sifatnya dengan gap `catatanAdmin` yang sudah dicatat di `research_steps.md` sejak Sprint 2, perlu didiskusikan apakah ditambahkan.
7. Buka halaman "Dashboard" dari admin, atur rentang tanggal yang mencakup reservasi di atas, pastikan angka total reservasi, disetujui, check-in, dan tingkat check-in menunjukkan nilai yang sesuai dengan yang baru saja dilakukan.
8. Uji skenario pembatalan: ajukan satu reservasi baru (jangan di-approve dulu), batalkan dari "Reservasi Saya" sebagai mahasiswa pemiliknya, pastikan statusnya berubah menjadi "Dibatalkan" dan tombol aksi hilang.
9. Catat di `checklist.md` dan `research_steps.md` setiap penyesuaian yang ternyata diperlukan selama langkah 1-8 di atas, mengikuti pola yang sama seperti penemuan isu-isu nyata di Sprint 1 dan 2 (jangan ditutup-tutupi kalau ada yang perlu diperbaiki).

---

## Checklist Sebelum Lanjut ke Bagian Berikutnya

- [ ] `npm test` di backend menghasilkan seluruh test Sprint 1 + 2 + 3 lulus, dijalankan di Mac asli (bukan hanya ditulis di dokumen ini)
- [ ] Skenario check-in (termasuk penolakan di luar rentang waktu dan penolakan check-in dua kali) sudah dicoba manual lewat browser, bukan hanya lewat unit test
- [ ] Skenario pembatalan (termasuk penolakan setelah jam mulai dan penolakan setelah check-in) sudah dicoba manual lewat browser
- [ ] Dashboard utilisasi menunjukkan angka yang masuk akal dibandingkan data yang sungguhan dibuat saat verifikasi manual
- [ ] Anda memahami kenapa kode check-in dan ID reservasi milik orang lain sama-sama direspons 404 (bukan 403) di `checkinReservasi` dan `cancelReservasi` (Bagian 2.4 dan 3.2)
- [ ] Anda memahami kenapa `tingkatCheckin` dihitung terhadap `totalApproved`, bukan `totalReservasi` (Bagian 4.1)
- [ ] Anda memahami kenapa agregasi dashboard dikerjakan di kode aplikasi (bukan `groupBy` Prisma), dan trade-off yang disadari di baliknya (Bagian 4.2)
- [ ] Dokumen ini sudah diperbarui (bagian "Catatan Verifikasi" di atas dan Bagian 14) untuk mencerminkan status verifikasi yang sesungguhnya setelah dijalankan di Mac asli
- [ ] Gap kecil UI admin yang belum menampilkan kode check-in (Bagian 14 langkah 6) sudah didiskusikan: ditambahkan di sesi berikutnya atau sengaja dibiarkan
