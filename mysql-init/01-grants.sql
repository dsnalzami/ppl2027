-- Script ini hanya berjalan otomatis sekali, saat volume data MySQL
-- masih kosong (pertama kali container dibuat). Untuk pengembangan lokal,
-- app_user diberi hak penuh supaya Prisma Migrate bisa membuat dan
-- menghapus shadow database saat mendeteksi perubahan skema.
--
-- Catatan keamanan: pola GRANT ALL PRIVILEGES seperti ini HANYA untuk
-- lingkungan pengembangan lokal yang tidak terekspos ke jaringan luar.
-- Di lingkungan produksi, user aplikasi harus diberi hak seminimal
-- mungkin (hanya pada database aplikasinya), dan migrasi skema dijalankan
-- lewat proses terpisah dengan kredensial yang lebih tinggi hak aksesnya.
GRANT ALL PRIVILEGES ON *.* TO 'app_user'@'%';
FLUSH PRIVILEGES;
