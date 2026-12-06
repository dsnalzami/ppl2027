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
