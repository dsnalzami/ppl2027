import request from "supertest";
import createApp from "../src/app";
import { resetMockDatabase } from "./mocks/prismaMock";

process.env.JWT_SECRET = "rahasia-untuk-testing-saja";

const app = createApp();

beforeEach(() => {
  resetMockDatabase();
});

describe("POST /api/auth/register", () => {
  it("berhasil mendaftarkan pengguna baru dengan data valid", async () => {
    const response = await request(app).post("/api/auth/register").send({
      nama: "Budi Santoso",
      email: "budi@dinus.ac.id",
      password: "passwordaman123",
    });

    expect(response.status).toBe(201);
    expect(response.body.email).toBe("budi@dinus.ac.id");
    expect(response.body.role).toBe("MAHASISWA");
    expect(response.body.passwordHash).toBeUndefined();
  });

  it("menolak registrasi dengan email yang sudah terdaftar", async () => {
    await request(app).post("/api/auth/register").send({
      nama: "Budi Santoso",
      email: "budi@dinus.ac.id",
      password: "passwordaman123",
    });

    const response = await request(app).post("/api/auth/register").send({
      nama: "Budi Lain",
      email: "budi@dinus.ac.id",
      password: "passwordlain123",
    });

    expect(response.status).toBe(409);
  });

  it("menolak registrasi dengan password kurang dari 8 karakter", async () => {
    const response = await request(app).post("/api/auth/register").send({
      nama: "Budi Santoso",
      email: "budi@dinus.ac.id",
      password: "pendek",
    });

    expect(response.status).toBe(400);
  });

  it("mengabaikan field role yang dikirim client dan tetap memaksa MAHASISWA", async () => {
    const response = await request(app).post("/api/auth/register").send({
      nama: "Penyusup",
      email: "penyusup@dinus.ac.id",
      password: "passwordaman123",
      role: "ADMIN",
    });

    expect(response.status).toBe(201);
    expect(response.body.role).toBe("MAHASISWA");
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await request(app).post("/api/auth/register").send({
      nama: "Budi Santoso",
      email: "budi@dinus.ac.id",
      password: "passwordaman123",
    });
  });

  it("berhasil login dengan kredensial yang benar dan mengembalikan token", async () => {
    const response = await request(app).post("/api/auth/login").send({
      email: "budi@dinus.ac.id",
      password: "passwordaman123",
    });

    expect(response.status).toBe(200);
    expect(typeof response.body.token).toBe("string");
    expect(response.body.user.email).toBe("budi@dinus.ac.id");
  });

  it("menolak login dengan password salah", async () => {
    const response = await request(app).post("/api/auth/login").send({
      email: "budi@dinus.ac.id",
      password: "passwordsalah",
    });

    expect(response.status).toBe(401);
  });

  it("menolak login dengan email yang tidak terdaftar, pesan error sama dengan password salah", async () => {
    const responseEmailSalah = await request(app).post("/api/auth/login").send({
      email: "tidakada@dinus.ac.id",
      password: "passwordaman123",
    });
    const responsePasswordSalah = await request(app).post("/api/auth/login").send({
      email: "budi@dinus.ac.id",
      password: "passwordsalah",
    });

    expect(responseEmailSalah.status).toBe(401);
    expect(responsePasswordSalah.status).toBe(401);
    expect(responseEmailSalah.body.message).toBe(responsePasswordSalah.body.message);
  });
});
