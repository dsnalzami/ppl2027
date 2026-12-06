# Panduan Operasional MySQL

Dokumen referensi untuk tugas-tugas manual lewat MySQL langsung -- bukan
tutorial berurutan seperti `docs/tutorial/`, tapi kumpulan "cara melakukan X"
yang dipakai berulang selama pengembangan proyek ini. Isinya dipisah dari
README.md supaya README tetap ringkas untuk langkah menjalankan proyek,
sementara detail operasional database ada di satu tempat tersendiri.

## Akses ke MySQL

Sebagai `app_user` (hak akses aplikasi, cukup untuk hampir semua kebutuhan di
bawah):
```
docker compose exec mysql mysql -u app_user -p reservasi_ruang
```
Masukkan password sesuai `MYSQL_PASSWORD` di file `.env` Anda saat diminta.

Sebagai `root` (kalau butuh hak akses penuh, jarang diperlukan untuk
kebutuhan sehari-hari):
```
docker compose exec mysql mysql -u root -p
```
Password sesuai `MYSQL_ROOT_PASSWORD` di `.env`.

Ini berlaku sama baik MySQL dijalankan sendirian (`docker compose up -d`,
untuk dev native lewat `npm run dev`) maupun sebagai bagian seluruh stack
(`docker compose up -d --build`) -- container `mysql` yang sama dipakai di
kedua mode.

## Membuat / Mengangkat Akun Admin (Role ADMIN)

Registrasi publik (`POST /api/auth/register`) SELALU membuat akun dengan role
`MAHASISWA` -- ini sengaja (lihat komentar di
`backend/src/controllers/auth.controller.ts`), supaya role tidak bisa
diangkat sendiri lewat body request (mencegah privilege escalation). Tidak
ada endpoint publik untuk membuat atau mengangkat akun ADMIN.

Satu-satunya cara: register dulu lewat form biasa (otomatis jadi
MAHASISWA), lalu ubah role-nya langsung di database:

```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'email-anda@contoh.com';
```

Setelah itu, **logout dan login ulang** di aplikasi supaya token JWT baru
terbit dengan role yang sudah diperbarui -- token lama yang sedang dipakai
di browser tidak otomatis ikut berubah, karena role sudah tertanam di dalam
token saat login, bukan dibaca ulang dari database di setiap request.

(Konteks kapan dan kenapa ini pertama kali ditemukan sebagai kebutuhan
nyata: Bagian 3.1 di `docs/tutorial/08-deployment.md`.)

## Menambah Data Ruang Secara Manual (Fallback)

Sejak `docs/tutorial/09-fitur-tambah-ruang-dan-seed.md`, cara yang
disarankan untuk menambah ruang adalah lewat UI (halaman "Kelola Ruang",
admin-only, tombol "+ Tambah Ruang") atau otomatis lewat `prisma/seed.ts`
(jalan sendiri setiap container start, idempoten -- lihat
`backend/docker-entrypoint.sh`). Bagian ini didokumentasikan sebagai
fallback kalau kedua cara itu tidak bisa dipakai (misalnya backend sedang
down tapi MySQL hidup, atau butuh data dengan cepat tanpa lewat browser):

```sql
INSERT INTO ruang (nama, lokasi, kapasitas) VALUES ('Ruang Diskusi D', 'Gedung B Lantai 2', 10);
```

Kolom `status_aktif` (default `true`) dan `created_at` (default waktu saat
ini) tidak perlu diisi manual kecuali memang ingin nilai lain.

## Melihat Isi Tabel (Debugging)

```sql
SHOW TABLES;

SELECT id, nama, email, role FROM users;

SELECT id, nama, lokasi, kapasitas, status_aktif FROM ruang;

SELECT id, user_id, ruang_id, tanggal, jam_mulai, jam_selesai, status, kode_checkin
FROM reservasi
ORDER BY id DESC
LIMIT 10;
```

## Mengosongkan Data Tanpa Menghapus Volume

`docker compose down -v` menghapus SEMUA (termasuk histori migrasi Prisma,
harus `migrate deploy` ulang dari nol). Kalau cuma ingin mengosongkan data
tanpa itu, urutan di bawah PENTING karena foreign key (`reservasi`
mereferensi `users` dan `ruang`, jadi harus dikosongkan lebih dulu):

```sql
DELETE FROM reservasi;
DELETE FROM ruang;
DELETE FROM users;
```

Setelah ini, restart container backend (atau tunggu sampai ada yang
mengakses API lagi) supaya `prisma/seed.ts` di `docker-entrypoint.sh`
otomatis mengisi ulang 3 ruang contoh pada start berikutnya -- tapi
`restart: unless-stopped` di `docker-compose.yml` tidak otomatis
menjalankan ulang entrypoint kecuali container benar-benar di-restart
(`docker compose restart backend`), jadi perlu dipicu manual kalau mau
seed berjalan lagi tanpa `down -v` penuh.
