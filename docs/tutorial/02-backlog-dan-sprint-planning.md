# Tutorial Pengembangan Sistem Berbasis AI-Assisted Development (Vibe Coding)
## Bagian 2: Product Backlog dan Sprint Planning

> Dokumen ini melanjutkan `tutorial-vibe-coding-01-pengantar-dan-prd.md`. Pastikan Anda sudah membaca PRD lengkap pada dokumen tersebut sebelum lanjut ke bagian ini.

---

## 1. Dari PRD ke Product Backlog

Setiap kebutuhan fungsional (FR) pada PRD diterjemahkan menjadi satu Product Backlog Item (PBI) dalam format user story, mengikuti pola yang sudah diajarkan di Modul 10: "Sebagai [peran], saya ingin [aksi], supaya [manfaat]". Selain PBI yang berasal langsung dari FR, ditambahkan satu PBI teknis (PBI-00) yang tidak muncul di PRD karena sifatnya fondasi, bukan fitur yang dialami pengguna akhir. PBI ini tetap harus direncanakan secara eksplisit, karena tanpanya tidak ada satu pun FR yang bisa mulai dikerjakan.

### 1.1 Product Backlog

| ID | User Story | FR Terkait | Estimasi (Story Point) |
|---|---|---|---|
| PBI-00 | Sebagai developer, saya perlu kerangka proyek backend dan frontend yang terhubung ke database, supaya setiap fitur berikutnya punya fondasi yang sama dan konsisten. | - | 3 |
| PBI-01 | Sebagai pengguna, saya ingin mendaftar dan login menggunakan email institusi, supaya saya dapat mengakses sistem secara personal dan aman. | FR-01 | 5 |
| PBI-02 | Sebagai admin, saya ingin mengelola data ruang diskusi, supaya informasi ruang yang tersedia selalu akurat. | FR-02 | 3 |
| PBI-03 | Sebagai mahasiswa, saya ingin melihat jadwal ketersediaan ruang dalam tampilan kalender, supaya saya bisa memilih waktu yang kosong. | FR-03 | 5 |
| PBI-04 | Sebagai mahasiswa, saya ingin mengajukan reservasi ruang, supaya saya bisa memastikan ruang tersedia untuk kegiatan saya. | FR-04 | 5 |
| PBI-05 | Sebagai sistem, validasi otomatis harus menolak reservasi yang bentrok jadwal, supaya tidak terjadi reservasi ganda. | FR-05 | 5 |
| PBI-06 | Sebagai admin, saya ingin menyetujui atau menolak pengajuan reservasi, supaya saya bisa mengendalikan penggunaan ruang. | FR-06 | 3 |
| PBI-07 | Sebagai mahasiswa, saya ingin melakukan check-in dengan kode unik, supaya kehadiran saya tercatat secara nyata, bukan hanya berdasarkan data reservasi. | FR-07 | 5 |
| PBI-08 | Sebagai mahasiswa, saya ingin membatalkan reservasi saya sendiri, supaya ruang bisa dipakai pihak lain jika rencana saya berubah. | FR-08 | 2 |
| PBI-09 | Sebagai admin, saya ingin melihat dashboard ringkas utilisasi ruang, supaya saya bisa mengambil keputusan berbasis data nyata. | FR-09 | 3 |

Total estimasi: 39 story point.

### 1.2 Mengapa PBI-05 Diberi Estimasi Setinggi Pekerjaan Fitur Utama

PBI-05 (validasi bentrok jadwal) terlihat sederhana secara tampilan, tidak ada satu layar UI baru pun yang lahir darinya. Tapi estimasinya disamakan dengan PBI-01 dan PBI-07 karena kompleksitas sebenarnya ada di penanganan race condition pada NFR-04, bukan di tampilan. Ini contoh konkret kenapa estimasi tidak boleh hanya menilai dari seberapa banyak layar yang terlihat, melainkan dari kompleksitas logika dan risiko kegagalannya.

---

## 2. Sprint Planning

Sembilan PBI ditambah satu PBI teknis dibagi ke tiga sprint, mengikuti kelompok FR yang sudah direncanakan sejak PRD.

### Sprint 1

**Sprint Goal:** Pengguna dapat login, admin dapat mengelola data ruang, dan mahasiswa dapat melihat jadwal ketersediaan ruang.

| PBI | Estimasi |
|---|---|
| PBI-00 | 3 |
| PBI-01 | 5 |
| PBI-02 | 3 |
| PBI-03 | 5 |

Total Sprint 1: 16 story point.

### Sprint 2

**Sprint Goal:** Mahasiswa dapat mengajukan reservasi yang tervalidasi otomatis terhadap bentrok jadwal, dan admin dapat menyetujui atau menolaknya.

| PBI | Estimasi |
|---|---|
| PBI-04 | 5 |
| PBI-05 | 5 |
| PBI-06 | 3 |

Total Sprint 2: 13 story point.

### Sprint 3

**Sprint Goal:** Mahasiswa dapat check-in dan membatalkan reservasi, admin memiliki visibilitas utilisasi ruang.

| PBI | Estimasi |
|---|---|
| PBI-07 | 5 |
| PBI-08 | 2 |
| PBI-09 | 3 |

Total Sprint 3: 10 story point.

Sprint 1 sengaja diberi beban terberat karena memuat seluruh fondasi teknis (PBI-00, autentikasi, struktur dasar data) yang dipakai sprint-sprint berikutnya. Pola ini wajar dalam proyek nyata dan sebaiknya diterangkan ke mahasiswa sebagai hal yang diharapkan, bukan tanda perencanaan yang buruk.

### Definition of Done Setiap Sprint

Sebuah PBI dianggap selesai dalam satu sprint hanya jika seluruh syarat berikut terpenuhi:

1. Kode sudah dibaca dan dipahami penuh oleh pengembang, bukan sekadar disalin dari saran AI.
2. Minimal satu skenario uji (unit atau integration test) untuk PBI tersebut ditulis dan lulus.
3. Fitur dapat dijalankan dan didemonstrasikan secara manual lewat `docker compose up`.
4. Tidak ada credential atau secret yang ter-hardcode di kode sumber.

---

## 3. Dari Backlog Item ke Task Teknis: Contoh Pemecahan PBI-01

Satu PBI biasanya masih terlalu besar untuk menjadi satu prompt tunggal ke AI coding agent. PBI perlu dipecah lagi menjadi task teknis yang masing-masing berukuran satu prompt. Berikut contoh pemecahan untuk PBI-01 (autentikasi), yang akan dipraktikkan langsung di `tutorial-vibe-coding-03-sprint-1-setup-auth-manajemen-ruang.md`:

| Task | Deskripsi | Menjadi Prompt Terpisah? |
|---|---|---|
| T1 | Inisialisasi project backend Express dengan TypeScript, hubungkan Prisma ke MySQL | Ya, bagian dari PBI-00 |
| T2 | Definisikan model User pada schema.prisma, jalankan migrasi | Ya |
| T3 | Implementasi endpoint POST /api/auth/register, password di-hash dengan bcrypt | Ya |
| T4 | Implementasi endpoint POST /api/auth/login, mengembalikan JWT jika kredensial valid | Ya |
| T5 | Implementasi middleware autentikasi JWT untuk melindungi endpoint lain | Ya |
| T6 | Tulis unit test untuk register dan login, mencakup kasus sukses dan kasus gagal | Ya |

Enam task di atas semuanya berasal dari satu PBI, dan masing-masing akan menjadi satu prompt terpisah dengan satu diff yang ditinjau terpisah pula. Pola pemecahan yang sama berlaku untuk seluruh PBI lain di sprint berikutnya, dan tidak akan dirinci satu per satu lagi di dokumen ini supaya tidak berulang, akan langsung dipraktikkan di file sprint masing-masing.

---

## 4. Papan Kanban Awal Sprint 1

Potret papan Kanban pada hari pertama Sprint 1, sebelum satu task pun dikerjakan, mengikuti format tiga kolom dari Modul 10:

| To Do | In Progress | Done |
|---|---|---|
| T1 (setup project) | | |
| T2 (model User + migrasi) | | |
| T3 (endpoint register) | | |
| T4 (endpoint login) | | |
| T5 (middleware JWT) | | |
| T6 (unit test auth) | | |
| PBI-02 (CRUD ruang, belum dipecah) | | |
| PBI-03 (kalender ketersediaan, belum dipecah) | | |

PBI-02 dan PBI-03 sengaja belum dipecah menjadi task di papan ini. Pemecahannya akan dilakukan tepat sebelum task itu mulai dikerjakan, bukan sekaligus di awal sprint, supaya pemecahan task mencerminkan pemahaman yang paling baru, bukan rencana yang sudah usang begitu Sprint 1 berjalan setengah jalan.

---

## Checklist Sebelum Lanjut ke Sprint 1

- [ ] Seluruh Product Backlog di atas sudah dibaca dan dipahami urutannya
- [ ] Repository Git sudah siap dengan branch utama kosong
- [ ] Koneksi ke MySQL lokal atau lewat Docker sudah bisa diuji
- [ ] Akses AI coding agent (Copilot atau Gemini) sudah aktif dan siap dipakai
