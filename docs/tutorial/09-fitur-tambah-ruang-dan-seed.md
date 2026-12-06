# Tutorial 09: Fitur Tambah Ruang, Kelola Ruang, dan Seed Data Awal

## Bagian 0: Status dan Konteks

Tutorial ini menutup gap yang dicatat sebagai item **6a** di `docs/research_steps.md`,
ditemukan 7 Desember 2026 saat validasi Deployment (file 8): `docker compose down -v`
mengosongkan volume MySQL, dan ternyata TIDAK ADA cara membuat data `Ruang` baru
selain INSERT SQL manual. `POST /api/ruang` (admin-only) sudah ada sejak Sprint 1,
tapi frontend tidak pernah punya form untuk memanggilnya, dan tidak ada seed script.

Ini **bukan** bagian dari urutan Sprint 1-3 atau FR resmi manapun. Ini perbaikan gap
operasional, dibahas di percakapan terpisah sesuai kesepakatan di `research_steps.md`.

Status: **ditulis prospektif, BELUM direview final/disetujui, BELUM diterapkan ke
kode nyata.** Sama seperti semua tutorial sebelumnya di proyek ini, kode di bawah
belum pernah benar-benar dijalankan (sandbox tidak bisa menjalankan Docker/npm,
lihat `research_steps.md` bagian "Keterbatasan Lingkungan"). Bagian 7 di bawah
mencatat secara eksplisit bagian mana yang risikonya paling tinggi untuk meleset.

## Bagian 1: Cakupan yang Disepakati

Setelah didiskusikan, cakupan yang disepakati (bukan cuma "tambah", tapi "kelola"):

1. **Form Tambah Ruang** untuk admin -- menutup gap utama 6a.
2. **Halaman Kelola Ruang** untuk admin -- menampilkan SEMUA ruang (termasuk yang
   nonaktif, yang sebelumnya tidak kelihatan di mana pun), dengan tombol
   nonaktifkan/aktifkan. Ini memakai `PUT /api/ruang/:id` yang sudah ada sejak
   Sprint 1 (sudah mendukung field `statusAktif`), jadi tidak perlu endpoint baru
   untuk bagian ini.
3. **`prisma/seed.ts`** sebagai pelengkap, dibuat idempoten (aman dijalankan
   berulang) dan diwire otomatis ke `docker-entrypoint.sh`, supaya skenario yang
   memicu 6a (`docker compose down -v` mengosongkan volume) tidak membuat aplikasi
   benar-benar kosong tanpa ruang sama sekali.

Yang **tidak** termasuk cakupan ini (sengaja, supaya scope tidak melebar tanpa
kebutuhan eksplisit): edit nama/lokasi/kapasitas ruang yang sudah ada (hanya toggle
status), dan penghapusan ruang permanen (`DELETE`) -- backend juga tidak punya
endpoint ini, dan menonaktifkan sudah cukup untuk kasus penggunaan saat ini (ruang
dengan reservasi lama tidak boleh hilang begitu saja dari riwayat).

## Bagian 2: Keputusan Desain dan Alasannya

### 2.1 Satu endpoint existing diperluas, bukan endpoint baru

`GET /api/ruang` sejak Sprint 1 selalu memfilter `where: { statusAktif: true }`
(baik untuk mahasiswa maupun admin). Daripada membuat endpoint terpisah
`GET /api/ruang/admin`, cukup tambah query parameter opsional `?semua=true` yang
HANYA berlaku untuk role ADMIN:

```
GET /api/ruang              -> selalu statusAktif: true (perilaku lama, tidak berubah)
GET /api/ruang?semua=true   -> admin: semua ruang. mahasiswa: diabaikan, tetap statusAktif: true
```

Alasan: perilaku default tidak berubah sama sekali (semua test lama tetap valid
tanpa modifikasi), dan mahasiswa yang iseng menambah `?semua=true` di URL tidak
mendapat apa-apa yang berbeda (bukan 403, karena ini cuma flag filter, bukan aksi
istimewa) -- tetap konsisten dengan desain role-check yang sudah ada (role tidak
pernah membuka akses lebih dari yang seharusnya meski parameter request
dimanipulasi).

### 2.2 Dua halaman terpisah, bukan satu

Mengikuti pola yang sudah konsisten di proyek ini (`ReservasiFormPage` terpisah
dari `ReservasiSayaPage`/`ReservasiAdminPage`): **`KelolaRuangPage.tsx`** (daftar +
toggle status, route `/admin/ruang`) terpisah dari **`TambahRuangPage.tsx`** (form,
route `/admin/ruang/baru`), ditautkan lewat tombol "+ Tambah Ruang".

### 2.3 Proteksi role ADMIN di frontend: guard eksplisit saat mount

Pola yang sudah ada di `ReservasiAdminPage.tsx`/`DashboardPage.tsx` TIDAK melakukan
pengecekan role saat mount -- mereka langsung memanggil API yang butuh data
(`listAdmin`/`utilisasi`), dan baru menampilkan pesan error kalau backend membalas
403. Pola ini tidak bisa dipakai apa adanya di `TambahRuangPage` karena membuat
form tidak butuh panggilan GET apa pun saat mount (tidak ada data yang perlu
dimuat sebelum user mengisi form) -- tidak ada momen alami untuk memicu 403
sebelum submit.

Keputusan: tambah guard eksplisit di kedua halaman baru, memakai field yang SUDAH
disimpan di `localStorage` ("user", persis field yang sudah dipakai
`RuangListPage.tsx` untuk menyembunyikan/menampilkan link admin) -- bukan mekanisme
baru, cuma perluasan pemakaian field yang sudah ada:

```tsx
const userTersimpan = localStorage.getItem("user");
const user: UserTersimpan | null = userTersimpan ? JSON.parse(userTersimpan) : null;
if (user?.role !== "ADMIN") {
  navigate("/ruang");
  return;
}
```

Catatan penting: ini proteksi UX (supaya mahasiswa tidak melihat form admin kalau
menebak URL-nya), BUKAN pengganti proteksi backend. `requireRole("ADMIN")` di
`ruang.routes.ts` tetap satu-satunya penjamin keamanan sungguhan -- data di
`localStorage` bisa dimanipulasi manual lewat DevTools browser, jadi kalau guard
frontend ini berhasil "dilewati" secara paksa, backend tetap menolak dengan 403.

### 2.4 Setelah submit sukses: pesan + opsi "tambah lagi"

Mengikuti pola `ReservasiFormPage` (kartu sukses + link, bukan auto-redirect),
ditambah satu tombol "Tambah ruang lain" (reset form tanpa reload halaman) --
karena skenario nyata di baliknya adalah admin mengisi beberapa ruang sekaligus
setelah volume database kosong.

### 2.5 Seed data: idempoten dan diwire otomatis ke container

Prisma 7 memindahkan konfigurasi seed ke `prisma.config.ts` (bukan lagi field
`"prisma": {"seed": ...}` di `package.json`, pola Prisma 6 ke bawah), dan TIDAK
lagi menjalankannya otomatis setelah `migrate dev`/`migrate reset` -- harus
dipicu eksplisit lewat `npx prisma db seed`. **[High confidence, diverifikasi
lewat dokumentasi resmi Prisma v7, bukan ingatan Claude, karena Prisma 7 rilis
setelah cutoff pengetahuan Januari 2026]**:

> "Prisma ORM's integrated seeding functionality expects a command in the "seed"
> key in the migrations object of your prisma.config.ts... Seeding is only
> triggered explicitly via this command."
> -- https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/seeding

Supaya skenario pemicu 6a (`docker compose down -v` mengosongkan volume) tidak
membuat aplikasi kosong lagi di masa depan, seed diwire otomatis ke
`docker-entrypoint.sh` (dijalankan setelah `migrate deploy`, sebelum server
start), BUKAN cuma didokumentasikan sebagai langkah manual. Supaya ini aman
dijalankan di SETIAP start container (bukan cuma sekali saat volume baru), seed
script dibuat idempoten: cek dulu `prisma.ruang.count()`, lewati kalau sudah ada
isinya.

Detail packaging Docker untuk opsi ini (bukan keputusan desain, tapi konsekuensi
teknis yang harus ditangani) ada di Bagian 5.3.

## Bagian 3: Backend -- `listRuang` Diperluas untuk Admin

### 3.1 Kode

`backend/src/controllers/ruang.controller.ts`, ganti fungsi `listRuang`:

```ts
export async function listRuang(req: AuthenticatedRequest, res: Response): Promise<void> {
  // Query opsional ?semua=true, HANYA berlaku untuk admin. Mahasiswa yang
  // menambahkan parameter ini tidak mendapat apa pun yang berbeda --
  // tetap melihat hanya ruang aktif, persis seperti tanpa parameter sama
  // sekali. Ini bukan endpoint terpisah karena perbedaannya cuma soal
  // FILTER data, bukan AKSI istimewa yang perlu endpoint/izin tersendiri.
  const tampilkanSemua = req.user?.role === "ADMIN" && req.query.semua === "true";

  const daftarRuang = tampilkanSemua
    ? await prisma.ruang.findMany()
    : await prisma.ruang.findMany({ where: { statusAktif: true } });

  res.status(200).json(daftarRuang);
}
```

(Parameter sebelumnya `_req` berubah jadi `req` karena sekarang benar-benar
dipakai untuk membaca `req.user` dan `req.query`.)

Tidak ada perubahan di `createRuang` atau `updateRuang` -- keduanya sudah benar
sejak Sprint 1 dan sudah cukup untuk kebutuhan "Tambah Ruang" dan "toggle status".
Tidak ada perubahan di `ruang.routes.ts` -- `GET /api/ruang` tetap satu route yang
sama, cuma query string-nya yang baru.

### 3.2 Unit Test Baru

Tambahkan di `backend/tests/ruang.test.ts`, di dalam `describe("GET /api/ruang")`
yang sudah ada:

```ts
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
```

Prediksi: `npm test` total jadi **50/50** (48 lama + 2 baru ini). Mock
`prismaMock.js` tidak perlu diubah -- `findMany({ where } = {})` di mock sudah
generik (lihat `matchWhere`), memanggil `findMany()` tanpa argumen (kasus
`tampilkanSemua`) otomatis mengembalikan semua record tanpa filter.

## Bagian 4: Frontend

### 4.1 `frontend/src/lib/api.ts` -- Tambahan

Tambahkan interface dan method baru (letakkan dekat interface/method `Ruang`/
`ruangApi` yang sudah ada):

```ts
export interface CreateRuangPayload {
  nama: string;
  lokasi: string;
  kapasitas: number;
}

export interface UpdateRuangPayload {
  nama?: string;
  lokasi?: string;
  kapasitas?: number;
  statusAktif?: boolean;
}
```

Ganti `ruangApi` yang sudah ada menjadi:

```ts
export const ruangApi = {
  list: () => request<Ruang[]>("/api/ruang"),
  listSemua: () => request<Ruang[]>("/api/ruang?semua=true"),
  jadwal: (ruangId: number, tanggal: string) =>
    request<JadwalRuang>(`/api/ruang/${ruangId}/jadwal?tanggal=${tanggal}`),
  create: (payload: CreateRuangPayload) =>
    request<Ruang>("/api/ruang", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: number, payload: UpdateRuangPayload) =>
    request<Ruang>(`/api/ruang/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
```

### 4.2 `frontend/src/pages/KelolaRuangPage.tsx` (baru)

```tsx
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, Ruang, ApiError } from "../lib/api";

interface UserTersimpan {
  role: "MAHASISWA" | "ADMIN";
}

export default function KelolaRuangPage() {
  const navigate = useNavigate();
  const [diizinkan, setDiizinkan] = useState(false);
  const [daftarRuang, setDaftarRuang] = useState<Ruang[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    setLoading(true);
    setError(null);
    ruangApi
      .listSemua()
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
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const userTersimpan = localStorage.getItem("user");
    const user: UserTersimpan | null = userTersimpan ? JSON.parse(userTersimpan) : null;
    if (user?.role !== "ADMIN") {
      navigate("/ruang");
      return;
    }

    setDiizinkan(true);
    muatUlang();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  async function toggleStatus(ruang: Ruang) {
    setMemproses(ruang.id);
    setError(null);
    try {
      await ruangApi.update(ruang.id, { statusAktif: !ruang.statusAktif });
      muatUlang();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setMemproses(null);
    }
  }

  if (!diizinkan) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Kelola Ruang</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link
              to="/admin/ruang/baru"
              className="rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white"
            >
              + Tambah Ruang
            </Link>
            <Link to="/ruang" className="text-slate-600 underline">
              Kembali ke Daftar Ruang
            </Link>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data ruang...</p>}
        {error && <p className="mb-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && daftarRuang.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada ruang. Klik "+ Tambah Ruang" untuk membuat yang pertama.</p>
        )}

        <div className="space-y-3">
          {daftarRuang.map((ruang) => (
            <div
              key={ruang.id}
              className="flex items-center justify-between rounded-lg bg-white p-4 shadow"
            >
              <div>
                <h2 className="font-medium text-slate-800">
                  {ruang.nama}{" "}
                  <span
                    className={`ml-2 rounded px-2 py-0.5 text-xs font-medium ${
                      ruang.statusAktif
                        ? "bg-green-100 text-green-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {ruang.statusAktif ? "Aktif" : "Nonaktif"}
                  </span>
                </h2>
                <p className="text-sm text-slate-600">{ruang.lokasi}</p>
                <p className="text-sm text-slate-600">Kapasitas: {ruang.kapasitas} orang</p>
              </div>
              <button
                onClick={() => toggleStatus(ruang)}
                disabled={memproses === ruang.id}
                className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
              >
                {memproses === ruang.id
                  ? "Memproses..."
                  : ruang.statusAktif
                  ? "Nonaktifkan"
                  : "Aktifkan"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

### 4.3 `frontend/src/pages/TambahRuangPage.tsx` (baru)

```tsx
import { useEffect, useState, FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, ApiError } from "../lib/api";

interface UserTersimpan {
  role: "MAHASISWA" | "ADMIN";
}

export default function TambahRuangPage() {
  const navigate = useNavigate();
  const [diizinkan, setDiizinkan] = useState(false);
  const [nama, setNama] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [kapasitas, setKapasitas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const userTersimpan = localStorage.getItem("user");
    const user: UserTersimpan | null = userTersimpan ? JSON.parse(userTersimpan) : null;
    if (user?.role !== "ADMIN") {
      navigate("/ruang");
      return;
    }

    setDiizinkan(true);
  }, [navigate]);

  function resetForm() {
    setNama("");
    setLokasi("");
    setKapasitas("");
    setSukses(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await ruangApi.create({
        nama,
        lokasi,
        kapasitas: Number(kapasitas),
      });
      setSukses(true);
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

  if (!diizinkan) {
    return null;
  }

  if (sukses) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 text-center shadow">
          <p className="text-sm text-green-700">Ruang "{nama}" berhasil ditambahkan.</p>
          <div className="flex flex-col gap-2">
            <button onClick={resetForm} className="font-medium text-slate-800 underline">
              Tambah ruang lain
            </button>
            <Link to="/admin/ruang" className="font-medium text-slate-800 underline">
              Lihat Kelola Ruang
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Tambah Ruang</h1>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Nama Ruang</label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Lokasi</label>
          <input
            type="text"
            required
            value={lokasi}
            onChange={(e) => setLokasi(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Kapasitas (orang)</label>
          <input
            type="number"
            min={1}
            required
            value={kapasitas}
            onChange={(e) => setKapasitas(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Menyimpan..." : "Simpan Ruang"}
        </button>

        <Link to="/admin/ruang" className="block text-center text-sm text-slate-600 underline">
          Batal, kembali ke Kelola Ruang
        </Link>
      </form>
    </div>
  );
}
```

Catatan teknis: `kapasitas` dikirim lewat `<input type="number">`, nilainya di
state React adalah string (`kapasitas: string`), harus di-`Number(...)` sebelum
dikirim ke `ruangApi.create` -- kalau lupa, backend menolak dengan 400 ("Kapasitas
harus berupa angka lebih besar dari nol.") karena `typeof kapasitas !== "number"`.
Kode di atas sudah menanganinya di `handleSubmit`.

### 4.4 `frontend/src/pages/RuangListPage.tsx` -- Tambah Link

Tambahkan link "Kelola Ruang" di blok admin-only yang sudah ada:

```tsx
            {user?.role === "ADMIN" && (
              <>
                <Link to="/admin/ruang" className="text-slate-600 underline">
                  Kelola Ruang
                </Link>
                <Link to="/admin/reservasi" className="text-slate-600 underline">
                  Kelola Reservasi
                </Link>
                <Link to="/admin/dashboard" className="text-slate-600 underline">
                  Dashboard
                </Link>
              </>
            )}
```

(Cuma menambah satu `<Link>` baru di awal blok yang sudah ada, tidak ada yang
dihapus.)

### 4.5 `frontend/src/App.tsx` -- Tambah Route

```tsx
import KelolaRuangPage from "./pages/KelolaRuangPage";
import TambahRuangPage from "./pages/TambahRuangPage";
```

```tsx
        <Route path="/admin/ruang" element={<KelolaRuangPage />} />
        <Route path="/admin/ruang/baru" element={<TambahRuangPage />} />
```

(Ditambahkan di antara route `/ruang/:ruangId/reservasi` dan `/reservasi/saya`,
atau di mana pun selama di dalam `<Routes>`.)

## Bagian 5: Seed Data Awal

### 5.1 `backend/prisma/seed.ts` (baru)

```ts
// Seed data awal, idempoten: aman dijalankan berulang (termasuk setiap
// kali container start lewat docker-entrypoint.sh, lihat Bagian 5.3) --
// kalau tabel ruang sudah berisi data apa pun, seed dilewati sama
// sekali, tidak pernah menambah duplikat.
import prisma from "../src/lib/prisma";

const CONTOH_RUANG = [
  { nama: "Ruang Diskusi A", lokasi: "Gedung A Lantai 2", kapasitas: 8 },
  { nama: "Ruang Diskusi B", lokasi: "Gedung A Lantai 3", kapasitas: 6 },
  { nama: "Ruang Diskusi C", lokasi: "Gedung B Lantai 1", kapasitas: 12 },
];

async function main() {
  const jumlahRuang = await prisma.ruang.count();

  if (jumlahRuang > 0) {
    console.log(`Seed dilewati: sudah ada ${jumlahRuang} ruang di database.`);
    return;
  }

  await prisma.ruang.createMany({ data: CONTOH_RUANG });
  console.log(`Seed selesai: ${CONTOH_RUANG.length} ruang contoh ditambahkan.`);
}

main()
  .catch((err) => {
    console.error("Seed gagal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

Menggunakan ulang `src/lib/prisma.ts` (singleton `PrismaClient` + adapter
`@prisma/adapter-mariadb` yang sama persis dipakai aplikasi) daripada membuat
koneksi Prisma terpisah -- lebih sedikit kode, dan otomatis konsisten kalau nanti
pola koneksi di `prisma.ts` berubah lagi (seperti sudah terjadi sekali di proyek
ini, lihat "Temuan Teknis Penting" di `research_steps.md`).

### 5.2 `backend/prisma.config.ts` -- Tambah Konfigurasi Seed

```ts
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
```

(Cuma menambah field `seed` di dalam objek `migrations` yang sudah ada.)

### 5.3 Packaging: `tsx` Harus Ada di Image Produksi, `src/` Juga

Ini bagian paling berisiko secara teknis di tutorial ini, jadi ditulis rinci.

**Masalah 1 -- `tsx` adalah devDependency.** Perintah seed (`tsx prisma/seed.ts`)
butuh binary `tsx` tersedia saat `npx prisma db seed` dijalankan. Tapi stage
runtime Dockerfile menjalankan `npm ci --omit=dev`, yang MENGECUALIKAN
`devDependencies` -- termasuk `tsx`, yang sekarang ada di situ. Tanpa perbaikan,
`npx prisma db seed` di dalam container akan gagal dengan "command not found"
atau serupa.

**Perbaikan:** pindahkan `tsx` dari `devDependencies` ke `dependencies` di
`backend/package.json`. Ini persis pola yang sudah diterapkan proyek ini untuk
`prisma` sendiri di tutorial Containerization (file 7): "`prisma` dipindah dari
devDependencies ke dependencies (dibutuhkan CLI-nya di image produksi untuk
`migrate deploy` saat container start)" -- alasan yang sama persis berlaku untuk
`tsx` di sini.

**Masalah 2 -- `src/` tidak ada di stage runtime.** Stage runtime Dockerfile saat
ini HANYA menyalin `dist/` (hasil kompilasi) dari stage builder, bukan `src/`
(kode sumber TypeScript). Tapi `prisma/seed.ts` menjalankan `import prisma from
"../src/lib/prisma"` -- path ini mengarah ke source TypeScript, bukan ke
`dist/lib/prisma.js`. Tanpa `src/` ada di dalam image, `tsx` tidak akan menemukan
file yang diimpor dan seed akan gagal dengan error "module not found".

**Perbaikan yang dipilih:** tambahkan `COPY --from=builder /app/src ./src` di
stage runtime -- menyalin `src/` dari stage BUILDER (bukan `COPY src ./src` dari
host). Ini penting: `backend/.dockerignore` sengaja mengecualikan
`src/generated` dari context build (supaya `prisma generate` di dalam image
tidak tertimpa hasil generate lokal di Mac, lihat `research_steps.md`). Kalau
disalin langsung dari host, `src/generated/prisma` (client hasil `prisma
generate` yang nyata di dalam container) tidak akan ikut, dan import
`../generated/prisma/client` di `src/lib/prisma.ts` akan gagal. Menyalin dari
stage builder (`--from=builder`) mengambil `src/generated/prisma` yang SUDAH
di-generate di dalam container itu sendiri, bukan dari host -- `.dockerignore`
tidak berlaku untuk copy antar-stage seperti ini, hanya untuk copy dari host ke
image.

**Trade-off yang disadari dan sengaja diambil:** solusi ini membuat source
TypeScript (bukan cuma `dist/` hasil kompilasi) ikut ada di image produksi,
menambah ukuran image sedikit. Alternatif yang lebih "bersih" (mengompilasi
`seed.ts` sendiri lewat `tsc` sebagai bagian dari build, lalu menjalankannya
lewat `node dist/seed.js` langsung di `docker-entrypoint.sh`, tanpa melalui
`npx prisma db seed`/`tsx` sama sekali) dipertimbangkan tapi TIDAK dipilih untuk
versi pertama ini, karena menyimpang dari konvensi resmi Prisma (`migrations.seed`
+ `prisma db seed`) dan menambah kerumitan konfigurasi `tsconfig.build.json` (yang
saat ini sengaja hanya meng-include `"src"`, tidak termasuk `prisma/`). Kalau
pendekatan `COPY --from=builder /app/src` ternyata bermasalah saat dicoba nyata,
alternatif ini jadi rencana cadangan yang didiskusikan ulang.

**`backend/Dockerfile` (stage runtime), versi lengkap setelah perubahan:**

```dockerfile
# ---- Stage 2: runtime ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
# Disalin dari stage BUILDER (bukan dari host) supaya
# src/generated/prisma (client hasil `prisma generate` di dalam
# container) ikut terbawa -- .dockerignore mengecualikan
# src/generated dari context build host, tapi itu tidak berlaku untuk
# copy antar-stage seperti ini. Dibutuhkan karena prisma/seed.ts
# (dijalankan lewat tsx di bawah, bukan dari dist/ hasil kompilasi)
# meng-import "../src/lib/prisma". Lihat Bagian 5.3 di
# docs/tutorial/09-fitur-tambah-ruang-dan-seed.md untuk penjelasan
# lengkap trade-off-nya. BELUM diverifikasi lewat docker compose build
# sungguhan.
COPY --from=builder /app/src ./src
COPY prisma ./prisma
COPY prisma.config.ts ./
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
```

(Stage 1 "builder" tidak berubah sama sekali.)

### 5.4 `backend/docker-entrypoint.sh` -- Tambah Langkah Seed

```sh
#!/bin/sh
set -e

echo "Menjalankan migrasi Prisma (migrate deploy)..."
npx prisma migrate deploy

echo "Menjalankan seed data awal (idempoten, aman diulang setiap start)..."
npx prisma db seed

echo "Menjalankan server..."
exec node dist/server.js
```

(Cuma menambah dua baris `echo` + `npx prisma db seed` di antara migrate deploy
dan start server.)

### 5.5 `backend/package.json` -- Pindahkan `tsx`

Dari:
```json
  "devDependencies": {
    ...
    "tsx": "^4.23.15",
    ...
  }
```

Menjadi -- `tsx` pindah ke `dependencies`:
```json
  "dependencies": {
    ...
    "tsx": "^4.23.15"
  },
  "devDependencies": {
    ...
    (tanpa tsx)
  }
```

## Bagian 6: Langkah Verifikasi Manual (untuk Pak Farrikh)

Sesuai alur kerja proyek ini, Claude menulis/menerapkan kode, Pak Farrikh yang
menjalankan semua perintah. Setelah kode di atas diterapkan ke proyek nyata:

1. **Unit test**: `npm test` di `backend/` -- prediksi **50/50** lulus (48 lama +
   2 baru dari Bagian 3.2). Kalau tidak 50/50, kemungkinan ada detail mock atau
   tipe TypeScript yang meleset (pola yang sudah beberapa kali terjadi di proyek
   ini), tempel error-nya ke chat.

2. **Rebuild dan restart native (non-Docker)**, kalau sedang pakai `npm run dev`:
   restart manual untuk memuat `package.json`/kode baru.

3. **Manual browser, sebagai admin**:
   - Login sebagai admin, buka `/ruang`, klik link "Kelola Ruang" (baru).
   - Pastikan ruang yang sudah ada (termasuk yang mungkin dibuat manual lewat SQL
     sebelumnya) tampil di sini.
   - Klik "Nonaktifkan" pada satu ruang -- badge harus berubah jadi "Nonaktif",
     DAN ruang itu harus HILANG dari `/ruang` (halaman mahasiswa, yang tetap
     memfilter aktif saja). Klik "Aktifkan" lagi untuk mengembalikan.
   - Klik "+ Tambah Ruang", isi form, submit -- pastikan muncul pesan sukses, lalu
     cek ruang baru tampil di `/ruang` maupun `/admin/ruang`.

4. **Manual browser, sebagai mahasiswa**: coba akses langsung URL `/admin/ruang`
   dan `/admin/ruang/baru` lewat address bar -- harus otomatis diarahkan balik ke
   `/ruang` (guard frontend Bagian 2.3 bekerja). Coba juga panggil
   `POST /api/ruang` langsung lewat fetch di console browser dengan token
   mahasiswa -- harus tetap 403 (proteksi backend, tidak pernah berubah).

5. **Seed manual (native, database yang sudah ada isinya)**: jalankan
   `npx prisma db seed` di `backend/` -- harus print "Seed dilewati: sudah ada N
   ruang..." (TIDAK menambah data baru).

6. **Seed otomatis lewat Docker (database benar-benar kosong)**: ini langkah
   paling berisiko gagal pertama kali (lihat Bagian 5.3 dan 7). Jalankan
   `docker compose down -v` (menghapus volume, HATI-HATI ini permanen untuk data
   dev saat ini) lalu `docker compose up -d --build`. Cek log container backend
   (`docker compose logs backend`) menunjukkan pesan "Seed selesai: 3 ruang contoh
   ditambahkan." Buka `http://localhost:5173`, pastikan 3 ruang contoh (Ruang
   Diskusi A/B/C) otomatis tampil tanpa perlu mengisi form manual.

## Bagian 7: Risiko Teknis yang Belum Terverifikasi

Konsisten dengan prinsip "jangan menutup-nutupi status" yang sudah dipegang
proyek ini sejak awal, berikut bagian yang PALING mungkin perlu perbaikan
tambahan setelah dicoba nyata (pola yang sudah berulang kali terjadi di proyek
ini untuk perubahan terkait Docker/Prisma):

1. **`COPY --from=builder /app/src ./src` di stage runtime** (Bagian 5.3) --
   belum pernah dicoba di proyek ini. Kemungkinan gagal: path relatif di dalam
   `src/generated/prisma/*.ts` yang dihasilkan `prisma generate` mengasumsikan
   struktur direktori tertentu yang mungkin berbeda asumsi antara "dijalankan
   lewat `tsx` langsung dari source" (kasus seed) vs "dikompilasi `tsc` lalu
   dijalankan lewat `node`" (kasus `dist/server.js` yang sudah terbukti jalan).
2. **Memindahkan `tsx` ke `dependencies`** (Bagian 5.5) -- secara prinsip aman
   (pola yang sama persis sudah terbukti untuk `prisma`), tapi belum dicoba untuk
   `tsx` secara spesifik.
3. **`npx prisma db seed` di dalam `docker-entrypoint.sh`** bergantung pada
   `prisma.config.ts` bisa dibaca dengan benar di dalam container runtime (file
   ini sudah di-`COPY` sejak sebelumnya untuk `migrate deploy`, jadi kemungkinan
   besar aman, tapi kombinasi dengan `seed:` yang baru belum pernah dicoba).
4. **Jika Bagian 5.3 gagal**, rencana cadangan yang sudah dipikirkan (bukan
   dikerjakan dulu): kompilasi `seed.ts` lewat `tsc` sebagai bagian dari build
   (perlu `tsconfig.build.json` meng-include `"prisma"` juga), lalu
   `docker-entrypoint.sh` menjalankan `node dist/seed.js` langsung, tanpa lewat
   `npx prisma db seed`/`tsx` sama sekali. Ini didiskusikan ulang kalau memang
   diperlukan, bukan diterapkan sekarang.

Bagian backend (3.1, 3.2) dan frontend (4.1-4.5) risikonya jauh lebih rendah --
polanya murni mengikuti struktur yang sudah berkali-kali terbukti jalan di
proyek ini (controller Express sederhana, halaman React dengan pola fetch/state
yang identik dengan halaman lain yang sudah ada).
