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
