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
