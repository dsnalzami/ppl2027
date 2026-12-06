// Dijalankan Jest SEBELUM file test integrasi mana pun di-require
// (lewat setupFiles di jest.integration.config.js). Ini satu-satunya
// titik yang mengarahkan backend/src/lib/prisma.ts ke database TEST
// terpisah (reservasi_ruang_test), bukan database development
// (reservasi_ruang) yang datanya dipakai untuk validasi manual lewat
// browser. Lihat Bagian 2.1 dan 2.3 di
// docs/tutorial/06-testing.md untuk alasannya.
process.env.DATABASE_URL =
  "mysql://app_user:app_password_dev@localhost:3306/reservasi_ruang_test?allowPublicKeyRetrieval=true";
process.env.JWT_SECRET = "rahasia-untuk-testing-integrasi";
