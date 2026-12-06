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
