import { StatusReservasi } from "../generated/prisma/client";

interface ReservasiRingkas {
  id: number;
  jamMulai: Date;
  jamSelesai: Date;
}

interface PembacaReservasi {
  reservasi: {
    findMany: (args: {
      where: { ruangId: number; tanggal: Date; status: StatusReservasi };
    }) => Promise<ReservasiRingkas[]>;
  };
}

// Dua rentang waktu [A.mulai, A.selesai) dan [B.mulai, B.selesai) tumpang
// tindih jika dan hanya jika A.mulai < B.selesai DAN A.selesai > B.mulai.
// Lihat Bagian 2.4 di docs/tutorial/04-sprint-2-reservasi-dan-approval.md
// untuk penjelasan rumus ini.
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
