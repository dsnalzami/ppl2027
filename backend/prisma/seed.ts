// Seed data awal, idempoten: aman dijalankan berulang (termasuk setiap
// kali container start lewat docker-entrypoint.sh, lihat
// docs/tutorial/09-fitur-tambah-ruang-dan-seed.md Bagian 5.3) -- kalau
// tabel ruang sudah berisi data apa pun, seed dilewati sama sekali,
// tidak pernah menambah duplikat.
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
