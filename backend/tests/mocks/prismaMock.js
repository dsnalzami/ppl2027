// Mock Prisma Client untuk unit test cepat yang tidak memerlukan MySQL
// yang benar-benar menyala. Jest diarahkan memakai modul ini sebagai
// pengganti @prisma/client lewat moduleNameMapper pada jest.config.js,
// HANYA pada saat menjalankan test, bukan saat aplikasi berjalan
// sungguhan lewat `npm run dev` atau `docker compose up`.

let users = [];
let ruang = [];
let reservasi = [];
let userIdSeq = 1;
let ruangIdSeq = 1;
let reservasiIdSeq = 1;

const OPERATOR_RENTANG = new Set(["gte", "lte", "gt", "lt"]);

// Operator bergaya Prisma yang dipakai di dashboard utilisasi ruang
// (Sprint 3, docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md,
// Bagian 7.2) untuk memfilter rentang tanggal. Sengaja HANYA mendukung
// subset ini (bukan seluruh operator Prisma seperti "in", "not",
// "contains"), dan melempar error eksplisit untuk operator lain yang
// belum didukung, supaya kalau kode aplikasi diam-diam mulai memakai
// operator yang belum disimulasikan mock ini, test gagal dengan jelas --
// bukan diam-diam memberi hasil salah. Lihat Bagian 4.3 di tutorial.
function cocokkanNilai(nilaiRecord, nilaiWhere) {
  const isOperatorRentang =
    nilaiWhere !== null && typeof nilaiWhere === "object" && !(nilaiWhere instanceof Date);

  if (isOperatorRentang) {
    return Object.entries(nilaiWhere).every(([operator, batas]) => {
      if (!OPERATOR_RENTANG.has(operator)) {
        throw new Error(`Operator where "${operator}" belum didukung oleh prismaMock.js.`);
      }
      switch (operator) {
        case "gte":
          return nilaiRecord >= batas;
        case "lte":
          return nilaiRecord <= batas;
        case "gt":
          return nilaiRecord > batas;
        case "lt":
          return nilaiRecord < batas;
        default:
          return false;
      }
    });
  }

  if (nilaiWhere instanceof Date) {
    return nilaiRecord instanceof Date && nilaiRecord.getTime() === nilaiWhere.getTime();
  }

  return nilaiRecord === nilaiWhere;
}

function matchWhere(record, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => cocokkanNilai(record[key], value));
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

  // Dipakai untuk GET_LOCK / RELEASE_LOCK di approveReservasi. Mock ini
  // satu proses dan sinkron per panggilan (tidak ada concurrency
  // sungguhan di dalam satu proses Jest yang berjalan --runInBand),
  // jadi cukup kembalikan hasil "berhasil" tanpa logika lock sungguhan.
  // Ini TIDAK menguji perilaku lock yang sesungguhnya -- lihat Bagian
  // 4.2 dan 5.2 di docs/tutorial/04-sprint-2-reservasi-dan-approval.md.
  async $queryRawUnsafe() {
    return [{ locked: 1 }];
  }

  // Mock sederhana: jalankan saja callback-nya dengan instance ini
  // sendiri sebagai "tx". Tidak ada rollback sungguhan di mock ini.
  async $transaction(callback) {
    return callback(this);
  }

  async $disconnect() {
    return undefined;
  }
}

// Controller mengimpor { StatusReservasi, Prisma } dari
// "../generated/prisma/client" -- lewat moduleNameMapper, path itu
// diarahkan ke mock ini untuk unit test. StatusReservasi aman tanpa
// nilai nyata di sini karena hanya dipakai sebagai TIPE TypeScript
// (dihapus compiler saat kompilasi, tidak pernah dirujuk sebagai nilai
// saat runtime). Prisma.TransactionIsolationLevel.ReadCommitted
// BERBEDA -- itu dipakai sebagai NILAI sungguhan di approveReservasi
// (lihat reservasi.controller.ts), jadi tanpa export ini, Prisma akan
// undefined di bawah mock dan controller crash (500) saat approve
// dipanggil. Nilai string di bawah tidak penting secara fungsional --
// $transaction mock di atas mengabaikan argumen kedua (options) sama
// sekali, tidak ada isolasi transaksi sungguhan di mock ini -- yang
// penting cuma supaya akses properti ini tidak melempar error.
const Prisma = {
  TransactionIsolationLevel: {
    ReadUncommitted: "ReadUncommitted",
    ReadCommitted: "ReadCommitted",
    RepeatableRead: "RepeatableRead",
    Serializable: "Serializable",
  },
};

module.exports = { PrismaClient, resetMockDatabase, Prisma };
