import { Response } from "express";
import prisma from "../lib/prisma";
import { AuthenticatedRequest } from "../middleware/auth.middleware";

export async function createRuang(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { nama, lokasi, kapasitas } = req.body;

  if (!nama || !lokasi || !kapasitas) {
    res.status(400).json({ message: "Nama, lokasi, dan kapasitas wajib diisi." });
    return;
  }

  if (typeof kapasitas !== "number" || kapasitas <= 0) {
    res.status(400).json({ message: "Kapasitas harus berupa angka lebih besar dari nol." });
    return;
  }

  const ruang = await prisma.ruang.create({
    data: { nama, lokasi, kapasitas },
  });

  res.status(201).json(ruang);
}

export async function listRuang(req: AuthenticatedRequest, res: Response): Promise<void> {
  // Query opsional ?semua=true, HANYA berlaku untuk admin. Mahasiswa yang
  // menambahkan parameter ini tidak mendapat apa pun yang berbeda --
  // tetap melihat hanya ruang aktif, persis seperti tanpa parameter sama
  // sekali. Ini bukan endpoint terpisah karena perbedaannya cuma soal
  // FILTER data, bukan AKSI istimewa yang perlu endpoint/izin tersendiri.
  const tampilkanSemua = req.user?.role === "ADMIN" && req.query.semua === "true";

  const daftarRuang = tampilkanSemua
    ? await prisma.ruang.findMany()
    : await prisma.ruang.findMany({ where: { statusAktif: true } });

  res.status(200).json(daftarRuang);
}

export async function updateRuang(req: AuthenticatedRequest, res: Response): Promise<void> {
  const id = Number(req.params.id);

  if (Number.isNaN(id)) {
    res.status(400).json({ message: "ID ruang tidak valid." });
    return;
  }

  const ruangLama = await prisma.ruang.findUnique({ where: { id } });
  if (!ruangLama) {
    res.status(404).json({ message: "Ruang tidak ditemukan." });
    return;
  }

  const { nama, lokasi, kapasitas, statusAktif } = req.body;

  const ruangBaru = await prisma.ruang.update({
    where: { id },
    data: {
      ...(nama !== undefined && { nama }),
      ...(lokasi !== undefined && { lokasi }),
      ...(kapasitas !== undefined && { kapasitas }),
      ...(statusAktif !== undefined && { statusAktif }),
    },
  });

  res.status(200).json(ruangBaru);
}

export async function getJadwalRuang(req: AuthenticatedRequest, res: Response): Promise<void> {
  const ruangId = Number(req.params.id);
  const { tanggal } = req.query;

  if (Number.isNaN(ruangId)) {
    res.status(400).json({ message: "ID ruang tidak valid." });
    return;
  }

  if (typeof tanggal !== "string") {
    res.status(400).json({ message: "Parameter tanggal (format YYYY-MM-DD) wajib diisi." });
    return;
  }

  const ruang = await prisma.ruang.findUnique({ where: { id: ruangId } });
  if (!ruang) {
    res.status(404).json({ message: "Ruang tidak ditemukan." });
    return;
  }

  const tanggalParsed = new Date(tanggal);
  if (Number.isNaN(tanggalParsed.getTime())) {
    res.status(400).json({ message: "Format tanggal tidak valid, gunakan YYYY-MM-DD." });
    return;
  }

  const reservasiTerpakai = await prisma.reservasi.findMany({
    where: {
      ruangId,
      status: "APPROVED",
      tanggal: tanggalParsed,
    },
  });

  res.status(200).json({
    ruang,
    tanggal,
    slotTerpakai: reservasiTerpakai.map((r: { jamMulai: Date; jamSelesai: Date }) => ({
      jamMulai: r.jamMulai,
      jamSelesai: r.jamSelesai,
    })),
  });
}
