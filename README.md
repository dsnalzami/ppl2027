# Sistem Reservasi dan Check-in Ruang Diskusi Kampus

Project eksplorasi AI-assisted development (vibe coding) untuk mata kuliah
Proyek Perangkat Lunak. Lihat tutorial markdown terpisah untuk penjelasan
lengkap PRD, backlog, dan rasionalisasi tiap keputusan teknis.

## Menjalankan Sprint 1

1. Nyalakan MySQL lewat Docker:
   ```
   docker compose up -d
   ```
   Tunggu beberapa detik sampai `docker compose ps` menunjukkan status
   `healthy` pada service mysql.

2. Setup backend:
   ```
   cd backend
   npm install
   npx prisma generate
   npx prisma migrate dev --name init
   npm test
   ```
   Hasil yang diharapkan: 15 test lulus.

3. Jalankan backend (biarkan terminal ini terbuka):
   ```
   npm run dev
   ```

4. Di terminal baru, setup dan jalankan frontend:
   ```
   cd frontend
   npm install
   npm run dev
   ```

5. Buka browser ke alamat yang ditampilkan Vite (biasanya http://localhost:5173).

## Menjalankan Seluruh Stack Lewat Docker (Backend + Frontend + MySQL)

1. Salin `.env.example` jadi `.env`, isi nilai sungguhan (lihat komentar
   di dalam filenya untuk cara generate `JWT_SECRET`).
2. `docker compose up -d --build`
3. Tunggu sampai `docker compose ps` menunjukkan backend dan mysql
   berstatus `healthy`.
4. Buka `http://localhost:5173` di browser.
5. `docker compose down` untuk mematikan (data MySQL tetap ada di
   volume `mysql_data`).

Lihat `docs/tutorial/07-containerization-docker.md` dan
`docs/tutorial/08-deployment.md` untuk penjelasan lengkap desainnya.

## Operasional MySQL (Admin, Data Ruang, Debugging)

Untuk tugas manual lewat MySQL langsung -- membuat/mengangkat akun admin,
menambah data ruang sebagai fallback, melihat isi tabel untuk debugging,
dan sejenisnya -- lihat `docs/operasional-mysql.md`, bukan di sini, supaya
README tetap ringkas.

## Menghentikan MySQL

```
docker compose down
```

Data tetap tersimpan di Docker volume `mysql_data` kecuali dihapus dengan
`docker compose down -v`.
