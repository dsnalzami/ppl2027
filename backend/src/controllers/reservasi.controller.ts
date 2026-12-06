import { Response } from "express";
import prisma from "../lib/prisma";
import { StatusReservasi, Prisma } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../middleware/auth.middleware";
import { cekBentrokJadwal } from "../lib/jadwalBentrok";
import { buatKodeCheckin } from "../lib/kodeCheckin";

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

  // Offset "+07:00" (WIB) WAJIB eksplisit di sini. Tanpanya, string
  // "YYYY-MM-DDTHH:MM:00" ditafsirkan sebagai waktu LOKAL PROSES NODE YANG
  // MENJALANKAN KODE INI -- bukan UTC, dan bukan WIB secara otomatis. Di Mac
  // (native dev) itu kebetulan WIB karena timezone sistemnya WIB, jadi bug
  // ini tidak kelihatan. Di dalam container `node:24-alpine` (lihat
  // docker-compose.yml, backend service), timezone default-nya UTC karena
  // tidak ada TZ yang di-set -- sehingga "04:30" ditafsirkan sebagai 04:30
  // UTC, tersimpan sebagai 04:30Z, lalu tampil sebagai 11:30 WIB di
  // frontend (04:30 + 7 jam). Ketahuan lewat penggunaan nyata, bukan review
  // kode. Fix ini membuat parsing-nya deterministik terlepas dari timezone
  // environment server (Mac, Docker, atau cloud manapun nanti).
  const jamMulaiParsed = new Date(`${tanggal}T${jamMulai}:00+07:00`);
  const jamSelesaiParsed = new Date(`${tanggal}T${jamSelesai}:00+07:00`);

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
  // approveReservasi di bawah). Lihat Bagian 2.2 di tutorial untuk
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

const STATUS_VALID = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"];

export async function listReservasiAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { status } = req.query;

  if (status !== undefined && !STATUS_VALID.includes(status as string)) {
    res.status(400).json({ message: "Status tidak valid." });
    return;
  }

  const daftarReservasi = await prisma.reservasi.findMany({
    where: status ? { status: status as StatusReservasi } : undefined,
  });

  res.status(200).json(daftarReservasi);
}

type HasilApprove =
  | { kind: "NOT_FOUND" }
  | { kind: "INVALID_STATUS" }
  | { kind: "CONFLICT" }
  | { kind: "LOCK_TIMEOUT" }
  | { kind: "OK"; reservasi: unknown };

// Tipe minimal yang dibutuhkan buatKodeCheckinUnik dari klien Prisma
// (biasa maupun tx di dalam transaksi). SENGAJA dideklarasikan sendiri
// secara sempit (pola yang sama dengan PembacaReservasi di
// lib/jadwalBentrok.ts), bukan diturunkan dari
// Parameters<typeof prisma.$transaction> -- $transaction Prisma
// mempunyai beberapa overload (bentuk array vs bentuk callback), yang
// bisa menimbulkan kerumitan inferensi tipe yang mirip bug TypeScript
// di jadwalBentrok.ts pada Sprint 2 (lihat research_steps.md, bagian
// "Bug kesalahan tipe TypeScript di helper cek bentrok jadwal").
interface PembuatKodeCheckin {
  reservasi: {
    findUnique: (args: { where: { kodeCheckin: string } }) => Promise<unknown>;
  };
}

// Dipanggil di dalam transaksi approve yang sudah ada (named lock Sprint
// 2), supaya pengecekan keunikan memakai koneksi/transaksi yang sama.
// Ini BUKAN pengganti constraint @unique di schema.prisma -- itu tetap
// jadi jaring pengaman terakhir, ini hanya mengurangi kemungkinan
// constraint itu benar-benar terpicu di jalur normal. Lihat Bagian 2.2
// di docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md.
async function buatKodeCheckinUnik(tx: PembuatKodeCheckin): Promise<string> {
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
  // satu, tidak bersamaan. Lihat Bagian 2.3 di tutorial untuk penjelasan
  // lengkap kenapa pendekatan ini dipilih dibanding alternatif lain.
  const tanggalKey = awal.tanggal.toISOString().slice(0, 10);
  const lockKey = `reservasi_ruang:${awal.ruangId}:${tanggalKey}`;

  const hasil = await prisma.$transaction(
    async (tx) => {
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
    // (lihat Bagian 1.1 di docs/tutorial/06-testing.md). Tanpa
    // pengecekan ini, approval tetap lanjut memproses TANPA
    // perlindungan lock kalau GET_LOCK gagal, yang membuka kembali
    // race condition yang named lock ini seharusnya mencegah (NFR-04).
    //
    // Number(...) WAJIB di sini: driver mariadb bisa mengembalikan nilai
    // numerik hasil query mentah sebagai tipe JavaScript bigint (mis.
    // 1n), bukan number (1). Percobaan pertama memperbaiki bug ini
    // membandingkan langsung `!== 1` tanpa konversi -- itu salah
    // mendeteksi lock yang SEBENARNYA berhasil sebagai gagal (1n !== 1
    // selalu true di JavaScript), ketahuan karena npm run test:integration
    // gagal bahkan untuk approval tunggal tanpa konkurensi sama sekali.
    const nilaiLocked = lockResult[0] ? Number(lockResult[0].locked) : NaN;
    if (nilaiLocked !== 1) {
      return { kind: "LOCK_TIMEOUT" } as HasilApprove;
    }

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
    } finally {
      // try/finally di sini disengaja: kunci HARUS selalu dilepas,
      // apa pun hasil pengecekan di atas (ketemu konflik atau tidak).
      // GET_LOCK di MySQL terikat ke SESI, bukan ke transaksi -- artinya
      // ROLLBACK transaksi TIDAK otomatis melepas kunci ini. Kalau
      // RELEASE_LOCK sampai terlewat, kombinasi ruang+tanggal ini akan
      // macet dikunci sampai koneksinya ditutup.
      await tx.$queryRawUnsafe("SELECT RELEASE_LOCK(?)", lockKey);
    }
    },
    // READ COMMITTED (bukan default REPEATABLE READ MySQL) WAJIB di
    // sini: GET_LOCK menyerialkan URUTAN EKSEKUSI dua approval yang
    // bentrok, tapi tidak dengan sendirinya menjamin transaksi kedua
    // MEMBACA data terbaru yang baru saja di-commit transaksi pertama.
    // Di bawah REPEATABLE READ, snapshot transaksi bisa "dibekukan"
    // sebelum menunggu lock, sehingga pengecekan bentrok
    // (cekBentrokJadwal) melihat data lama dan dua approval yang
    // bentrok bisa SAMA-SAMA lolos (200/200) walau lock sudah bekerja
    // benar dari sisi urutan tulis -- ditemukan lewat
    // npm run test:integration (lihat Bagian 4.5 di
    // docs/tutorial/06-testing.md), bukan dari laporan bug.
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
  );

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
