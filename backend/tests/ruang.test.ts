import request from "supertest";
import createApp from "../src/app";
import { signToken } from "../src/lib/jwt";
import { resetMockDatabase } from "./mocks/prismaMock";

process.env.JWT_SECRET = "rahasia-untuk-testing-saja";

const app = createApp();

const tokenAdmin = () => signToken({ userId: 1, role: "ADMIN" });
const tokenMahasiswa = () => signToken({ userId: 2, role: "MAHASISWA" });

beforeEach(() => {
  resetMockDatabase();
});

describe("POST /api/ruang", () => {
  it("admin berhasil membuat ruang baru", async () => {
    const response = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    expect(response.status).toBe(201);
    expect(response.body.nama).toBe("Ruang Diskusi A");
    expect(response.body.statusAktif).toBe(true);
  });

  it("mahasiswa ditolak membuat ruang baru", async () => {
    const response = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    expect(response.status).toBe(403);
  });

  it("permintaan tanpa token ditolak", async () => {
    const response = await request(app)
      .post("/api/ruang")
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    expect(response.status).toBe(401);
  });
});

describe("GET /api/ruang", () => {
  it("mahasiswa dapat melihat daftar ruang aktif", async () => {
    await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    const response = await request(app)
      .get("/api/ruang")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].nama).toBe("Ruang Diskusi A");
  });

  it("admin melihat ruang nonaktif juga ketika ?semua=true", async () => {
    const dibuat = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Nonaktif", lokasi: "Gedung C", kapasitas: 4 });

    await request(app)
      .put(`/api/ruang/${dibuat.body.id}`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ statusAktif: false });

    const tanpaParameter = await request(app)
      .get("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`);
    expect(tanpaParameter.body).toHaveLength(0);

    const denganParameter = await request(app)
      .get("/api/ruang?semua=true")
      .set("Authorization", `Bearer ${tokenAdmin()}`);
    expect(denganParameter.status).toBe(200);
    expect(denganParameter.body).toHaveLength(1);
    expect(denganParameter.body[0].statusAktif).toBe(false);
  });

  it("mahasiswa dengan ?semua=true tetap hanya melihat ruang aktif", async () => {
    const dibuat = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Nonaktif", lokasi: "Gedung C", kapasitas: 4 });

    await request(app)
      .put(`/api/ruang/${dibuat.body.id}`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ statusAktif: false });

    const response = await request(app)
      .get("/api/ruang?semua=true")
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(0);
  });
});

describe("PUT /api/ruang/:id", () => {
  it("admin dapat menonaktifkan ruang", async () => {
    const dibuat = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    const response = await request(app)
      .put(`/api/ruang/${dibuat.body.id}`)
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ statusAktif: false });

    expect(response.status).toBe(200);
    expect(response.body.statusAktif).toBe(false);
  });

  it("mengembalikan 404 untuk ruang yang tidak ada", async () => {
    const response = await request(app)
      .put("/api/ruang/999")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ statusAktif: false });

    expect(response.status).toBe(404);
  });
});

describe("GET /api/ruang/:id/jadwal", () => {
  it("mengembalikan slotTerpakai kosong karena endpoint reservasi belum ada di Sprint 1", async () => {
    const dibuat = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    const response = await request(app)
      .get(`/api/ruang/${dibuat.body.id}/jadwal?tanggal=2026-12-01`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(200);
    expect(response.body.slotTerpakai).toEqual([]);
  });

  it("menolak format tanggal yang tidak valid", async () => {
    const dibuat = await request(app)
      .post("/api/ruang")
      .set("Authorization", `Bearer ${tokenAdmin()}`)
      .send({ nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 });

    const response = await request(app)
      .get(`/api/ruang/${dibuat.body.id}/jadwal?tanggal=tanggal-ngasal`)
      .set("Authorization", `Bearer ${tokenMahasiswa()}`);

    expect(response.status).toBe(400);
  });
});
