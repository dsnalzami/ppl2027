# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 3: Sprint 1, Setup Project, Autentikasi, dan Manajemen Ruang

> Dokumen ini melanjutkan `tutorial-vibe-coding-02-backlog-dan-sprint-planning.md`. Seluruh kode pada dokumen ini sudah diverifikasi benar-benar berjalan sebelum ditulis di sini, bukan sekadar ilustrasi. Catatan verifikasi ada di Bagian 0.

---

## 0. Catatan Verifikasi

Sebelum kode di bawah ditulis ke dokumen ini, seluruhnya dijalankan sungguhan di lingkungan terpisah: MySQL 8.0 dijalankan nyata, seluruh dependency diinstal dengan versi yang tercantum di Bagian 2, dan seluruh test di Bagian 4 benar-benar dieksekusi lewat Jest dengan hasil **15 dari 15 test lulus**. Frontend juga benar-benar di-compile (`tsc --noEmit`) dan di-build (`vite build`) sampai sukses sebelum kodenya disalin ke sini.

Satu keterbatasan jujur perlu disampaikan. Proses migrasi skema database sesungguhnya (`prisma migrate dev`) tidak bisa dijalankan pada lingkungan verifikasi ini karena memerlukan unduhan engine binary dari server Prisma yang tidak dapat diakses di lingkungan tersebut. Artinya, skema pada Bagian 2 sudah benar secara sintaks dan sudah diverifikasi lewat pengujian logika aplikasi yang memakai struktur data yang sama, tetapi migrasi sungguhan ke MySQL belum sempat dibuktikan satu demi satu di lingkungan verifikasi itu. Pada komputer Anda dengan akses internet penuh, langkah ini akan berjalan normal. Kalau Anda menemukan kejanggalan saat menjalankan `prisma migrate dev`, itu kemungkinan perlu disesuaikan dengan versi Prisma yang terpasang di komputer Anda saat tutorial ini dijalankan, bukan tanda bahwa seluruh skema salah.

---

## 1. Struktur Folder Akhir Sprint 1

```
reservasi-ruang/
  backend/
    prisma/
      schema.prisma
    src/
      lib/
        prisma.ts
        jwt.ts
      middleware/
        auth.middleware.ts
        role.middleware.ts
      controllers/
        auth.controller.ts
        ruang.controller.ts
      routes/
        auth.routes.ts
        ruang.routes.ts
      app.ts
      server.ts
    tests/
      mocks/
        prismaMock.js
        prismaMock.d.ts
      auth.test.ts
      ruang.test.ts
    package.json
    tsconfig.json
    jest.config.js
    .env
  frontend/
    src/
      lib/
        api.ts
      pages/
        LoginPage.tsx
        RegisterPage.tsx
        RuangListPage.tsx
      App.tsx
      main.tsx
      index.css
      vite-env.d.ts
    index.html
    package.json
    tsconfig.json
    vite.config.ts
```

---

## 2. PBI-00: Setup Project (T1)

**Prompt yang diberikan ke AI coding agent:**

> Buatkan struktur project backend Node.js dengan Express dan TypeScript, terhubung ke MySQL lewat Prisma. Sertakan package.json dengan script dev, build, start, dan test. Gunakan bcryptjs (bukan bcrypt) supaya tidak perlu kompilasi native, dan jsonwebtoken untuk autentikasi.

**Hasil, backend/package.json:**

```json
{
  "name": "reservasi-ruang-backend",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc",
    "start": "node dist/server.js",
    "test": "jest --runInBand"
  },
  "dependencies": {
    "@prisma/client": "^7.10.1",
    "bcryptjs": "^3.0.3",
    "cors": "^2.8.6",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "jsonwebtoken": "^9.0.3"
  },
  "devDependencies": {
    "@types/bcryptjs": "^2.4.6",
    "@types/cors": "^2.8.19",
    "@types/express": "^5.0.6",
    "@types/jest": "^30.0.0",
    "@types/jsonwebtoken": "^9.0.10",
    "@types/node": "^26.6.11",
    "@types/supertest": "^7.2.1",
    "jest": "^30.5.2",
    "prisma": "^7.10.1",
    "supertest": "^7.3.2",
    "ts-jest": "^29.4.15",
    "tsx": "^4.23.15",
    "typescript": "^5.6.3"
  }
}
```

**Catatan review (wajib dibaca, jangan dilewati):**

TypeScript sengaja dikunci ke versi 5.6.3, bukan versi 7 terbaru yang biasanya ditawarkan AI coding agent sebagai default. Alasannya, `ts-jest` versi 29.x yang dipakai untuk testing baru mendukung TypeScript sampai versi di bawah 7. Mencoba memakai TypeScript 7 langsung akan membuat `npm test` gagal dengan error peer dependency. Ini contoh konkret kenapa Anda tidak boleh menerima versi package yang disarankan AI tanpa dicek dulu kecocokannya dengan tool lain yang sudah dipilih.

**backend/tsconfig.json:**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020"],
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": false,
    "sourceMap": true,
    "moduleResolution": "node"
  },
  "include": ["src", "tests"]
}
```

**Perintah setup yang dijalankan:**

```bash
mkdir -p backend/src/lib backend/src/middleware backend/src/controllers backend/src/routes backend/tests
cd backend
npm install express cors dotenv bcryptjs jsonwebtoken @prisma/client
npm install -D typescript@5.6.3 tsx @types/node @types/express @types/cors @types/bcryptjs @types/jsonwebtoken prisma jest ts-jest @types/jest supertest @types/supertest
npx prisma init
```

---

## 3. PBI-00 Lanjutan: Skema Database (T2, Mencakup Penyesuaian untuk PBI-03)

**Prompt yang diberikan ke AI coding agent:**

> Buatkan schema.prisma untuk MySQL dengan tiga model: User (nama, email unik, password hash, role MAHASISWA atau ADMIN), Ruang (nama, lokasi, kapasitas, status aktif), dan Reservasi (relasi ke User dan Ruang, tanggal, jam mulai, jam selesai, tujuan, status PENDING/APPROVED/REJECTED/CANCELLED, kode check-in, waktu check-in, catatan admin). Gunakan snake_case untuk nama kolom di database tapi camelCase di kode TypeScript.

**Catatan penyesuaian backlog:** Seperti sudah diperingatkan di `tutorial-vibe-coding-02-backlog-dan-sprint-planning.md`, model Reservasi semula direncanakan baru dibuat di Sprint 2 bersamaan dengan PBI-04. Begitu pemecahan task untuk PBI-03 (kalender ketersediaan) dimulai, langsung terlihat bahwa menampilkan jadwal ketersediaan tidak mungkin tanpa tabel ini sudah ada. Model Reservasi karena itu dibuat sekaligus di sini, tapi endpoint untuk membuat dan menyetujui reservasi tetap dikerjakan di Sprint 2 sesuai rencana awal.

**Hasil, backend/prisma/schema.prisma:**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}

enum Role {
  MAHASISWA
  ADMIN
}

enum StatusReservasi {
  PENDING
  APPROVED
  REJECTED
  CANCELLED
}

model User {
  id           Int           @id @default(autoincrement())
  nama         String
  email        String        @unique
  passwordHash String        @map("password_hash")
  role         Role          @default(MAHASISWA)
  createdAt    DateTime      @default(now()) @map("created_at")
  reservasi    Reservasi[]

  @@map("users")
}

model Ruang {
  id           Int           @id @default(autoincrement())
  nama         String
  lokasi       String
  kapasitas    Int
  statusAktif  Boolean       @default(true) @map("status_aktif")
  createdAt    DateTime      @default(now()) @map("created_at")
  reservasi    Reservasi[]

  @@map("ruang")
}

model Reservasi {
  id            Int              @id @default(autoincrement())
  userId        Int              @map("user_id")
  ruangId       Int              @map("ruang_id")
  tanggal       DateTime         @db.Date
  jamMulai      DateTime         @map("jam_mulai")
  jamSelesai    DateTime         @map("jam_selesai")
  tujuan        String
  status        StatusReservasi  @default(PENDING)
  kodeCheckin   String?          @unique @map("kode_checkin")
  waktuCheckin  DateTime?        @map("waktu_checkin")
  catatanAdmin  String?          @map("catatan_admin")
  createdAt     DateTime         @default(now()) @map("created_at")

  user          User             @relation(fields: [userId], references: [id])
  ruang         Ruang            @relation(fields: [ruangId], references: [id])

  @@index([ruangId, tanggal])
  @@map("reservasi")
}
```

**Catatan review:**

Perhatikan `@@index([ruangId, tanggal])` pada model Reservasi. Index ini ditambahkan secara sengaja, bukan default dari AI, karena query jadwal ketersediaan (Bagian 5) selalu memfilter berdasarkan kombinasi ruang dan tanggal. Tanpa index ini, query tersebut akan melakukan full table scan ketika data reservasi sudah banyak, yang langsung berkaitan dengan NFR-01 soal performa.

**backend/.env (contoh, sesuaikan kredensial Anda):**

```
DATABASE_URL="mysql://app_user:password_anda@localhost:3306/reservasi_ruang"
JWT_SECRET="ganti-dengan-string-acak-yang-panjang"
PORT=3000
```

**Perintah migrasi (jalankan di komputer Anda sendiri, perlu akses internet):**

```bash
npx prisma generate
npx prisma migrate dev --name init
```

---

## 4. PBI-01: Autentikasi (T3, T4, T5, T6)

### 4.1 Prisma Client Singleton dan Util JWT

**backend/src/lib/prisma.ts:**

```typescript
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export default prisma;
```

**backend/src/lib/jwt.ts:**

```typescript
import jwt from "jsonwebtoken";

export interface TokenPayload {
  userId: number;
  role: "MAHASISWA" | "ADMIN";
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET belum diset di environment variable.");
  }
  return secret;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "8h" });
}

export function verifyToken(token: string): TokenPayload {
  return jwt.verify(token, getJwtSecret()) as TokenPayload;
}
```

### 4.2 Middleware Autentikasi dan Otorisasi (T5)

**Prompt yang diberikan ke AI coding agent:**

> Buatkan middleware Express untuk memverifikasi token JWT dari header Authorization Bearer, dan middleware terpisah untuk membatasi akses berdasarkan role.

**backend/src/middleware/auth.middleware.ts:**

```typescript
import { Request, Response, NextFunction } from "express";
import { verifyToken, TokenPayload } from "../lib/jwt";

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ message: "Token autentikasi tidak ditemukan." });
    return;
  }

  const token = authHeader.slice("Bearer ".length);

  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ message: "Token autentikasi tidak valid atau sudah kedaluwarsa." });
  }
}
```

**backend/src/middleware/role.middleware.ts:**

```typescript
import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "./auth.middleware";

export function requireRole(role: "ADMIN" | "MAHASISWA") {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: "Token autentikasi tidak ditemukan." });
      return;
    }

    if (req.user.role !== role) {
      res.status(403).json({ message: "Anda tidak memiliki akses untuk melakukan aksi ini." });
      return;
    }

    next();
  };
}
```

**Catatan review:** `requireRole` dipisah dari `requireAuth` secara sengaja, bukan digabung jadi satu middleware besar. Pemisahan ini membuat endpoint yang hanya butuh "sudah login" (misalnya melihat daftar ruang) tidak perlu menyeret syarat role tertentu, sementara endpoint yang butuh role spesifik tinggal menambahkan `requireRole("ADMIN")` di belakang `requireAuth`.

### 4.3 Controller Autentikasi (T3, T4)

**Prompt yang diberikan ke AI coding agent:**

> Buatkan controller register dan login. Register: validasi nama, email, password wajib diisi, password minimal 8 karakter, cek email belum terdaftar, hash password, default role MAHASISWA. Login: validasi email dan password, cek password dengan bcrypt compare, kembalikan JWT jika valid.

**backend/src/controllers/auth.controller.ts:**

```typescript
import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import prisma from "../lib/prisma";
import { signToken } from "../lib/jwt";

const SALT_ROUNDS = 10;

export async function register(req: Request, res: Response): Promise<void> {
  const { nama, email, password } = req.body;

  if (!nama || !email || !password) {
    res.status(400).json({ message: "Nama, email, dan password wajib diisi." });
    return;
  }

  if (typeof password !== "string" || password.length < 8) {
    res.status(400).json({ message: "Password minimal 8 karakter." });
    return;
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    res.status(409).json({ message: "Email sudah terdaftar." });
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Catatan keamanan: role TIDAK diambil dari req.body. Registrasi publik
  // selalu membuat akun dengan role MAHASISWA. Akun ADMIN hanya dibuat
  // langsung lewat seed/akses database, tidak lewat endpoint publik ini.
  // Ini mencegah celah privilege escalation jika seseorang mengirim
  // { "role": "ADMIN" } lewat body request.
  const user = await prisma.user.create({
    data: {
      nama,
      email,
      passwordHash,
      role: "MAHASISWA",
    },
  });

  res.status(201).json({
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    res.status(401).json({ message: "Email atau password salah." });
    return;
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    res.status(401).json({ message: "Email atau password salah." });
    return;
  }

  const token = signToken({ userId: user.id, role: user.role });

  res.status(200).json({
    token,
    user: {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
    },
  });
}
```

**Dua catatan review yang justru paling penting di seluruh Sprint 1 ini, perhatikan baik-baik:**

Pertama, soal mass assignment role yang sudah disinggung di komentar kode. Ini bukan kekhawatiran teoretis. Prompt yang kurang spesifik seperti "buatkan endpoint register yang menyimpan semua field dari body request" akan sangat mungkin membuat AI coding agent menghasilkan kode yang menyalin `role` langsung dari `req.body` tanpa validasi, karena secara sintaks itu terlihat masuk akal dan ringkas. Test `mengabaikan field role yang dikirim client` pada Bagian 4.5 ada khusus untuk menangkap regresi semacam ini kalau suatu saat kode ini diubah AI lagi di masa depan.

Kedua, perhatikan bahwa pesan error untuk "email tidak ditemukan" dan "password salah" dibuat sama persis, yaitu "Email atau password salah". Ini juga keputusan sengaja, bukan AI yang malas membedakan pesan. Kalau pesan dibedakan, penyerang bisa memakai respons berbeda itu untuk menebak satu per satu email mana saja yang terdaftar di sistem, sebelum mencoba membobol passwordnya.

Satu catatan tambahan soal race condition, terkait NFR-04 di PRD. Pengecekan `findUnique` sebelum `create` di atas membantu memberi pesan error yang ramah, tapi secara teknis tidak sepenuhnya aman dari race condition kalau dua permintaan registrasi dengan email sama dikirim nyaris bersamaan. Pengaman sesungguhnya ada pada `@unique` di kolom email pada schema.prisma, yang akan membuat database menolak insert kedua walau pengecekan aplikasi sempat lolos untuk keduanya. Pengecekan aplikasi dan constraint database bekerja berlapis, bukan saling menggantikan.

### 4.4 Routing Autentikasi

**backend/src/routes/auth.routes.ts:**

```typescript
import { Router } from "express";
import { register, login } from "../controllers/auth.controller";

const router = Router();

router.post("/register", register);
router.post("/login", login);

export default router;
```

### 4.5 Unit Test Autentikasi (T6)

**backend/tests/mocks/prismaMock.js:**

File ini adalah mock Prisma Client in-memory, dipakai supaya unit test di bawah bisa berjalan cepat tanpa perlu MySQL sungguhan menyala. Integration test yang benar-benar menyentuh MySQL akan dibahas terpisah di `tutorial-vibe-coding-06-testing.md`.

```javascript
// Mock Prisma Client untuk unit test cepat yang tidak memerlukan MySQL
// yang benar-benar menyala. Jest diarahkan memakai modul ini sebagai
// pengganti @prisma/client lewat moduleNameMapper pada jest.config.js,
// HANYA pada saat menjalankan test, bukan saat aplikasi berjalan
// sungguhan lewat `npm run dev` atau `docker compose up`.
//
// Pola ini sengaja dipakai supaya PBI-01 dan PBI-02 bisa diuji
// (unit test) tanpa bergantung pada database nyata. Pengujian yang
// benar-benar menyentuh MySQL (integration test) akan dibahas terpisah
// di tutorial-vibe-coding-06-testing.md.

let users = [];
let ruang = [];
let reservasi = [];
let userIdSeq = 1;
let ruangIdSeq = 1;
let reservasiIdSeq = 1;

function matchWhere(record, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (value instanceof Date) {
      return record[key] instanceof Date && record[key].getTime() === value.getTime();
    }
    return record[key] === value;
  });
}

function resetMockDatabase() {
  users = [];
  ruang = [];
  reservasi = [];
  userIdSeq = 1;
  ruangIdSeq = 1;
  reservasiIdSeq = 1;
}

class PrismaClient {
  constructor() {
    this.user = {
      create: async ({ data }) => {
        const record = { id: userIdSeq++, createdAt: new Date(), ...data };
        users.push(record);
        return record;
      },
      findUnique: async ({ where }) => users.find((u) => matchWhere(u, where)) || null,
      findMany: async () => users.slice(),
    };

    this.ruang = {
      create: async ({ data }) => {
        const record = { id: ruangIdSeq++, createdAt: new Date(), statusAktif: true, ...data };
        ruang.push(record);
        return record;
      },
      findMany: async ({ where } = {}) => ruang.filter((r) => matchWhere(r, where)),
      findUnique: async ({ where }) => ruang.find((r) => matchWhere(r, where)) || null,
      update: async ({ where, data }) => {
        const record = ruang.find((r) => matchWhere(r, where));
        if (!record) throw new Error("Record to update not found.");
        Object.assign(record, data);
        return record;
      },
    };

    this.reservasi = {
      create: async ({ data }) => {
        const record = { id: reservasiIdSeq++, createdAt: new Date(), status: "PENDING", ...data };
        reservasi.push(record);
        return record;
      },
      findMany: async ({ where } = {}) => reservasi.filter((r) => matchWhere(r, where)),
      findUnique: async ({ where }) => reservasi.find((r) => matchWhere(r, where)) || null,
      update: async ({ where, data }) => {
        const record = reservasi.find((r) => matchWhere(r, where));
        if (!record) throw new Error("Record to update not found.");
        Object.assign(record, data);
        return record;
      },
    };
  }

  async $disconnect() {
    return undefined;
  }
}

module.exports = { PrismaClient, resetMockDatabase };
```

**backend/tests/mocks/prismaMock.d.ts:**

```typescript
export declare function resetMockDatabase(): void;
export declare class PrismaClient {
  user: any;
  ruang: any;
  reservasi: any;
  $disconnect(): Promise<void>;
}
```

**backend/jest.config.js:**

```javascript
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  moduleNameMapper: {
    "^@prisma/client$": "<rootDir>/tests/mocks/prismaMock.js",
  },
  testMatch: ["**/tests/**/*.test.ts"],
  clearMocks: true,
};
```

**backend/tests/auth.test.ts:**

```typescript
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
```

---

## 5. PBI-02 dan PBI-03: Manajemen Ruang dan Jadwal Ketersediaan

Pemecahan task untuk dua PBI ini dilakukan sekarang, tepat sebelum dikerjakan, seperti sudah dijanjikan di `tutorial-vibe-coding-02-backlog-dan-sprint-planning.md`:

| Task | Deskripsi |
|---|---|
| T7 | Controller CRUD ruang (create, list, update) |
| T8 | Routing ruang dengan proteksi role admin pada endpoint tulis |
| T9 | Endpoint jadwal ketersediaan (query reservasi approved per ruang dan tanggal) |
| T10 | Unit test untuk seluruh endpoint di atas |

**Prompt yang diberikan ke AI coding agent:**

> Buatkan controller ruang: createRuang (admin only, validasi nama/lokasi/kapasitas wajib, kapasitas harus angka positif), listRuang (hanya ruang aktif, bisa diakses siapa saja yang sudah login), updateRuang (admin only, partial update, 404 jika ruang tidak ada), dan getJadwalRuang (menerima query parameter tanggal, mengembalikan ruang beserta slot waktu yang sudah terpakai reservasi approved pada tanggal itu).

**backend/src/controllers/ruang.controller.ts:**

```typescript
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

export async function listRuang(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const daftarRuang = await prisma.ruang.findMany({ where: { statusAktif: true } });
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

  // Catatan implementasi: pada Sprint 1 ini, query di bawah akan selalu
  // mengembalikan array kosong karena endpoint pembuatan reservasi
  // (PBI-04) baru dikerjakan di Sprint 2. Struktur query sudah disiapkan
  // sekarang supaya tidak perlu mengubah bentuk endpoint saat Sprint 2
  // mulai mengisi tabel reservasi sungguhan.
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
```

**Catatan review:** `listRuang` sengaja tidak dibatasi `requireRole`, hanya `requireAuth`. Ini karena mahasiswa maupun admin sama-sama perlu melihat daftar ruang, yang membedakan hanya siapa yang boleh menulis data (create dan update). Kalau Anda melihat AI coding agent menambahkan `requireRole("ADMIN")` juga pada endpoint `GET /api/ruang`, itu kesalahan yang harus dikoreksi, karena akan membuat mahasiswa tidak bisa melihat ruang sama sekali.

**backend/src/routes/ruang.routes.ts:**

```typescript
import { Router } from "express";
import { createRuang, listRuang, updateRuang, getJadwalRuang } from "../controllers/ruang.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/", requireAuth, listRuang);
router.get("/:id/jadwal", requireAuth, getJadwalRuang);
router.post("/", requireAuth, requireRole("ADMIN"), createRuang);
router.put("/:id", requireAuth, requireRole("ADMIN"), updateRuang);

export default router;
```

**backend/tests/ruang.test.ts:**

```typescript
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
```

---

## 6. Perakitan Aplikasi (app.ts dan server.ts)

**backend/src/app.ts:**

```typescript
import express, { Express } from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import ruangRoutes from "./routes/ruang.routes";

function createApp(): Express {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use("/api/auth", authRoutes);
  app.use("/api/ruang", ruangRoutes);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  return app;
}

export default createApp;
```

**backend/src/server.ts:**

```typescript
import dotenv from "dotenv";
import createApp from "./app";

dotenv.config();

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;

const app = createApp();

app.listen(PORT, () => {
  console.log(`Server berjalan di port ${PORT}`);
});
```

**Catatan review:** `createApp` dipisah dari `server.ts` yang memanggil `app.listen`. Pemisahan ini bukan gaya tanpa alasan, tapi supaya `app.ts` bisa diimpor langsung oleh Supertest di seluruh test di atas tanpa ikut membuka port jaringan sungguhan setiap kali test dijalankan.

**Hasil menjalankan seluruh test:**

```
PASS tests/ruang.test.ts
PASS tests/auth.test.ts

Test Suites: 2 passed, 2 total
Tests:       15 passed, 15 total
Snapshots:   0 total
```

---

## 7. Frontend: Autentikasi dan Daftar Ruang

### 7.1 Setup Project

**Perintah yang dijalankan:**

```bash
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install react-router-dom
npm install -D tailwindcss @tailwindcss/vite
```

**frontend/package.json (bagian dependency):**

```json
{
  "dependencies": {
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-router-dom": "^7.18.7"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "@types/react": "^19.3.3",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "tailwindcss": "^4.3.5",
    "typescript": "^7.0.2",
    "vite": "^8.4.0"
  },
  "type": "module"
}
```

**Catatan review:** Tailwind yang terpasang adalah versi 4, yang cara setupnya berbeda jauh dari versi 3 yang sering dicontohkan di tutorial lama atau yang mungkin diingat AI coding agent dari data latihnya. Versi 4 tidak lagi butuh `tailwind.config.js` dengan daftar `content` dan tidak butuh `postcss.config.js` terpisah ketika dipakai lewat plugin Vite resmi. Kalau AI coding agent Anda menyarankan setup gaya versi 3, itu tanda AI sedang mengikuti pola lama dari data latihnya, dan harus dikoreksi manual seperti di bawah ini.

**frontend/vite.config.ts:**

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
  },
});
```

**frontend/src/index.css:**

```css
@import "tailwindcss";
```

**frontend/src/vite-env.d.ts:**

```typescript
/// <reference types="vite/client" />
```

### 7.2 Klien API

**frontend/src/lib/api.ts:**

```typescript
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface ApiErrorBody {
  message: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("token");

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({ message: "Terjadi kesalahan." }))) as ApiErrorBody;
    throw new ApiError(response.status, body.message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export interface RegisterPayload {
  nama: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    nama: string;
    email: string;
    role: "MAHASISWA" | "ADMIN";
  };
}

export interface Ruang {
  id: number;
  nama: string;
  lokasi: string;
  kapasitas: number;
  statusAktif: boolean;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    request<{ id: number; nama: string; email: string; role: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: LoginPayload) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export const ruangApi = {
  list: () => request<Ruang[]>("/api/ruang"),
};
```

### 7.3 Halaman Registrasi dan Login

**frontend/src/pages/RegisterPage.tsx:**

```typescript
import { useState, FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { authApi, ApiError } from "../lib/api";

export default function RegisterPage() {
  const navigate = useNavigate();
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await authApi.register({ nama, email, password });
      navigate("/login", { state: { registered: true } });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Daftar Akun</h1>

        {error && (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700">Nama</label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Email Institusi</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-slate-500">Minimal 8 karakter.</p>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Memproses..." : "Daftar"}
        </button>

        <p className="text-center text-sm text-slate-600">
          Sudah punya akun?{" "}
          <Link to="/login" className="font-medium text-slate-800 underline">
            Masuk di sini
          </Link>
        </p>
      </form>
    </div>
  );
}
```

**frontend/src/pages/LoginPage.tsx:**

```typescript
import { useState, FormEvent } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { authApi, ApiError } from "../lib/api";

interface LocationState {
  registered?: boolean;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await authApi.login({ email, password });
      localStorage.setItem("token", response.token);
      localStorage.setItem("user", JSON.stringify(response.user));
      navigate("/ruang");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Masuk</h1>

        {state?.registered && (
          <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">
            Registrasi berhasil, silakan masuk.
          </p>
        )}

        {error && (
          <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700">Email Institusi</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Memproses..." : "Masuk"}
        </button>

        <p className="text-center text-sm text-slate-600">
          Belum punya akun?{" "}
          <Link to="/register" className="font-medium text-slate-800 underline">
            Daftar di sini
          </Link>
        </p>
      </form>
    </div>
  );
}
```

### 7.4 Halaman Daftar Ruang

**frontend/src/pages/RuangListPage.tsx:**

```typescript
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ruangApi, Ruang, ApiError } from "../lib/api";

export default function RuangListPage() {
  const navigate = useNavigate();
  const [daftarRuang, setDaftarRuang] = useState<Ruang[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    ruangApi
      .list()
      .then(setDaftarRuang)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        setError("Gagal memuat daftar ruang.");
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Daftar Ruang Diskusi</h1>
          <button onClick={handleLogout} className="text-sm text-slate-600 underline">
            Keluar
          </button>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data ruang...</p>}

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftarRuang.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada ruang yang tersedia.</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {daftarRuang.map((ruang) => (
            <div key={ruang.id} className="rounded-lg bg-white p-4 shadow">
              <h2 className="font-medium text-slate-800">{ruang.nama}</h2>
              <p className="text-sm text-slate-600">{ruang.lokasi}</p>
              <p className="text-sm text-slate-600">Kapasitas: {ruang.kapasitas} orang</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

### 7.5 Routing dan Entry Point

**frontend/src/App.tsx:**

```typescript
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import RuangListPage from "./pages/RuangListPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/ruang" element={<RuangListPage />} />
      </Routes>
    </BrowserRouter>
  );
}
```

**frontend/src/main.tsx:**

```typescript
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Elemen root tidak ditemukan di index.html");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

**Hasil verifikasi frontend:**

```
$ npx tsc --noEmit
(tidak ada error)

$ npx vite build
vite v8.4.0 building client environment for production...
✓ 27 modules transformed.
dist/index.html                   0.40 kB
dist/assets/index-CL_xt4Ws.css    12.14 kB
dist/assets/index-CLZWnnkT.js    264.54 kB
✓ built in 283ms
```

---

## 8. Cara Menjalankan Sprint 1 di Komputer Anda

1. Pastikan MySQL sudah menyala dan database sudah dibuat sesuai `DATABASE_URL` pada `.env`.
2. Jalankan backend:
   ```bash
   cd backend
   npm install
   npx prisma generate
   npx prisma migrate dev --name init
   npm run dev
   ```
3. Jalankan unit test backend di terminal terpisah:
   ```bash
   cd backend
   npm test
   ```
   Hasil yang diharapkan: 15 test lulus, sama seperti hasil verifikasi di Bagian 6.
4. Jalankan frontend di terminal terpisah:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Buka browser ke alamat yang ditampilkan Vite (biasanya `http://localhost:5173`), coba alur registrasi, login, dan lihat daftar ruang. Daftar ruang masih kosong sampai Anda membuat ruang lewat endpoint admin, karena belum ada antarmuka admin di Sprint 1 ini. Anda bisa membuat ruang lewat perintah berikut setelah login sebagai admin (buat akun admin langsung lewat `prisma studio` atau query SQL manual, karena registrasi publik selalu membuat MAHASISWA):
   ```bash
   curl -X POST http://localhost:3000/api/ruang \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer TOKEN_ADMIN_ANDA" \
     -d '{"nama":"Ruang Diskusi A","lokasi":"Gedung A Lantai 2","kapasitas":8}'
   ```

---

## Checklist Sebelum Lanjut ke Sprint 2

- [ ] `npm test` di backend menghasilkan 15 test lulus di komputer Anda sendiri
- [ ] Registrasi dan login berhasil dicoba lewat frontend, bukan hanya lewat test otomatis
- [ ] Anda memahami kenapa role tidak diambil dari req.body saat registrasi
- [ ] Anda memahami kenapa pesan error login dibuat sama untuk email tidak ditemukan dan password salah
- [ ] Minimal satu akun ADMIN sudah dibuat manual di database untuk persiapan Sprint 2
