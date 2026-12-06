import { randomInt } from "crypto";

// Tanpa 0, O, 1, I: keempat karakter ini sering tertukar saat dibaca dari
// layar kecil lalu diketik ulang manusia. Ini keputusan keterbacaan, bukan
// keamanan -- lihat Bagian 2.2 di tutorial untuk perhitungan ruang kodenya.
const ALFABET_KODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PANJANG_KODE = 6;

// randomInt (bukan Math.random) dipakai karena ini cryptographically
// secure pseudo-random number generator bawaan Node, menghindari kode
// check-in yang bisa ditebak polanya.
export function buatKodeCheckin(): string {
  let kode = "";
  for (let i = 0; i < PANJANG_KODE; i++) {
    kode += ALFABET_KODE[randomInt(ALFABET_KODE.length)];
  }
  return kode;
}
