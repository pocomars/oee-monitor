# OEE Monitor

Proyek portofolio untuk pencatatan produksi dan pemantauan OEE. Operator mencatat jumlah produk OK dan NG per shift; admin bisa melihat status mesin, downtime, dan laporan produksi dari satu aplikasi.

Repository: [github.com/pocomars/oee-monitor](https://github.com/pocomars/oee-monitor)

## Yang bisa dilakukan

- Operator memilih mesin, line, part, dan shift, lalu mencatat OK serta NG per kategori.
- Halaman Live menampilkan status dan capaian target produksi, diperbarui otomatis.
- Saat sesi selesai, data produksi masuk ke laporan OEE. Availability, Performance, dan Quality dihitung di server.
- Catatan downtime dipakai untuk menghitung waktu mesin berhenti.
- Admin mengatur master data, akun operator, dan QR untuk akses sesi.
- Laporan dapat difilter dan diunduh sebagai Excel atau PDF.

## Teknologi

HTML, CSS, dan JavaScript di frontend; Node.js dan Express untuk API; PostgreSQL untuk penyimpanan. Tes menggunakan Node.js test runner.

## Menjalankan di komputer sendiri

Perlu Node.js 20+ dan PostgreSQL.

1. Buat database PostgreSQL dan user aplikasi.
2. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL`, `ADMIN_USERNAME`, dan `ADMIN_PASSWORD` dengan nilai lokal. Jangan commit `.env`.
3. Pasang dependency: `npm install`
4. Terapkan skema: `npm run db:migrate`
5. Jalankan tes: `npm test`
6. Mulai aplikasi: `npm start`, lalu buka `http://localhost:3000`.

Master data awal masih kosong. Login sebagai admin, lalu tambahkan mesin, line, part, dan kombinasinya sebelum memulai sesi operator.

## Catatan desain

Angka OK/NG dicatat sebagai total kumulatif per mesin dan shift, bukan dibaca langsung dari PLC. Laporan OEE memerlukan ideal cycle time yang benar untuk part terkait; jangan menebak nilainya. Waktu rencana shift saat ini 420 menit. Downtime dihitung dari kejadian yang dicatat operator.

## Batasan

- Aplikasi ini belum terhubung ke PLC dan belum disiapkan untuk deployment publik/produksi.
- Sesi login disimpan di memori server, jadi pengguna perlu login lagi setelah server dimulai ulang.
- HTTP tanpa TLS hanya cocok untuk jaringan lokal tepercaya. Jangan buka port aplikasi langsung ke internet.
- Backup otomatis disimpan di server; siapkan salinan di lokasi lain untuk pemulihan bencana.
