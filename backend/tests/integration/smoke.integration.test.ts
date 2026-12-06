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
