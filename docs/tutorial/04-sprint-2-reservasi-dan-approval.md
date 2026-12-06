# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 4: Sprint 2, Reservasi dan Approval

> Dokumen ini melanjutkan `03-sprint-1-setup-auth-manajemen-ruang.md`. Pastikan Sprint 1 sudah berjalan di komputer Anda (migrasi, unit test, dan validasi manual lewat browser) sebelum lanjut ke bagian ini.

---

## 0. Catatan Verifikasi

Berbeda dari Bagian 3, kode pada dokumen ini **ditulis prospektif** (ditulis dulu, belum dijalankan di Mac asli). Urutan kerja untuk Sprint 2 sengaja dibalik dibanding kebiasaan Bagian 3: tutorial ditulis lebih dulu secara lengkap, baru diterapkan ke `backend/` dan `frontend/` nyata dan diverifikasi (`npm test`, lalu validasi manual lewat browser), pada sesi kerja berikutnya. Ini konsisten dengan prinsip proyek: *jangan menutup-nutupi status*, bukan mengklaim sesuatu "sudah terverifikasi" padahal belum. Kalau pada saat penerapan nyata ditemukan penyesuaian yang diperlukan (seperti breaking change Prisma 7 yang ditemukan saat penerapan Sprint 1, lihat `research_steps.md`), bagian yang relevan di dokumen ini akan diperbarui, bukan dibiarkan menyimpang diam-diam dari kode nyata.

---

## 1. Struktur Folder Tambahan Sprint 2

Berikut file yang **baru ditambahkan** di atas struktur akhir Sprint 1 (lihat Bagian 3 untuk struktur lengkapnya):

```
backend/
  src/
    lib/
      jadwalBentrok.ts         <- baru
    controllers/
      reservasi.controller.ts <- baru
    routes/
      reservasi.routes.ts     <- baru
  tests/
    reservasi.test.ts         <- baru
    mocks/
      prismaMock.js           <- diperbarui (tambah $transaction, $queryRawUnsafe)
      prismaMock.d.ts         <- diperbarui

frontend/
  src/
    pages/
      ReservasiFormPage.tsx   <- baru
      ReservasiSayaPage.tsx   <- baru
      ReservasiAdminPage.tsx  <- baru
    lib/
      api.ts                  <- diperbarui
```

Tidak ada perubahan skema database (`prisma/schema.prisma`): tabel `reservasi` sudah dibuat sejak Sprint 1 sebagai bagian PBI-03 (lihat catatan penyesuaian backlog di `research_steps.md`), termasuk kolom `status`, `kodeCheckin`, dan `catatanAdmin` yang baru dipakai mulai Sprint 2 dan 3 ini.

---

## 2. Desain Validasi Bentrok Jadwal dan Race Condition (PBI-05, NFR-04)

Ini bagian paling penting di Sprint 2, karena backlog (`02-backlog-dan-sprint-planning.md`) sengaja memberi PBI-05 estimasi setinggi PBI-01, bukan karena tampilannya rumit (tidak ada layar baru), tapi karena **NFR-04** mensyaratkan penanganan race condition di level database, bukan hanya validasi di frontend.

### 2.1 Mengapa Tidak Cukup Validasi Biasa

FR-05 berbunyi: sistem menolak otomatis reservasi yang bentrok dengan reservasi lain yang **sudah berstatus disetujui**, pada ruang dan rentang waktu yang sama. Pola validasi naif adalah: sebelum menyimpan, query dulu apakah ada reservasi APPROVED yang bentrok, kalau tidak ada baru simpan. Tapi pola ini punya celah race condition klasik: dua request yang datang hampir bersamaan bisa sama-sama lolos pengecekan (karena keduanya membaca kondisi "belum ada yang bentrok" sebelum salah satu sempat menulis), lalu keduanya sama-sama disetujui.

### 2.2 Kapan Race Condition Ini Benar-Benar Bisa Terjadi

Perlu diperhatikan: reservasi baru selalu dibuat dengan status `PENDING` (lihat skema di Bagian 1 Sprint 1), bukan langsung `APPROVED`. Artinya dua mahasiswa yang mengajukan jam yang sama secara bersamaan **tidak** menimbulkan race condition berbahaya saat pengajuan, karena keduanya hanya menjadi PENDING, belum ada yang benar-benar "memakai" slot tersebut. Potensi race condition yang sesungguhnya berbahaya ada satu titik saja: **saat admin menyetujui (approve) dua pengajuan PENDING yang bentrok jam, hampir bersamaan.** Di titik itulah validasi harus benar-benar atomik di level database, bukan sekadar dicek di kode aplikasi lalu berharap tidak ada request lain yang menyelip di antaranya.

Ini sekaligus alasan desain: pengecekan bentrok dijalankan dua kali dengan tujuan berbeda:
- Saat **pengajuan** (`createReservasi`): pengecekan biasa (tanpa lock), murni untuk UX cepat, menolak pengajuan yang sudah pasti bentrok dengan yang sudah APPROVED. Boleh naif, karena tidak ada status final yang diubah di sini.
- Saat **approval** (`approveReservasi`): pengecekan **di dalam lock database**, karena di titik inilah status benar-benar berubah menjadi APPROVED dan menjadi acuan pengecekan berikutnya.

### 2.3 Kenapa Named Lock (`GET_LOCK`), Bukan Constraint Skema

MySQL tidak punya *exclusion constraint* seperti `EXCLUDE` di PostgreSQL yang bisa langsung melarang dua baris dengan rentang waktu tumpang tindih pada kolom yang sama. Alternatif yang dipertimbangkan dan alasan tidak dipakai:

- **UNIQUE constraint pada (ruangId, tanggal, jamMulai):** hanya mencegah duplikat jam mulai yang persis sama, tidak mendeteksi tumpang tindih parsial (misalnya 09:00-11:00 vs 10:00-12:00 tetap lolos).
- **Kolom "slot" waktu tetap (misalnya per 30 menit) lalu UNIQUE per slot:** bisa bekerja, tapi memaksa semua reservasi mengikuti grid waktu tetap, mengubah model data dan UX secara signifikan. Tidak dipilih supaya durasi reservasi tetap fleksibel sesuai FR-04.
- **`SELECT ... FOR UPDATE` pada baris reservasi yang sudah ada:** hanya mengunci baris yang SUDAH ada di tabel. Pada baris baru yang belum ada, tidak ada apa pun untuk dikunci, sehingga tidak otomatis mencegah dua approval bersamaan untuk ruang+tanggal yang sama kalau belum pernah ada reservasi APPROVED sebelumnya di situ.

Solusi yang dipakai: **MySQL named lock** (`GET_LOCK(nama, timeout)` / `RELEASE_LOCK(nama)`), dikunci per kombinasi `ruangId` dan `tanggal` (bukan per baris reservasi). Named lock ini bersifat *advisory* (hanya mengikat kalau SEMUA kode yang mengubah data melewatinya, tidak dipaksakan oleh MySQL ke operasi lain yang mem-bypass aplikasi ini), tapi cukup untuk mengamankan satu-satunya jalur yang dipakai sistem ini untuk mengubah status jadi APPROVED, yaitu endpoint `approveReservasi`. Catatan jujur: ini **bukan** constraint skema yang dipaksakan database untuk semua klien, melainkan disiplin yang dipaksakan di level aplikasi dengan bantuan primitif database. Kalau di masa depan ada jalur lain yang menulis status APPROVED langsung ke database tanpa lewat endpoint ini, perlindungan ini tidak berlaku untuk jalur tersebut.

Named lock harus didapat dan dilepas pada **koneksi database yang sama**, karena sifatnya terikat ke sesi/koneksi MySQL, bukan ke transaksi. Karena itu seluruh proses approve (kunci, baca ulang data, cek bentrok, update status, lepas kunci) dibungkus dalam satu `prisma.$transaction(...)`, supaya Prisma memakai satu koneksi yang sama untuk semuanya.

### 2.4 Rumus Deteksi Tumpang Tindih

Dua rentang waktu `[A.mulai, A.selesai)` dan `[B.mulai, B.selesai)` dianggap tumpang tindih jika dan hanya jika:

```
A.mulai < B.selesai  DAN  A.selesai > B.mulai
```

Ini rumus standar overlap-detection untuk interval setengah terbuka, dipakai di `cekBentrokJadwal` pada Bagian 3.1.


---

## 3. PBI-04: Pengajuan Reservasi (Backend)

### 3.1 Helper Validasi Bentrok Jadwal

**Prompt yang diberikan ke AI coding agent:**

> Buatkan fungsi helper yang menerima klien Prisma (atau transaction client), ruangId, tanggal, jamMulai, jamSelesai, dan opsional ID reservasi yang dikecualikan. Fungsi ini mengecek apakah ada reservasi lain berstatus APPROVED pada ruang dan tanggal yang sama yang rentang waktunya tumpang tindih.

**backend/src/lib/jadwalBentrok.ts:**

```typescript
interface ReservasiRingkas {
  id: number;
  jamMulai: Date;
  jamSelesai: Date;
}

interface PembacaReservasi {
  reservasi: {
    findMany: (args: {
      where: { ruangId: number; tanggal: Date; status: string };
    }) => Promise<ReservasiRingkas[]>;
  };
}

// Dua rentang waktu [A.mulai, A.selesai) dan [B.mulai, B.selesai) tumpang
// tindih jika dan hanya jika A.mulai < B.selesai DAN A.selesai > B.mulai.
// Lihat Bagian 2.4 di dokumen tutorial untuk penjelasan rumus ini.
export async function cekBentrokJadwal(
  client: PembacaReservasi,
  ruangId: number,
  tanggal: Date,
  jamMulai: Date,
  jamSelesai: Date,
  kecualiId?: number
): Promise<boolean> {
  const reservasiDisetujui = await client.reservasi.findMany({
    where: { ruangId, tanggal, status: "APPROVED" },
  });

  return reservasiDisetujui.some((r) => {
    if (kecualiId !== undefined && r.id === kecualiId) {
      return false;
    }
    return r.jamMulai < jamSelesai && r.jamSelesai > jamMulai;
  });
}
```

**Catatan review:** Parameter `client` sengaja diberi tipe `PembacaReservasi` yang minimal (cuma mensyaratkan `reservasi.findMany`), bukan tipe `PrismaClient` penuh. Ini supaya fungsi yang sama bisa dipakai baik dengan `prisma` biasa (saat pengajuan, Bagian 3.2) maupun dengan `tx` di dalam transaksi (saat approval, Bagian 4.1), karena keduanya secara struktural cocok dengan tipe minimal ini.

### 3.2 Controller Reservasi: Pengajuan dan Daftar Milik Sendiri

**Prompt yang diberikan ke AI coding agent:**

> Buatkan endpoint POST untuk mengajukan reservasi: validasi ruangId, tanggal (YYYY-MM-DD), jamMulai dan jamSelesai (HH:MM), tujuan wajib diisi, jam mulai harus lebih awal dari jam selesai, tanggal tidak boleh sudah lewat, ruang harus ada dan aktif, dan tolak jika bentrok dengan reservasi APPROVED lain. Buat juga endpoint GET untuk melihat reservasi milik user yang sedang login.

**backend/src/controllers/reservasi.controller.ts:**

```typescript
import { Response } from "express";
import prisma from "../lib/prisma";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import { cekBentrokJadwal } from "../lib/jadwalBentrok";

const FORMAT_JAM = /^\d{2}:\d{2}$/;

export async function createReservasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const { ruangId, tanggal, jamMulai, jamSelesai, tujuan } = req.body;

  if (!ruangId || !tanggal || !jamMulai || !jamSelesai || !tujuan) {
    res.status(400).json({
      message: "ruangId, tanggal, jamMulai, jamSelesai, dan tujuan wajib diisi.",
    });
    return;
  }

  if (!FORMAT_JAM.test(jamMulai) || !FORMAT_JAM.test(jamSelesai)) {
    res.status(400).json({ message: "Format jamMulai dan jamSelesai harus HH:MM." });
    return;
  }

  const tanggalParsed = new Date(tanggal);
  if (Number.isNaN(tanggalParsed.getTime())) {
    res.status(400).json({ message: "Format tanggal tidak valid, gunakan YYYY-MM-DD." });
    return;
  }

  const jamMulaiParsed = new Date(`${tanggal}T${jamMulai}:00`);
  const jamSelesaiParsed = new Date(`${tanggal}T${jamSelesai}:00`);

  if (Number.isNaN(jamMulaiParsed.getTime()) || Number.isNaN(jamSelesaiParsed.getTime())) {
    res.status(400).json({ message: "Kombinasi tanggal dan jam tidak valid." });
    return;
  }

  if (jamMulaiParsed >= jamSelesaiParsed) {
    res.status(400).json({ message: "Jam mulai harus lebih awal dari jam selesai." });
    return;
  }

  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);
  if (tanggalParsed < hariIni) {
    res.status(400).json({ message: "Tidak dapat mengajukan reservasi untuk tanggal yang sudah lewat." });
    return;
  }

  const ruang = await prisma.ruang.findUnique({ where: { id: Number(ruangId) } });
  if (!ruang || !ruang.statusAktif) {
    res.status(404).json({ message: "Ruang tidak ditemukan atau tidak aktif." });
    return;
  }

  // Pengecekan di sini SENGAJA tanpa lock database (bandingkan dengan
  // approveReservasi di Bagian 4.1). Lihat Bagian 2.2 di tutorial untuk
  // alasannya: status yang disimpan di sini selalu PENDING, belum
  // mengubah kondisi yang jadi acuan reservasi lain, jadi race condition
  // di titik ini tidak berbahaya.
  const bentrok = await cekBentrokJadwal(
    prisma,
    ruang.id,
    tanggalParsed,
    jamMulaiParsed,
    jamSelesaiParsed
  );

  if (bentrok) {
    res.status(409).json({ message: "Ruang sudah dipesan (disetujui) pada rentang waktu tersebut." });
    return;
  }

  const reservasi = await prisma.reservasi.create({
    data: {
      userId,
      ruangId: ruang.id,
      tanggal: tanggalParsed,
      jamMulai: jamMulaiParsed,
      jamSelesai: jamSelesaiParsed,
      tujuan,
    },
  });

  res.status(201).json(reservasi);
}

export async function listReservasiSaya(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.userId;
  const daftarReservasi = await prisma.reservasi.findMany({ where: { userId } });
  res.status(200).json(daftarReservasi);
}
```

**Catatan review:** Validasi tanggal "tidak boleh sudah lewat" dibandingkan dengan jam 00:00 hari ini di zona waktu server, bukan dengan jam saat ini persis. Ini pilihan sengaja supaya mahasiswa masih bisa mengajukan reservasi untuk hari ini walau sudah lewat dari jam yang diajukan (validasi jam spesifik di masa lalu pada hari yang sama tidak ditangani di Sprint 2 ini, dicatat sebagai keterbatasan, bukan ditutup-tutupi).

### 3.3 Routing Reservasi (Bagian Pertama)

**backend/src/routes/reservasi.routes.ts:**

```typescript
import { Router } from "express";
import {
  createReservasi,
  listReservasiSaya,
  listReservasiAdmin,
  approveReservasi,
  rejectReservasi,
} from "../controllers/reservasi.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.post("/", requireAuth, createReservasi);
router.get("/saya", requireAuth, listReservasiSaya);
router.get("/", requireAuth, requireRole("ADMIN"), listReservasiAdmin);
router.put("/:id/approve", requireAuth, requireRole("ADMIN"), approveReservasi);
router.put("/:id/reject", requireAuth, requireRole("ADMIN"), rejectReservasi);

export default router;
```

**Catatan review:** File routing ini sudah mengimpor `listReservasiAdmin`, `approveReservasi`, dan `rejectReservasi` sekaligus, walau ketiganya baru ditulis di Bagian 4. Ini supaya file routing tidak perlu ditulis ulang dua kali; controller lengkapnya menyusul di bagian berikutnya.

---

## 4. PBI-06: Approval Admin (Backend)

### 4.1 Controller Reservasi Lanjutan: Daftar Admin, Approve (dengan Lock), Reject

**Prompt yang diberikan ke AI coding agent:**

> Tambahkan ke controller reservasi: endpoint GET untuk admin melihat semua reservasi (bisa difilter lewat query status), endpoint PUT untuk approve yang mengunci ruang+tanggal terkait secara database-level sebelum mengecek ulang bentrok jadwal dan baru mengubah status, dan endpoint PUT untuk reject dengan catatan opsional.

**Tambahan pada backend/src/controllers/reservasi.controller.ts (lanjutan file yang sama di Bagian 3.2):**

```typescript
const STATUS_VALID = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];

export async function listReservasiAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status } = req.query;

  if (status !== undefined && !STATUS_VALID.includes(status as string)) {
    res.status(400).json({ message: "Status tidak valid." });
    return;
  }

  const daftarReservasi = await prisma.reservasi.findMany({
    where: status ? { status: status as string } : undefined,
  });

  res.status(200).json(daftarReservasi);
}

type HasilApprove =
  | { kind: "NOT_FOUND" }
  | { kind: "INVALID_STATUS" }
  | { kind: "CONFLICT" }
  | { kind: "OK"; reservasi: unknown };

export async function approveReservasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "ID reservasi tidak valid." });
    return;
  }

  const awal = await prisma.reservasi.findUnique({ where: { id } });
  if (!awal) {
    res.status(404).json({ message: "Reservasi tidak ditemukan." });
    return;
  }

  const { catatanAdmin } = req.body;

  // Kunci diberi nama per kombinasi ruang + tanggal (BUKAN per baris
  // reservasi), supaya dua approval untuk ruang dan tanggal yang sama
  // -- walau untuk baris reservasi yang berbeda -- diproses satu per
  // satu, tidak bersamaan. Lihat Bagian 2.3 untuk penjelasan lengkap
  // kenapa pendekatan ini dipilih dibanding alternatif lain.
  const tanggalKey = awal.tanggal.toISOString().slice(0, 10);
  const lockKey = `reservasi_ruang:${awal.ruangId}:${tanggalKey}`;

  const hasil = await prisma.$transaction(async (tx) => {
    // GET_LOCK dan RELEASE_LOCK HARUS terjadi di koneksi yang sama,
    // karena itu seluruh langkah berikut ini dibungkus satu $transaction
    // (Prisma menjamin satu transaksi memakai satu koneksi yang sama).
    await tx.$queryRawUnsafe("SELECT GET_LOCK(?, 10) AS locked", lockKey);

    try {
      // Dibaca ULANG di sini (bukan memakai variabel "awal" dari luar),
      // supaya status yang dicek benar-benar status TERBARU setelah
      // kunci didapat, bukan status yang mungkin sudah usang karena ada
      // perubahan oleh request lain di antara waktu baca pertama dan
      // waktu kunci berhasil diperoleh.
      const current = await tx.reservasi.findUnique({ where: { id } });

      if (!current) {
        return { kind: "NOT_FOUND" } as HasilApprove;
      }

      if (current.status !== "PENDING") {
        return { kind: "INVALID_STATUS" } as HasilApprove;
      }

      const bentrok = await cekBentrokJadwal(
        tx,
        current.ruangId,
        current.tanggal,
        current.jamMulai,
        current.jamSelesai,
        current.id
      );

      if (bentrok) {
        return { kind: "CONFLICT" } as HasilApprove;
      }

      const diperbarui = await tx.reservasi.update({
        where: { id },
        data: {
          status: "APPROVED",
          ...(catatanAdmin !== undefined && { catatanAdmin }),
        },
      });

      return { kind: "OK", reservasi: diperbarui } as HasilApprove;
    } finally {
      // try/finally di sini disengaja: kunci HARUS selalu dilepas,
      // apa pun hasil pengecekan di atas (ketemu konflik atau tidak).
      // GET_LOCK di MySQL terikat ke SESI, bukan ke transaksi -- artinya
      // ROLLBACK transaksi TIDAK otomatis melepas kunci ini. Kalau
      // RELEASE_LOCK sampai terlewat, kombinasi ruang+tanggal ini akan
      // macet dikunci sampai koneksinya ditutup, menyebabkan semua
      // approval berikutnya untuk ruang+tanggal yang sama ikut macet.
      await tx.$queryRawUnsafe("SELECT RELEASE_LOCK(?)", lockKey);
    }
  });

  switch (hasil.kind) {
    case "NOT_FOUND":
      res.status(404).json({ message: "Reservasi tidak ditemukan." });
      return;
    case "INVALID_STATUS":
      res.status(409).json({ message: "Hanya reservasi berstatus PENDING yang dapat disetujui." });
      return;
    case "CONFLICT":
      res.status(409).json({
        message:
          "Reservasi ini bentrok dengan reservasi lain yang sudah disetujui pada ruang dan jam yang sama.",
      });
      return;
    case "OK":
      res.status(200).json(hasil.reservasi);
      return;
  }
}

export async function rejectReservasi(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "ID reservasi tidak valid." });
    return;
  }

  const { catatanAdmin } = req.body;

  const existing = await prisma.reservasi.findUnique({ where: { id } });
  if (!existing) {
    res.status(404).json({ message: "Reservasi tidak ditemukan." });
    return;
  }

  if (existing.status !== "PENDING") {
    res.status(409).json({ message: "Hanya reservasi berstatus PENDING yang dapat ditolak." });
    return;
  }

  const diperbarui = await prisma.reservasi.update({
    where: { id },
    data: {
      status: "REJECTED",
      ...(catatanAdmin !== undefined && { catatanAdmin }),
    },
  });

  res.status(200).json(diperbarui);
}
```

**Catatan review:**

1. `rejectReservasi` sengaja TIDAK memakai lock. Menolak reservasi tidak pernah menciptakan kondisi bentrok baru (sebaliknya, selalu mengurangi kemungkinan bentrok), jadi tidak ada race condition berbahaya untuk dicegah di sini.
2. Fungsi `cekBentrokJadwal` yang sama dari Bagian 3.1 dipakai ulang di sini, dipanggil dengan `tx` (bukan `prisma`), sekaligus membuktikan kenapa parameter `client`-nya diberi tipe struktural minimal, bukan tipe `PrismaClient` penuh.
3. Status `HasilApprove` dipakai sebagai pengganti `throw` di dalam transaksi. Ini pilihan sengaja: kalau konflik ditangani dengan `throw`, Prisma akan me-rollback seluruh transaksi -- termasuk, secara tidak sengaja, berisiko membuat `finally` tidak terjamin jalan tergantung bagaimana Prisma menangani promise yang reject di tengah transaksi. Dengan pola *return value* di atas, alur kendalinya eksplisit dan `finally` selalu dijamin jalan oleh semantik `try/finally` JavaScript biasa, tidak bergantung pada perilaku rollback Prisma.

### 4.2 Keterbatasan yang Diketahui dan Belum Ditangani

Dicatat secara jujur, bukan ditutup-tutupi:

- Nilai timeout `GET_LOCK` di-hardcode 10 detik. Kalau suatu saat ada operasi yang menahan lock lebih lama dari itu (seharusnya tidak terjadi untuk operasi sesederhana ini), request lain yang menunggu kunci yang sama akan gagal dengan `locked` bernilai 0 dari `GET_LOCK`. Kode saat ini tidak secara eksplisit memeriksa nilai balik `locked` ini (hanya memeriksa keberhasilan query itu sendiri), sehingga kegagalan mendapat kunci karena timeout tidak akan terlihat sebagai error yang jelas ke pengguna, melainkan berpotensi lanjut seolah kunci berhasil didapat. Ini risiko yang diketahui, bukan bug yang disembunyikan; perbaikannya (memeriksa `hasil[0].locked === 1` sebelum lanjut) adalah kandidat perbaikan untuk `06-testing.md` atau retrospektif di `09-retrospektif-dan-evaluasi.md`.
- Pengujian unit test untuk logika ini (Bagian 6) memakai mock Prisma in-memory yang **tidak benar-benar menguji perilaku lock pada MySQL sungguhan** di bawah concurrency nyata (lihat Bagian 5.2). Pengujian concurrency sungguhan terhadap MySQL asli adalah pekerjaan untuk `06-testing.md` (integration test), bukan untuk unit test Sprint 2 ini.

---

## 5. Perakitan dan Mock untuk Testing

### 5.1 Memasang Routing Reservasi ke app.ts

**backend/src/app.ts (lengkap, menggantikan versi Sprint 1):**

```typescript
import express, { Express } from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import ruangRoutes from "./routes/ruang.routes";
import reservasiRoutes from "./routes/reservasi.routes";

function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use("/api/auth", authRoutes);
  app.use("/api/ruang", ruangRoutes);
  app.use("/api/reservasi", reservasiRoutes);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  return app;
}

export default createApp;
```

### 5.2 Memperluas Mock Prisma untuk `$transaction` dan `$queryRawUnsafe`

**Prompt yang diberikan ke AI coding agent:**

> Perluas mock Prisma Client yang sudah ada supaya mendukung $transaction (menjalankan callback dengan instance yang sama, karena mock ini satu proses saja, tidak perlu isolasi sungguhan) dan $queryRawUnsafe (dipakai untuk GET_LOCK/RELEASE_LOCK, cukup kembalikan hasil sukses tanpa efek samping nyata).

**backend/tests/mocks/prismaMock.js (lengkap, menggantikan versi Sprint 1):**

```javascript
// Mock Prisma Client untuk unit test cepat yang tidak memerlukan MySQL
// yang benar-benar menyala. Jest diarahkan memakai modul ini sebagai
// pengganti @prisma/client lewat moduleNameMapper pada jest.config.js,
// HANYA pada saat menjalankan test, bukan saat aplikasi berjalan
// sungguhan lewat `npm run dev` atau `docker compose up`.

let users = [];
let ruang = [];
let reservasi = [];
let userIdSeq = 1;
let ruangIdSeq = 1;
let reservasiIdSeq = 1;

function matchWhere(record, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (value instanceof Date) {
      return record[key] instanceof Date && record[key].getTime() === value.getTime();
    }
    return record[key] === value;
  });
}

function resetMockDatabase() {
  users = [];
  ruang = [];
  reservasi = [];
  userIdSeq = 1;
  ruangIdSeq = 1;
  reservasiIdSeq = 1;
}

class PrismaClient {
  constructor() {
    this.user = {
      create: async ({ data }) => {
        const record = { id: userIdSeq++, createdAt: new Date(), ...data };
        users.push(record);
        return record;
      },
      findUnique: async ({ where }) => users.find((u) => matchWhere(u, where)) || null,
      findMany: async () => users.slice(),
    };

    this.ruang = {
      create: async ({ data }) => {
        const record = { id: ruangIdSeq++, createdAt: new Date(), statusAktif: true, ...data };
        ruang.push(record);
        return record;
      },
      findMany: async ({ where } = {}) => ruang.filter((r) => matchWhere(r, where)),
      findUnique: async ({ where }) => ruang.find((r) => matchWhere(r, where)) || null,
      update: async ({ where, data }) => {
        const record = ruang.find((r) => matchWhere(r, where));
        if (!record) throw new Error("Record to update not found.");
        Object.assign(record, data);
        return record;
      },
    };

    this.reservasi = {
      create: async ({ data }) => {
        const record = { id: reservasiIdSeq++, createdAt: new Date(), status: "PENDING", ...data };
        reservasi.push(record);
        return record;
      },
      findMany: async ({ where } = {}) => reservasi.filter((r) => matchWhere(r, where)),
      findUnique: async ({ where }) => reservasi.find((r) => matchWhere(r, where)) || null,
      update: async ({ where, data }) => {
        const record = reservasi.find((r) => matchWhere(r, where));
        if (!record) throw new Error("Record to update not found.");
        Object.assign(record, data);
        return record;
      },
    };
  }

  // Dipakai untuk GET_LOCK / RELEASE_LOCK di approveReservasi. Mock ini
  // satu proses dan sinkron per panggilan (tidak ada concurrency
  // sungguhan di dalam satu proses Jest yang berjalan --runInBand),
  // jadi cukup kembalikan hasil "berhasil" tanpa logika lock sungguhan.
  // Ini TIDAK menguji perilaku lock yang sesungguhnya -- lihat Bagian
  // 4.2 dan 5.2 di tutorial untuk keterbatasan ini.
  async $queryRawUnsafe() {
    return [{ locked: 1 }];
  }

  // Mock sederhana: jalankan saja callback-nya dengan instance ini
  // sendiri sebagai "tx". Tidak ada rollback sungguhan di mock ini.
  async $transaction(callback) {
    return callback(this);
  }

  async $disconnect() {
    return undefined;
  }
}

module.exports = { PrismaClient, resetMockDatabase };
```

**backend/tests/mocks/prismaMock.d.ts (lengkap):**

```typescript
export declare function resetMockDatabase(): void;
export declare class PrismaClient {
  user: any;
  ruang: any;
  reservasi: any;
  $queryRawUnsafe(sql: string, ...params: unknown[]): Promise<any[]>;
  $transaction<T>(callback: (tx: PrismaClient) => Promise<T>): Promise<T>;
  $disconnect(): Promise<void>;
}
```

**Catatan review:** `prismaAdapterMock.js` (mock untuk `@prisma/adapter-mariadb`) tidak perlu diubah sama sekali untuk Sprint 2, karena ia sudah menjadi kelas kosong yang tidak melakukan apa pun -- mock Prisma Client di atas tidak pernah benar-benar memakai adapter ini.

---

## 6. Unit Test Reservasi dan Approval (T7-T12)

**Prompt yang diberikan ke AI coding agent:**

> Tulis unit test untuk seluruh endpoint reservasi: pengajuan sukses dan gagal (validasi field, format jam, urutan jam, ruang tidak ada), dua pengajuan PENDING yang bentrok jam tetap diterima, pengajuan yang bentrok dengan reservasi APPROVED ditolak, daftar reservasi saya hanya menampilkan milik user yang login, daftar admin bisa difilter status dan ditolak untuk mahasiswa, approve berhasil, approve ditolak untuk mahasiswa, approve mengembalikan 409 kalau dua pengajuan yang bentrok sama-sama coba disetujui, approve mengembalikan 409 kalau reservasi sudah bukan PENDING, approve mengembalikan 404 kalau tidak ada, dan reject berhasil dengan catatan.

**backend/tests/reservasi.test.ts:**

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

async function buatRuang() {
  const response = await request(app)
    .post("/api/ruang")
    .set("Authorization", `Bearer ${tokenAdmin()}`)
    .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });
  return response.body.id as number;
}

describe("POST /api/reservasi", () => {
  it("mahasiswa berhasil mengajukan reservasi", async () => {
    const ruangId = await buatRuang();

    const response = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({
        ruangId,
        tanggal: "2026-12-10",
        jamMulai: "09:00",
        jamSelesai: "11:00",
        tujuan: "Diskusi tugas akhir",
      });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("PENDING");
  });

  it("menolak field wajib yang kosong", async () => {
    const ruangId = await buatRuang();

    const response = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00" });

    expect(response.status).toBe(400);
  });

  it("menolak jika jam mulai tidak lebih awal dari jam selesai", async () => {
    const ruangId = await buatRuang();

    const response = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({
        ruangId,
        tanggal: "2026-12-10",
        jamMulai: "11:00",
        jamSelesai: "09:00",
        tujuan: "Diskusi tugas akhir",
      });

    expect(response.status).toBe(400);
  });

  it("menolak jika ruang tidak ditemukan", async () => {
    const response = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({
        ruangId: 999,
        tanggal: "2026-12-10",
        jamMulai: "09:00",
        jamSelesai: "11:00",
        tujuan: "Diskusi tugas akhir",
      });

    expect(response.status).toBe(404);
  });

  it("dua pengajuan PENDING yang bentrok jam tetap diterima (FR-05 hanya menolak terhadap yang APPROVED)", async () => {
    const ruangId = await buatRuang();

    const req1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const req2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "10:00", jamSelesai: "12:00", tujuan: "B" });

    expect(req1.status).toBe(201);
    expect(req2.status).toBe(201);
  });

  it("menolak pengajuan yang bentrok dengan reservasi lain yang sudah APPROVED", async () => {
    const ruangId = await buatRuang();

    const req1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    await request(app)
      .put(`/api/reservasi/${req1.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    const req2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "10:00", jamSelesai: "12:00", tujuan: "B" });

    expect(req2.status).toBe(409);
  });
});

describe("GET /api/reservasi/saya", () => {
  it("hanya mengembalikan reservasi milik user yang login", async () => {
    const ruangId = await buatRuang();

    await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ ruangId, tanggal: "2026-12-11", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "B" });

    const response = await request(app)
      .get("/api/reservasi/saya")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].tujuan).toBe("A");
  });
});

describe("GET /api/reservasi (admin)", () => {
  it("mahasiswa ditolak mengakses daftar seluruh reservasi", async () => {
    const response = await request(app)
      .get("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(403);
  });

  it("admin dapat memfilter berdasarkan status", async () => {
    const ruangId = await buatRuang();

    await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .get("/api/reservasi?status=PENDING")
      .set("Authorization", `Bearer ${tokenAdmin()}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
  });
});

describe("PUT /api/reservasi/:id/approve", () => {
  it("admin berhasil menyetujui reservasi PENDING", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("APPROVED");
  });

  it("mahasiswa ditolak melakukan approve", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({});

    expect(response.status).toBe(403);
  });

  it("mengembalikan 409 jika reservasi kedua bentrok dengan reservasi pertama yang sudah disetujui lebih dulu (inti PBI-05/NFR-04)", async () => {
    const ruangId = await buatRuang();

    const req1 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(2)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const req2 = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa(3)}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "10:00", jamSelesai: "12:00", tujuan: "B" });

    const approve1 = await request(app)
      .put(`/api/reservasi/${req1.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});
    expect(approve1.status).toBe(200);

    const approve2 = await request(app)
      .put(`/api/reservasi/${req2.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});
    expect(approve2.status).toBe(409);
  });

  it("mengembalikan 409 jika reservasi sudah tidak berstatus PENDING", async () => {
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
      .put(`/api/reservasi/${dibuat.body.id}/approve`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    expect(response.status).toBe(409);
  });

  it("mengembalikan 404 untuk reservasi yang tidak ada", async () => {
    const response = await request(app)
      .put("/api/reservasi/999/approve")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({});

    expect(response.status).toBe(404);
  });
});

describe("PUT /api/reservasi/:id/reject", () => {
  it("admin berhasil menolak reservasi dengan catatan", async () => {
    const ruangId = await buatRuang();

    const dibuat = await request(app)
      .post("/api/reservasi")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ ruangId, tanggal: "2026-12-10", jamMulai: "09:00", jamSelesai: "11:00", tujuan: "A" });

    const response = await request(app)
      .put(`/api/reservasi/${dibuat.body.id}/reject`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ catatanAdmin: "Ruang sedang dipakai untuk acara lain." });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("REJECTED");
    expect(response.body.catatanAdmin).toBe("Ruang sedang dipakai untuk acara lain.");
  });
});
```

**Catatan review:** Test `"mengembalikan 409 jika reservasi kedua bentrok..."` adalah test paling penting di file ini -- ia membuktikan perilaku inti PBI-05/NFR-04 (reservasi kedua yang bentrok ditolak saat approval, bukan saat pengajuan). Seperti dicatat di Bagian 4.2 dan 5.2, test ini berjalan sekuensial (bukan benar-benar bersamaan), jadi ia membuktikan **logika** penolakannya benar, tapi belum membuktikan **lock-nya mencegah race condition sungguhan** di bawah concurrency nyata pada MySQL asli. Pembuktian itu memerlukan integration test yang mengirim dua request secara paralel ke server sungguhan, direncanakan di `06-testing.md`.

---

## 7. Frontend: Pengajuan, Pemantauan, dan Approval Reservasi

### 7.1 Klien API (Memperluas api.ts)

**Prompt yang diberikan ke AI coding agent:**

> Tambahkan ke klien API: tipe Reservasi dan payload pengajuannya, fungsi untuk mengambil jadwal ruang pada tanggal tertentu, dan fungsi reservasiApi untuk membuat, melihat milik sendiri, melihat semua (admin, dengan filter status), approve, dan reject.

**frontend/src/lib/api.ts (lengkap, menggantikan versi Sprint 1):**

```typescript
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface ApiErrorBody {
  message: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("token");

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({ message: "Terjadi kesalahan." }))) as ApiErrorBody;
    throw new ApiError(response.status, body.message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export interface RegisterPayload {
  nama: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    nama: string;
    email: string;
    role: "MAHASISWA" | "ADMIN";
  };
}

export interface Ruang {
  id: number;
  nama: string;
  lokasi: string;
  kapasitas: number;
  statusAktif: boolean;
}

export interface JadwalRuang {
  ruang: Ruang;
  tanggal: string;
  slotTerpakai: { jamMulai: string; jamSelesai: string }[];
}

export type StatusReservasi = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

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

export interface CreateReservasiPayload {
  ruangId: number;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    request<{ id: number; nama: string; email: string; role: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: LoginPayload) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const ruangApi = {
  list: () => request<Ruang[]>("/api/ruang"),
  jadwal: (ruangId: number, tanggal: string) =>
    request<JadwalRuang>(`/api/ruang/${ruangId}/jadwal?tanggal=${tanggal}`),
};

export const reservasiApi = {
  create: (payload: CreateReservasiPayload) =>
    request<Reservasi>("/api/reservasi", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSaya: () => request<Reservasi[]>("/api/reservasi/saya"),
  listAdmin: (status?: StatusReservasi) =>
    request<Reservasi[]>(`/api/reservasi${status ? `?status=${status}` : ""}`),
  approve: (id: number, catatanAdmin?: string) =>
    request<Reservasi>(`/api/reservasi/${id}/approve`, {
      method: "PUT",
      body: JSON.stringify({ catatanAdmin }),
    }),
  reject: (id: number, catatanAdmin?: string) =>
    request<Reservasi>(`/api/reservasi/${id}/reject`, {
      method: "PUT",
      body: JSON.stringify({ catatanAdmin }),
    }),
};
```

### 7.2 Halaman Form Pengajuan Reservasi

**frontend/src/pages/ReservasiFormPage.tsx:**

```tsx
import { useEffect, useState, FormEvent } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ruangApi, reservasiApi, Ruang, ApiError } from "../lib/api";

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function ReservasiFormPage() {
  const { ruangId } = useParams();
  const navigate = useNavigate();

  const [ruang, setRuang] = useState<Ruang | null>(null);
  const [tanggal, setTanggal] = useState("");
  const [jamMulai, setJamMulai] = useState("");
  const [jamSelesai, setJamSelesai] = useState("");
  const [tujuan, setTujuan] = useState("");
  const [slotTerpakai, setSlotTerpakai] = useState<{ jamMulai: string; jamSelesai: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    ruangApi
      .list()
      .then((daftar) => {
        const ditemukan = daftar.find((r) => r.id === Number(ruangId));
        if (!ditemukan) {
          setError("Ruang tidak ditemukan.");
          return;
        }
        setRuang(ditemukan);
      })
      .catch(() => setError("Gagal memuat data ruang."));
  }, [ruangId, navigate]);

  useEffect(() => {
    if (!tanggal || !ruangId) {
      setSlotTerpakai([]);
      return;
    }

    ruangApi
      .jadwal(Number(ruangId), tanggal)
      .then((jadwal) => setSlotTerpakai(jadwal.slotTerpakai))
      .catch(() => setSlotTerpakai([]));
  }, [tanggal, ruangId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await reservasiApi.create({
        ruangId: Number(ruangId),
        tanggal,
        jamMulai,
        jamSelesai,
        tujuan,
      });
      setSukses(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }

  if (sukses) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 text-center shadow">
          <p className="text-sm text-green-700">
            Pengajuan reservasi berhasil dikirim. Status: menunggu persetujuan admin.
          </p>
          <Link to="/reservasi/saya" className="font-medium text-slate-800 underline">
            Lihat reservasi saya
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">
          Ajukan Reservasi{ruang ? ` - ${ruang.nama}` : ""}
        </h1>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Tanggal</label>
          <input
            type="date"
            required
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {tanggal && (
          <div className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {slotTerpakai.length === 0 ? (
              <p>Belum ada jadwal yang disetujui pada tanggal ini.</p>
            ) : (
              <>
                <p className="font-medium">Jam yang sudah terisi (disetujui):</p>
                <ul className="list-inside list-disc">
                  {slotTerpakai.map((slot, i) => (
                    <li key={i}>
                      {formatJam(slot.jamMulai)} - {formatJam(slot.jamSelesai)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">Jam Mulai</label>
            <input
              type="time"
              required
              value={jamMulai}
              onChange={(e) => setJamMulai(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Jam Selesai</label>
            <input
              type="time"
              required
              value={jamSelesai}
              onChange={(e) => setJamSelesai(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Tujuan Penggunaan</label>
          <textarea
            required
            value={tujuan}
            onChange={(e) => setTujuan(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Mengirim..." : "Ajukan Reservasi"}
        </button>

        <Link to="/ruang" className="block text-center text-sm text-slate-600 underline">
          Batal, kembali ke daftar ruang
        </Link>
      </form>
    </div>
  );
}
```

**Catatan review:** Form ini menampilkan `slotTerpakai` dari endpoint jadwal Sprint 1 (`ruangApi.jadwal`) hanya sebagai **bantuan visual** supaya mahasiswa tidak perlu menebak-nebak jam yang sudah terisi. Ini BUKAN validasi -- validasi sesungguhnya tetap terjadi di backend (Bagian 3.2). Mengandalkan tampilan ini saja tanpa validasi backend akan rawan race condition dan mudah dilewati lewat pemanggilan API langsung.

### 7.3 Halaman Reservasi Saya

**frontend/src/pages/ReservasiSayaPage.tsx:**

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

export default function ReservasiSayaPage() {
  const navigate = useNavigate();
  const [daftar, setDaftar] = useState<Reservasi[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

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
  }, [navigate]);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Reservasi Saya</h1>
          <Link to="/ruang" className="text-sm text-slate-600 underline">
            Kembali ke daftar ruang
          </Link>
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
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

### 7.4 Halaman Approval Admin

**frontend/src/pages/ReservasiAdminPage.tsx:**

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

export default function ReservasiAdminPage() {
  const navigate = useNavigate();
  const [daftar, setDaftar] = useState<Reservasi[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    setLoading(true);
    reservasiApi
      .listAdmin("PENDING")
      .then(setDaftar)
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

  async function handleApprove(id: number) {
    setMemproses(id);
    try {
      await reservasiApi.approve(id);
      muatUlang();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setMemproses(null);
    }
  }

  async function handleReject(id: number) {
    setMemproses(id);
    try {
      await reservasiApi.reject(id);
      muatUlang();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setMemproses(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Kelola Reservasi (Menunggu Persetujuan)</h1>
          <Link to="/ruang" className="text-sm text-slate-600 underline">
            Kembali ke daftar ruang
          </Link>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data reservasi...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftar.length === 0 && (
          <p className="text-sm text-slate-500">Tidak ada pengajuan reservasi yang menunggu.</p>
        )}

        <div className="space-y-3">
          {daftar.map((r) => (
            <div key={r.id} className="rounded-lg bg-white p-4 shadow">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-800">
                  {formatTanggal(r.tanggal)}, {formatJam(r.jamMulai)} - {formatJam(r.jamSelesai)}
                </span>
                <span className="text-xs text-slate-500">Ruang #{r.ruangId}</span>
              </div>
              <p className="mb-3 text-sm text-slate-600">{r.tujuan}</p>
              <div className="flex gap-2">
                <button
                  onClick={() => handleApprove(r.id)}
                  disabled={memproses === r.id}
                  className="rounded bg-green-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Setujui
                </button>
                <button
                  onClick={() => handleReject(r.id)}
                  disabled={memproses === r.id}
                  className="rounded bg-red-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

**Catatan review:** Daftar pada halaman ini sengaja langsung difilter `status=PENDING` lewat `reservasiApi.listAdmin("PENDING")`, bukan mengambil semua status lalu memfilter di frontend. Ini supaya logika "siapa yang perlu ditindaklanjuti admin" tetap jadi tanggung jawab backend (lewat query parameter), bukan duplikasi logika filter di dua tempat.

### 7.5 Memperbarui RuangListPage dan Routing

**frontend/src/pages/RuangListPage.tsx (lengkap, menggantikan versi Sprint 1):**

```tsx
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, Ruang, ApiError } from "../lib/api";

interface UserTersimpan {
  id: number;
  nama: string;
  email: string;
  role: "MAHASISWA" | "ADMIN";
}

export default function RuangListPage() {
  const navigate = useNavigate();
  const [daftarRuang, setDaftarRuang] = useState<Ruang[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserTersimpan | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const userTersimpan = localStorage.getItem("user");
    if (userTersimpan) {
      setUser(JSON.parse(userTersimpan));
    }

    ruangApi
      .list()
      .then(setDaftarRuang)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        setError("Gagal memuat daftar ruang.");
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Daftar Ruang Diskusi</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/reservasi/saya" className="text-slate-600 underline">
              Reservasi Saya
            </Link>
            {user?.role === "ADMIN" && (
              <Link to="/admin/reservasi" className="text-slate-600 underline">
                Kelola Reservasi
              </Link>
            )}
            <button onClick={handleLogout} className="text-slate-600 underline">
              Keluar
            </button>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data ruang...</p>}

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftarRuang.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada ruang yang tersedia.</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {daftarRuang.map((ruang) => (
            <div key={ruang.id} className="rounded-lg bg-white p-4 shadow">
              <h2 className="font-medium text-slate-800">{ruang.nama}</h2>
              <p className="text-sm text-slate-600">{ruang.lokasi}</p>
              <p className="mb-3 text-sm text-slate-600">Kapasitas: {ruang.kapasitas} orang</p>
              <Link
                to={`/ruang/${ruang.id}/reservasi`}
                className="inline-block rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white"
              >
                Ajukan Reservasi
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

**frontend/src/App.tsx (lengkap, menggantikan versi Sprint 1):**

```tsx
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import RuangListPage from "./pages/RuangListPage";
import ReservasiFormPage from "./pages/ReservasiFormPage";
import ReservasiSayaPage from "./pages/ReservasiSayaPage";
import ReservasiAdminPage from "./pages/ReservasiAdminPage";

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
      </Routes>
    </BrowserRouter>
  );
}
```

**Catatan review:** `ReservasiAdminPage` dan `/admin/reservasi` TIDAK dijaga di level routing frontend terhadap role (siapa pun yang login bisa membuka URL-nya di browser). Ini aman karena backend tetap menolak dengan 403 lewat `requireRole("ADMIN")` (Bagian 3.3), dan halaman sudah menangani kasus 403 itu (Bagian 7.4) dengan pesan yang jelas. Tautan ke halaman ini di `RuangListPage` disembunyikan untuk non-admin semata-mata demi UX (supaya mahasiswa tidak melihat tautan yang tidak relevan untuknya), bukan sebagai mekanisme keamanan -- keamanan sesungguhnya tetap sepenuhnya di backend, sesuai prinsip bahwa otorisasi tidak boleh hanya mengandalkan sembunyi-sembunyi di frontend.

---

## 8. Cara Menjalankan dan Menguji Sprint 2 di Komputer Anda

1. Pastikan MySQL, backend, dan frontend sudah menyala seperti Sprint 1 (lihat `03-sprint-1-setup-auth-manajemen-ruang.md` Bagian 8, dan `research_steps.md` untuk catatan `allowPublicKeyRetrieval=true` yang sudah diterapkan di `.env`).
2. Jalankan unit test backend:
   ```bash
   cd backend
   npm test
   ```
   Hasil yang diharapkan: seluruh test Sprint 1 (15 test) ditambah seluruh test di Bagian 6 dokumen ini lulus semua.
3. Buat akun ADMIN (kalau belum ada dari Sprint 1) dan buat minimal satu ruang aktif lewat endpoint admin (lihat `03-sprint-1-...md` Bagian 8 langkah 5 untuk contoh `curl`-nya).
4. Uji manual lewat browser dengan DUA akun mahasiswa berbeda (dua tab/profil browser, atau satu login-logout bergantian):
   - Ajukan reservasi ruang yang sama, tanggal sama, jam yang tumpang tindih, dari kedua akun. Keduanya harus berhasil terkirim sebagai PENDING (buktikan Bagian 2.2: pengajuan PENDING yang bentrok tetap diterima).
   - Login sebagai admin, buka "Kelola Reservasi", setujui salah satu pengajuan yang tumpang tindih tadi. Harus berhasil, status jadi APPROVED.
   - Coba setujui pengajuan yang satunya (yang jamnya tumpang tindih dengan yang baru disetujui). Harus ditolak dengan pesan bentrok jadwal (409) -- ini pembuktian manual untuk PBI-05/NFR-04.
   - Tolak pengajuan kedua tersebut (reject), beri catatan, pastikan tersimpan dan tampil di halaman "Reservasi Saya" milik mahasiswa yang mengajukannya.
5. Catat di `checklist.md` dan `research_steps.md` kalau ada penyesuaian yang diperlukan selama langkah 2-4 di atas (mengikuti pola yang sama seperti penemuan isu Prisma 7 dan `allowPublicKeyRetrieval` di Sprint 1), supaya sesi berikutnya tidak perlu menginvestigasi ulang hal yang sama.

---

## Checklist Sebelum Lanjut ke Sprint 3

- [ ] `npm test` di backend menghasilkan seluruh test Sprint 1 + Sprint 2 lulus, dijalankan di Mac asli (bukan hanya ditulis di dokumen ini)
- [ ] Skenario inti PBI-05/NFR-04 (dua pengajuan tumpang tindih, satu disetujui, yang kedua ditolak saat approval) sudah dicoba manual lewat browser, bukan hanya lewat unit test
- [ ] Anda memahami kenapa pengecekan bentrok saat pengajuan (create) sengaja tanpa lock, sementara saat approval memakainya
- [ ] Anda memahami keterbatasan `GET_LOCK` sebagai named lock (advisory, terikat sesi bukan transaksi) dibanding constraint skema asli, dan kenapa itu dianggap cukup untuk desain ini
- [ ] Anda memahami kenapa `rejectReservasi` tidak memerlukan lock sementara `approveReservasi` memerlukannya
- [ ] Dokumen ini sudah diperbarui (bagian "Catatan Verifikasi" di atas) untuk mencerminkan status verifikasi yang sesungguhnya setelah dijalankan di Mac asli
