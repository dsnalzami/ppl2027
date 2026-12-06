# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 1: Pengantar, Prinsip Kerja, dan PRD

> **CATATAN STATUS DOKUMEN**
> Dokumen ini adalah materi pengayaan di luar RPS resmi mata kuliah Proyek Perangkat Lunak (A12.76706). Dokumen ini tidak menggantikan Template RTM 1-3 maupun bobot penilaian resmi yang sudah berlaku. Tujuannya melengkapi pemahaman mahasiswa tentang praktik pengembangan perangkat lunak berbantuan AI coding agent, yang semakin umum dipakai di industri, dengan tetap menjaga disiplin rekayasa perangkat lunak yang sudah dipelajari sepanjang perkuliahan.

---

## 0. Prasyarat

Sebelum mengikuti tutorial ini, pastikan Anda sudah memahami materi berikut:

- Modul 1-2: dasar rekayasa perangkat lunak dan manajemen tim
- Modul 3: requirement engineering (penulisan FR/NFR, use case)
- Modul 8: version control dengan Git
- Modul 9: clean code
- Modul 10: Scrum dan Kanban
- Modul 11: pengujian perangkat lunak

Tutorial ini tidak mengulang dasar-dasar tersebut. Fokusnya adalah bagaimana praktik-praktik yang sudah Anda pelajari itu dijalankan ketika sebagian besar penulisan kode dibantu oleh AI coding agent.

---

## 1. Mengapa Istilah "Vibe Coding" Perlu Diperjelas Dulu

Istilah "vibe coding" pertama kali dipopulerkan oleh Andrej Karpathy pada Februari 2025, untuk menggambarkan gaya menulis kode dengan menyerahkan diri sepenuhnya pada AI, nyaris tanpa membaca kode yang dihasilkan. Beberapa penelitian pendidikan rekayasa perangkat lunak yang terbit sepanjang 2025-2026 mencatat risiko nyata dari praktik tersebut bila dijalankan secara harfiah: penurunan kemampuan pemrograman mandiri (deskilling), kualitas kode yang tidak merata dan membutuhkan banyak perbaikan ulang, serta rendahnya keterlibatan dengan praktik inti rekayasa perangkat lunak seperti code review dan pengujian yang disiplin.

Tutorial ini **tidak mengajarkan vibe coding dalam makna aslinya tersebut**. Praktik yang diajarkan adalah pengembangan berbantuan AI dengan alur kerja yang disiplin dan berbasis spesifikasi (spec-driven). AI coding agent menulis sebagian besar kode, tetapi setiap perubahan tetap wajib dibaca dan dipahami oleh manusia sebelum di-commit. Istilah "vibe coding" tetap dipakai sebagai nama populer karena memang sedang menjadi perhatian industri saat ini, namun substansi praktiknya tetap disiplin.

### Prinsip Kerja yang Berlaku di Seluruh Tutorial Ini

1. AI boleh menulis kode. Manusia tetap bertanggung jawab penuh atas setiap baris yang di-commit.
2. Tidak ada commit tanpa dibaca. Kalau Anda tidak bisa menjelaskan apa yang dilakukan sebuah fungsi, jangan commit dulu.
3. PRD dan backlog ditulis lebih dulu, sebelum prompt pertama dikirim ke AI, bukan sesudahnya.
4. Pengujian tetap wajib. AI tidak menggantikan kebutuhan untuk menguji hasil kerjanya sendiri.
5. Kalau Anda ditanya saat presentasi, "kenapa kode ini ditulis seperti ini", Anda harus bisa menjawab. Kalau tidak bisa, berarti Anda belum selesai meninjau kode tersebut.

Prinsip kelima di atas penting karena sesi tanya jawab pada presentasi akhir menilai kemampuan mahasiswa mempertahankan hasil kerjanya. Mahasiswa yang menyerahkan sepenuhnya ke AI tanpa meninjau kode akan kesulitan di sesi tersebut, terlepas dari bagus tidaknya tampilan aplikasi yang didemokan.

---

## 2. Tool yang Dipakai

| Tool | Fungsi | Opsi gratis |
|---|---|---|
| Visual Studio Code | Editor kode utama | Gratis untuk semua pengguna |
| GitHub Copilot | AI coding agent, terintegrasi native di VSCode | Gratis untuk mahasiswa terverifikasi lewat GitHub Education (Copilot Student plan). Dosen terverifikasi mendapat Copilot Pro gratis. |
| Google Gemini (AI Studio) | AI coding agent alternatif, tanpa perlu verifikasi status akademik | Gratis dengan kuota harian terbatas |
| Docker Desktop | Containerization aplikasi | Gratis untuk penggunaan personal dan edukasi |
| Git dan GitHub | Version control dan penyimpanan kode | Gratis |

Kebijakan tingkat gratis di atas berubah cukup sering. Verifikasi status terkini langsung di github.com/education dan ai.google.dev sebelum memulai, jangan diasumsikan tetap sama seperti saat dokumen ini ditulis.

---

## 3. Studi Kasus: Sistem Reservasi dan Check-in Ruang Diskusi Kampus

### 3.1 Latar Belakang

Mahasiswa dan dosen kerap kesulitan mendapatkan ruang diskusi karena proses reservasi masih dilakukan secara manual, biasanya lewat pesan langsung ke staf pengelola gedung. Akibatnya sering terjadi reservasi ganda pada ruang dan waktu yang sama, tidak ada catatan riwayat penggunaan ruang yang bisa ditelusuri, dan kehadiran riil pengguna tidak tercatat karena check-in hanya dilakukan lewat buku tamu manual.

### 3.2 Tujuan

**Tujuan Umum:**
Membangun sistem reservasi ruang diskusi berbasis web yang mencegah bentrok jadwal secara otomatis, mempercepat proses persetujuan, dan mencatat kehadiran riil pengguna lewat mekanisme check-in.

**Tujuan Khusus:**
1. Mengotomatiskan proses pengajuan dan persetujuan reservasi sehingga mencegah reservasi ganda.
2. Memberikan visibilitas jadwal ruang secara real-time kepada seluruh pengguna.
3. Mencatat tingkat utilisasi ruang berdasarkan data check-in aktual, bukan hanya berdasarkan data reservasi yang diajukan.

### 3.3 Ruang Lingkup

**In Scope:**
- Autentikasi pengguna dengan dua peran, mahasiswa dan admin pengelola ruang
- Manajemen data ruang diskusi oleh admin (tambah, ubah, nonaktifkan)
- Pengajuan reservasi oleh mahasiswa, mencakup pemilihan ruang, tanggal, rentang jam, dan tujuan penggunaan
- Validasi otomatis untuk menolak pengajuan yang bentrok dengan reservasi lain yang sudah disetujui
- Persetujuan atau penolakan reservasi oleh admin, disertai catatan opsional
- Check-in oleh mahasiswa saat tiba di ruang menggunakan kode unik per reservasi
- Pembatalan reservasi oleh mahasiswa sebelum waktu mulai
- Dashboard ringkas bagi admin berisi tingkat utilisasi ruang per periode

**Out of Scope:**
- Pembayaran atau tarif penggunaan ruang
- Integrasi dengan sistem akademik kampus (SSO, sistem informasi akademik)
- Notifikasi lewat SMS atau push notification, cukup ditampilkan di dashboard web
- Aplikasi mobile native

Batasan ruang lingkup ini disengaja dibuat sempit. Tujuannya menjaga agar siklus Scrum sampai deployment bisa tuntas dalam waktu eksplorasi yang realistis, bukan mensimulasikan proyek berskala tim penuh.

### 3.4 Kebutuhan Fungsional

- FR-01: Pengguna dapat mendaftar dan login menggunakan email institusi dan kata sandi.
- FR-02: Admin dapat menambah, mengubah, dan menonaktifkan data ruang diskusi (nama, kapasitas, lokasi).
- FR-03: Mahasiswa dapat melihat daftar ruang beserta jadwal ketersediaannya dalam tampilan kalender.
- FR-04: Mahasiswa dapat mengajukan reservasi ruang untuk rentang waktu tertentu dengan mengisi tujuan penggunaan.
- FR-05: Sistem menolak otomatis pengajuan reservasi yang bentrok dengan reservasi lain yang sudah berstatus disetujui, pada ruang dan rentang waktu yang sama.
- FR-06: Admin dapat menyetujui atau menolak pengajuan reservasi, disertai catatan opsional.
- FR-07: Mahasiswa menerima kode check-in unik untuk setiap reservasi yang disetujui, dan dapat melakukan check-in melalui kode tersebut dalam rentang waktu yang ditentukan.
- FR-08: Mahasiswa dapat membatalkan reservasi miliknya sendiri selama belum melewati jam mulai.
- FR-09: Admin dapat melihat dashboard ringkas berisi jumlah reservasi, tingkat check-in aktual terhadap reservasi, dan ruang dengan utilisasi tertinggi pada periode tertentu.

### 3.5 Kebutuhan Non-Fungsional

- NFR-01 (Performance): Daftar ketersediaan ruang untuk satu minggu harus termuat dalam waktu kurang dari dua detik pada koneksi standar kampus.
- NFR-02 (Security): Kata sandi disimpan dalam bentuk hash menggunakan bcrypt. Seluruh endpoint API memerlukan autentikasi token (JWT), kecuali endpoint login dan registrasi.
- NFR-03 (Usability): Proses pengajuan reservasi dari pemilihan ruang hingga submit tidak boleh melebihi empat langkah.
- NFR-04 (Reliability): Validasi bentrok jadwal harus tetap konsisten walaupun dua pengajuan reservasi dikirim hampir bersamaan. Penanganan race condition dilakukan di level database melalui constraint, bukan hanya divalidasi di sisi frontend.

### 3.6 Entitas Data Utama

Garis besar entitas sebelum dirinci menjadi skema Prisma penuh:

- **User**: id, nama, email, password_hash, role (mahasiswa atau admin)
- **Ruang**: id, nama, lokasi, kapasitas, status_aktif
- **Reservasi**: id, user_id, ruang_id, tanggal, jam_mulai, jam_selesai, tujuan, status (pending, approved, rejected, cancelled), kode_checkin, waktu_checkin, catatan_admin

### 3.7 Definition of Done untuk MVP

- Seluruh FR-01 sampai FR-09 berfungsi dan sudah diuji minimal satu skenario uji per FR.
- Seluruh aplikasi dapat berjalan penuh lewat satu perintah `docker compose up`.
- Tidak ada kata sandi atau secret tersimpan langsung dalam kode sumber, seluruhnya lewat environment variable.

---

## 4. Catatan untuk Tahap Berikutnya: Mengapa Granularitas PRD Ini Penting

Perhatikan bahwa kebutuhan fungsional di atas (FR-01 sampai FR-09) ditulis dalam granularitas yang cukup kecil dan dapat diuji satu per satu. Ini bukan kebetulan. PRD yang ditulis untuk konsumsi AI coding agent sebaiknya memang dipecah sekecil ini sejak awal, karena di tahap berikutnya setiap FR akan dipetakan hampir satu banding satu menjadi satu item Product Backlog, dan setiap item backlog pada gilirannya akan menjadi satu prompt yang relatif sempit cakupannya ke AI coding agent.

Prompt yang terlalu luas cakupannya (misalnya "buatkan seluruh sistem reservasi") cenderung menghasilkan kode yang sulit ditinjau secara menyeluruh oleh manusia, yang langsung bertentangan dengan prinsip kedua di Bagian 1. Prompt yang sempit dan merujuk ke satu FR spesifik jauh lebih mudah ditinjau, diuji, dan di-commit dengan tanggung jawab penuh.

Bagian 2 dari tutorial ini akan membahas pemecahan PRD di atas menjadi Product Backlog dan rencana sprint.

---

## Checklist Sebelum Lanjut ke Bagian Berikutnya

- [ ] Tool sudah terpasang: VSCode, Docker Desktop, Git
- [ ] Akses AI coding agent sudah aktif (Copilot atau Gemini)
- [ ] Repository Git kosong sudah dibuat untuk proyek ini
- [ ] PRD di atas sudah dibaca penuh dan dipahami, bukan sekadar dilewati
