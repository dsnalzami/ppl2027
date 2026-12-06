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
