import prisma from "../../src/lib/prisma";

// Urutan penghapusan PENTING: reservasi punya foreign key ke user dan
// ruang (lihat schema.prisma), jadi harus dihapus lebih dulu sebelum
// user/ruang induknya, atau MySQL akan menolak dengan error foreign
// key constraint violation.
export async function bersihkanDatabase(): Promise<void> {
  await prisma.reservasi.deleteMany();
  await prisma.ruang.deleteMany();
  await prisma.user.deleteMany();
}
