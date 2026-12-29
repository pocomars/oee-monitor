# OEE Monitor

![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)

Dashboard produksi dan pencatatan OEE berbasis web untuk memantau OK/NG, status mesin, downtime, target shift, dan riwayat laporan.

## Fitur utama

- Sesi operator dengan hitungan OK dan kategori NG per mesin, line, part, dan shift.
- Pemantauan Live yang diperbarui otomatis beserta status mesin dan capaian target.
- Laporan OEE berisi Availability, Performance, Quality, dan OEE gabungan.
- Pengelolaan downtime beserta alasan dan durasi kejadian.
- Master data mesin, line, part, dan kombinasi yang diizinkan.
- Login berbasis peran untuk admin dan operator.
- Ekspor laporan ke Excel dan PDF.
- Backup/restore database, audit log, dan QR operator.

## Teknologi

- Frontend: HTML, CSS, JavaScript tanpa framework.
- Backend: Node.js dan Express.
- Database: PostgreSQL.
- Pengujian: Node.js test runner.
- Ekspor: ExcelJS dan PDFKit.

## Struktur

```text
.
├── assets/                 # CSS dan JavaScript frontend
├── backend/
│   ├── src/
│   │   ├── config/         # Koneksi PostgreSQL
│   │   ├── controllers/    # Handler API
│   │   ├── db/             # Runner migrasi
│   │   ├── middleware/     # Penanganan error
│   │   ├── routes/         # Endpoint API
│   │   ├── services/       # Query laporan dan kalkulasi OEE
│   │   └── validators/     # Validasi data laporan
│   └── tests/              # Unit test kalkulasi dan validator
├── database/migrations/    # Skema database berurutan
├── docs/                   # Dokumentasi teknis
├── pages/                  # Halaman Mesin, Laporan, dan Downtime
├── index.html
├── package.json
└── .env.example
```

## Menjalankan lokal

Persyaratan: Node.js 20+ dan PostgreSQL.

Jika PowerShell tidak mengenali `node` padahal sudah terpasang, tambahkan folder Node ke PATH untuk terminal tersebut:

```powershell
$env:PATH = 'C:\Program Files\nodejs;' + $env:PATH
```

1. Buat database PostgreSQL `oee_monitor` dan user aplikasi dengan hak akses ke database tersebut.
2. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL`, `ADMIN_USERNAME`, dan `ADMIN_PASSWORD` dengan nilai lokal. Gunakan password admin unik minimal 10 karakter; jangan bagikan atau commit file `.env`.
3. Jalankan `npm install`.
4. Jalankan migrasi: `npm run db:migrate`.
5. Jalankan tes: `npm test`.
6. Mulai aplikasi: `npm start`, lalu buka `http://localhost:3000` di komputer server.

Backup otomatis dibuat segera setelah server mulai, lalu berulang setiap 24 jam secara default. Folder default adalah `backups/` pada root proyek (tidak disajikan oleh web dan diabaikan Git). Atur `OEE_BACKUP_DIR` untuk memilih lokasi lain dan `OEE_BACKUP_INTERVAL_HOURS` untuk interval 1–720 jam. Backup berisi hash password akun; batasi akses sistem operasi ke folder tersebut dan salin ke media lain untuk perlindungan terhadap kerusakan disk. Backup otomatis lama tidak dihapus.

## Akses dari jaringan lokal

Secara default aplikasi mendengarkan pada semua antarmuka jaringan (`HOST=0.0.0.0`) di port `3000`. Komputer lain yang terhubung ke jaringan yang sama dapat membuka `http://<IP-LAN-komputer-server>:3000`. Di Windows, cari alamat IPv4 komputer server dengan menjalankan `ipconfig`, lalu gunakan alamat pada adaptor jaringan yang dipakai bersama (misalnya Wi-Fi).

Jika Windows Firewall meminta izin, izinkan Node.js pada jaringan **Private** saja, atau buat aturan masuk TCP untuk port `3000` yang dibatasi ke profil Private. Pastikan klien dan komputer server berada di jaringan yang sama dan tidak memakai jaringan tamu/client isolation. Database PostgreSQL tetap berada di komputer server dan tidak perlu dibuka ke jaringan.

Jika browser terus mengubah alamat menjadi HTTPS, hapus kebijakan keamanan yang tersimpan untuk IP server. Di Chrome, buka `chrome://net-internals/#hsts`, masukkan IP server pada **Delete domain security policies**, pilih **Delete**, lalu buka ulang alamat dengan `http://`.

Pengguna tetap harus login. Admin dapat membuat akun operator melalui halaman **Kelola operator**. Sesi berlaku pada server bersama dan akan berakhir ketika server dimulai ulang. Akses ini menggunakan HTTP tanpa enkripsi: gunakan hanya pada jaringan lokal tepercaya dan jangan teruskan port aplikasi ke internet. Untuk membatasi bind ke komputer sendiri, atur `HOST=127.0.0.1` pada `.env`.

Admin mengelola mesin, line, part, dan kombinasi yang diizinkan melalui halaman **Master produksi**. Setelah migrasi, master data masih kosong: isi katalog dan kombinasi aktif terlebih dahulu agar operator dapat memulai sesi. Menonaktifkan master data atau kombinasinya langsung menghapusnya dari pilihan operator tanpa menghapus riwayat produksi.

Admin dapat membuat dan mengunduh QR operator untuk setiap pasangan mesin-line aktif dari halaman **Master produksi**. Pastikan **Alamat server yang bisa dibuka dari HP** berisi alamat IP LAN komputer server, bukan `localhost`; perbarui dan cetak ulang QR jika alamat server berubah. Scan akan membuka form operator dengan mesin dan line terpilih setelah login, lalu operator memilih part.

Admin dapat mengunduh snapshot konsisten seluruh data aplikasi dari halaman **Kelola operator** melalui **Unduh backup**. File JSON mencakup data produksi, master data, akun, dan hash password (bukan password asli); file tidak berisi konfigurasi koneksi database. Simpan file backup di lokasi aman. Backup otomatis juga tersimpan pada folder server yang dikonfigurasi. Pada halaman yang sama, admin dapat memilih file backup melalui **Pulihkan backup**. Pemulihan hanya menerima format OEE Monitor versi saat ini dan mengganti seluruh data yang ada dalam satu transaksi database.

Halaman **Kelola operator** juga menyediakan **Audit log** untuk meninjau pembuatan/perubahan akun, master data, laporan produksi, update produksi live, pencatatan downtime, dan pemulihan backup. Catatan berisi aktor, waktu, jenis aksi, entitas, serta detail ringkas; password tidak dicatat. Terapkan migrasi database setelah update aplikasi agar tabel audit tersedia.

Halaman **Downtime** memungkinkan admin/operator mencatat beberapa kejadian untuk mesin dan line aktif, lengkap dengan tanggal produksi, shift, waktu mulai/selesai, alasan, dan operator pencatat. Durasi dihitung dari waktu aktual dan riwayat dapat difilter berdasarkan mesin/tanggal. Catatan ini melengkapi downtime agregat laporan lama; nilai OEE yang tersimpan tetap memakai total downtime pada laporan produksi.

Endpoint tersedia:

- `GET /api/health` — memeriksa API dan koneksi database.
- `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` — login dan sesi pengguna.
- `GET /api/admin/operators`, `POST /api/admin/operators`, `PATCH /api/admin/operators/:id` — pengelolaan akun operator (admin).
- `GET /api/admin/audit-logs?page=1` — melihat riwayat perubahan per halaman (admin).
- `GET /api/admin/backup` — mengunduh snapshot data aplikasi (admin).
- `POST /api/admin/backup/restore` — memulihkan snapshot JSON dan mengganti data aplikasi dalam satu transaksi (admin).
- `GET /api/admin/master-data`, `POST /api/admin/master-data/:type`, `PATCH /api/admin/master-data/:type/:id` — pengelolaan katalog mesin, line, dan part (admin).
- `POST /api/admin/master-data/combinations`, `PATCH /api/admin/master-data/combinations/:id` — pengelolaan kombinasi mesin-line-part (admin).
- `GET /api/admin/master-data/combinations/:id/qr?baseUrl=...` — menampilkan atau mengunduh QR operator untuk kombinasi aktif (admin).
- `GET /api/master-data/options` — kombinasi aktif yang tersedia untuk operator.
- `GET /api/downtime-events?date=YYYY-MM-DD&machine=...&page=1` — riwayat kejadian downtime terperinci beserta total durasi dan pagination.
- `POST /api/downtime-events` — mencatat kejadian downtime dengan waktu mulai/selesai dan alasan (admin/operator).
- `GET /api/reports/analytics/machines?page=1&pageSize=50` — ringkasan OEE dan statistik mesin yang diagregasi di database, dengan pagination.
- `GET /api/reports/analytics/downtime?page=1&pageSize=50&machine=...&date=YYYY-MM-DD` — ringkasan downtime, daftar alasan, dan laporan per halaman; kejadian downtime terperinci tetap tersedia terpisah di `/api/downtime-events`.
- `GET /api/reports` — mengambil laporan per halaman.
- `GET /api/reports?page=1&pageSize=20&machine=...&date=YYYY-MM-DD&shift=Shift%201&search=...` — mengambil laporan per halaman beserta jumlah dan daftar mesin. Parameter pencarian mencakup mesin, shift, dan alasan downtime.
- `POST /api/reports` — menyimpan laporan produksi.
- `GET /api/live-production?date=YYYY-MM-DD` — mengambil update produksi live per mesin.
- `GET /api/live-production/session?date=YYYY-MM-DD&machine=...&line=...&shift=...` — melanjutkan hitungan shift yang sudah dimulai.
- `POST /api/live-production` — menyimpan angka kumulatif OK/NG beserta objek `ngCountsByType` (jumlah per jenis NG), target, part, operator, shift, dan status mesin aktif; status Selesai harus menggunakan endpoint penyelesaian.
- `POST /api/live-production/complete` — menyimpan sesi operator berstatus Selesai dan membuat laporan OEE dalam satu transaksi. Waktu rencana ditetapkan 420 menit, downtime dijumlahkan dari catatan Downtime untuk mesin/line/shift terkait, dan operator mengirim ideal cycle time dalam detik per unit.
- `GET /api/live-production/completed/unreported` dan `POST /api/live-production/completed/report` — menampilkan sesi selesai yang belum memiliki laporan dan membuat laporan OEE setelah ideal cycle time diisi; operator hanya melihat/melengkapi sesinya sendiri, admin dapat membantu sesi mana pun.
- `GET /api/reports/export/excel` — mengunduh laporan sebagai Excel (`.xlsx`).
- `GET /api/reports/export/pdf` — mengunduh ringkasan laporan sebagai PDF.

Kedua endpoint ekspor mendukung filter opsional `machine` dan `date` (`YYYY-MM-DD`), misalnya:
`/api/reports/export/excel?machine=Line%201&date=2026-11-30`.
Filter mengikuti nilai aktif pada halaman **Laporan**. Halaman dan PDF menampilkan ringkasan OEE beserta penjelasan sederhana untuk waktu mesin berjalan, kecepatan produksi, dan produk baik. Jalankan `npm test` untuk memverifikasi kalkulasi, validasi, dan format ekspor.

**Dashboard** menampilkan ringkasan OEE terbaru dan riwayat laporan (tanpa form input shift). Riwayat dan analisis **Downtime** dapat difilter berdasarkan mesin dan tanggal produksi.

Halaman **Input Operator** meminta login untuk mengetahui operator aktif. Setelah memilih mesin, line, part, dan shift, operator menekan **Mulai sesi shift** untuk membuka panel hitungan khusus. Di panel tersebut tersedia tombol OK dan tombol terpisah untuk setiap jenis NG; operator dapat menambahkan nama jenis NG sendiri. Hitungan mesin dan shift yang sama dilanjutkan dari server saat sesi dibuka kembali. Saat sesi diakhiri, operator mengisi ideal cycle time untuk membuat laporan OEE; sesi lama yang belum memiliki laporan juga dapat dilengkapi dari halaman **Laporan**. Ini belum terhubung ke PLC fisik. Admin awal dikonfigurasi melalui `ADMIN_USERNAME` dan `ADMIN_PASSWORD` di `.env`, lalu akun operator dikelola di halaman **Kelola operator**. Halaman **Live** menampilkan rangkuman seluruh mesin dan menyegarkan data otomatis setiap 5 detik selama tab terlihat; rincian kategori NG muncul di kartu mesin. Polling dihentikan ketika tab disembunyikan dan langsung dilanjutkan saat tab dibuka kembali. Angka OK/NG yang dikirim adalah angka kumulatif untuk satu mesin dan shift, sehingga update selanjutnya menggantikan snapshot sebelumnya. Persentase performa live dihitung dari `(OK + NG) / target shift`; nilai ini adalah capaian target produksi, bukan perhitungan Performance OEE berbasis cycle time.

## Batasan saat ini

- Server dapat diakses dalam jaringan lokal; ini bukan deployment produksi atau akses aman melalui internet.
- Sesi login disimpan di memori server dan berakhir saat server dimulai ulang; autentikasi perlu ditinjau sebelum deployment produksi.
- Backup otomatis disimpan pada satu server saja; salin backup ke media/lokasi lain secara berkala dan kelola penghapusan backup lama secara manual.
- Audit log mencatat perubahan operasional, tetapi belum menyimpan riwayat sebelum/sesudah untuk setiap item.
- Laporan lama di `localStorage` browser tidak dihapus, tetapi juga tidak diimpor otomatis ke PostgreSQL. Ekspor atau backup data lokal sebelum berpindah sumber data.
