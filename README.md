# Arsip Surat

Website arsip surat dengan daftar dengan NIP, NIK, dan email (menunggu persetujuan admin), peran admin dan pengguna, folder dan nomor surat, lampiran file, tanda terima digital, dan tampilan mobile.
Backend: Node.js + Express. Database: SQLite (satu file, tanpa server database terpisah).

## Struktur
```
arsip-surat/
  server/server.js   API dan pengiriman halaman
  server/db.js       koneksi SQLite, isi awal
  schema.sql         skema tabel
  public/            index.html, css/, js/, img/ (tampilan web dan mobile, logo)
  data/arsip.db      database (dibuat otomatis)
  uploads/           file lampiran (dibuat otomatis)
```

## Menjalankan
1. Pasang Node.js 20 atau lebih baru.
2. Buka folder ini di VS Code, lalu buka Terminal (Ctrl+`).
3. Jalankan:
   ```
   npm install
   npm start
   ```
4. Buka http://localhost:3000

Akun awal: `admin` / `admin123`. Segera daftarkan akun sendiri atau ganti kata sandinya.
Untuk mode pengembangan (restart otomatis): `npm run dev`.

## Database
| Tabel | Isi |
|---|---|
| users | akun, peran (admin atau user), nama, email, NIP, NIK, status pendaftaran (pending, active, rejected); kata sandi disimpan sebagai hash bcrypt |
| sessions | token sesi login (cookie httpOnly, berlaku 7 hari) |
| email_codes | kode reset kata sandi (disimpan sebagai hash, berlaku 15 menit) |
| folders | tiga folder tetap (Surat Tugas, Nota Dinas, Surat Dinas) dan kodenya |
| letters | data surat; jenis (kode folder), nomor urut unik per jenis per tahun, nomor lengkap |
| attachments | metadata lampiran; file aslinya di `uploads/` dengan nama acak |
| receipts | nama penerima, waktu, dan gambar tanda tangan (PNG) |

Untuk melihat isi database di VS Code, pasang ekstensi **SQLite Viewer** lalu buka `data/arsip.db`.

## Pengaturan (opsional)
- `PORT=8080` mengganti port.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` mengatur pengiriman email (lihat bagian Email; paling mudah ditaruh di file `.env`).
- `ALLOW_REGISTER=false` menonaktifkan pendaftaran akun baru.
- `NODE_ENV=production` mengaktifkan cookie Secure (wajib bila memakai HTTPS).

## Folder, jenis, dan penomoran surat
Folder sama dengan jenis surat. Ada tiga folder tetap, masing-masing punya urutan nomor sendiri:

| Folder | Kode | Contoh nomor |
|---|---|---|
| Surat Tugas | ST | `TU.04/136/SJ-DAG.5/ST/01/2025` |
| Nota Dinas | ND | `TU.04/12/SJ-DAG.5/ND/03/2026` |
| Surat Dinas | SD | `TU.04/7/SJ-DAG.5/SD/11/2026` |

Format nomor: `klasifikasi / nomor surat / unit kerja / kode jenis / bulan / tahun`. Bulan dan tahun diambil dari **tanggal surat**.

- Nomor terisi otomatis begitu folder dan tanggal dipilih, dan **seluruh teksnya bisa diedit** oleh pembuat surat (dan admin): klasifikasi, nomor, unit kerja, kode jenis, bulan, maupun tahun. Kosongkan kolom nomor untuk kembali ke nomor otomatis.
- **Maksimal 50 nomor per folder per bulan.** Bila kuota bulan itu habis, surat di folder tersebut tidak bisa dibuat untuk bulan itu (form menampilkan sisa kuota). Kuota tiap folder terpisah.
- Nomor **tidak berhenti di 50 dan tidak kembali ke 1 saat bulan berganti**, tetapi **kembali ke 1 setiap awal tahun** (mengikuti tahun pada tanggal surat). Nomor berikutnya selalu nomor tertinggi di tahun itu ditambah satu. Contoh: Januari terpakai sampai 50, Februari mulai dari 51, dan Januari tahun berikutnya mulai dari 1 lagi.
- Nomor tidak boleh kembar (huruf besar dan kecil dianggap sama), maksimal 120 karakter. Bila bagian kedua teks nomor berupa angka 1 sampai 99999 (mis. `TU.04/**200**/SJ-DAG.5/ST/01/2025`), angka itu dibaca sebagai nomor urut dan nomor otomatis berikutnya lanjut dari situ (form memberi peringatan bila lompatannya jauh). Bila bagian kedua bukan angka, nomor itu tidak ikut urutan otomatis.
- Nomor yang ditulis manual tidak ikut diubah saat `NOMOR_PREFIX`, `NOMOR_UNIT`, atau `NOMOR_DIGITS` diganti; hanya nomor otomatis yang disamakan.
- Bila surat bernomor tertinggi dihapus, nomornya dipakai lagi oleh surat berikutnya.
- Memindahkan surat ke folder lain atau mengganti tahun pada tanggal surat saat edit memberi nomor baru dari urutan folder atau tahun itu.
- Folder tetap tidak bisa ditambah atau dihapus. Folder lama dari versi sebelumnya (mis. Surat Masuk) tetap ada selama masih berisi surat; pindahkan suratnya lewat Edit ke salah satu folder tetap, lalu admin dapat menghapus folder lama yang sudah kosong. Folder bawaan lama yang kosong dihapus otomatis.
- Surat dari versi sebelumnya yang sudah berjenis otomatis dipindahkan ke foldernya dan nomornya disamakan ke format di atas.

### Mengubah klasifikasi, unit kerja, dan jumlah digit
Bagian tetap pada nomor diatur lewat variabel lingkungan sebelum `npm start`:

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `NOMOR_PREFIX` | `TU.04` | kode klasifikasi di awal nomor |
| `NOMOR_UNIT` | `SJ-DAG.5` | kode unit kerja |
| `NOMOR_DIGITS` | `0` | jumlah digit nomor surat; `0` = tanpa nol di depan (`136`), `5` = `00136` |

Saat server dijalankan, nomor semua surat berjenis otomatis disamakan dengan pengaturan terbaru.

## Peran
| | Admin 1 (penuh) | Admin 2 (terbatas) | Pengguna |
|---|---|---|---|
| Lihat arsip, tambah dan edit surat, tanda terima (tanda tangan digambar atau diunggah sebagai gambar) | ya | ya | ya |
| Lihat semua surat, termasuk yang ditujukan ke orang lain | ya | ya | tidak |
| Edit dan hapus surat | semua surat | semua surat | hanya surat buatan sendiri |
| Hapus folder lama yang sudah kosong | ya | **tidak** | tidak |
| Halaman Kelola pengguna: tambah pengguna, ubah peran, reset sandi, hapus akun | ya | **tidak** | tidak |
| Menyetujui atau menolak pendaftaran (melihat NIP dan NIK pendaftar) | ya | **tidak** | tidak |
| Halaman Akun sendiri (profil, ganti kata sandi, ganti email) | ya | ya | ya |

Admin 2 tidak bisa mengubah pengaturan akun orang lain, tidak bisa menerima pendaftaran, dan tidak bisa menghapus folder; halaman Pengguna tidak tampil baginya dan servernya menolak permintaan itu. Hanya Admin 1 yang bisa menetapkan peran Admin 1 atau Admin 2 (di halaman Pengguna).

- Folder lama hanya bisa dihapus bila kosong; tiga folder tetap tidak bisa dihapus.
- **Tujuan surat:** saat membuat surat, pilih **Pengguna tertentu saja** (surat hanya muncul bagi pembuat, pengguna tujuan, dan admin) atau **Semua pengguna**. Berkas lampiran dan tanda tangannya mengikuti aturan yang sama.
- Hanya admin (Admin 1 dan Admin 2) dan pembuat surat yang bisa mengedit atau menghapus surat, termasuk mengubah tujuannya.
- Surat lama (sebelum fitur ini) tetap terlihat semua pengguna sampai tujuannya diatur lewat Edit.
- Admin 1 tidak bisa mengubah peran atau menghapus akunnya sendiri, jadi selalu ada minimal satu Admin 1.
- Database lama otomatis dimigrasi saat server dijalankan; pengguna pertama menjadi admin.

## Daftar dan login
- Daftar dengan nama lengkap, email, **NIP (18 digit)**, **NIK (16 digit)**, dan kata sandi. **Tidak ada kode verifikasi**: pendaftaran langsung masuk ke status **menunggu persetujuan admin**, dan akun belum bisa dipakai masuk sampai admin menyetujuinya.
- Admin 1 melihat pendaftar di halaman **Pengguna > Menunggu persetujuan** (jumlahnya tampil di tab), mencocokkan NIP dan NIK dengan data kepegawaian, lalu menekan **Setujui** atau **Tolak**. Admin 2 tidak bisa menyetujui atau menolak.
- Email tidak diverifikasi, jadi pastikan ia benar sebelum menyetujui. Pendaftar yang ditolak bisa mendaftar lagi dengan email yang sama (status kembali menunggu).
- NIP dan NIK tidak boleh dipakai dua akun (kecuali pendaftarannya sudah ditolak). Aplikasi hanya memeriksa format NIP dan NIK (jumlah digit); kecocokan dengan data kepegawaian diperiksa admin secara manual.
- Login bisa dengan email atau nama pengguna. Akun yang dibuat admin lewat form Tambah pengguna langsung aktif, dan akun lama tetap aktif.
- Pengguna bisa mengganti email dan kata sandi di halaman Akun (email baru langsung berlaku setelah kata sandi dikonfirmasi).
- **Lupa kata sandi** memakai kode 6 digit lewat email, sehingga hanya aktif bila email pengirim sudah diatur (lihat bagian Email di bawah). Tanpa email, tombolnya diganti petunjuk "Hubungi admin", dan Admin 1 mengatur ulang kata sandi lewat tombol **Reset sandi** di halaman Pengguna.
- Salah masuk 5 kali per akun per alamat IP dalam 15 menit memblokir sementara akun itu dari IP tersebut (maksimal 20 per IP), serta 10 pendaftaran dan 10 permintaan lupa kata sandi per IP per jam. Pembatas disimpan di memori, jadi reset saat server dijalankan ulang. Bila server berada di belakang proxy (mis. Nginx), jalankan dengan `TRUST_PROXY=1`.

### Email pengirim (opsional)
Aplikasi berjalan tanpa email. Email hanya dipakai untuk **Lupa kata sandi** dan **pemberitahuan** saat pendaftaran disetujui atau ditolak. Bila ingin mengaktifkannya, server butuh **satu akun email pengirim** beserta data SMTP-nya.

1. **Siapkan akun email pengirim** dan data SMTP-nya (pilihan ada di bawah).
2. **Buat file `.env`** di folder proyek (sejajar dengan `package.json`) dengan menyalin `.env.example`. Terminal Windows: `copy .env.example .env`. macOS/Linux: `cp .env.example .env`. Di VS Code juga bisa: klik kanan `.env.example`, Copy, Paste, lalu ganti namanya menjadi `.env`.
3. **Isi `.env`**:

| Variabel | Isi |
|---|---|
| `SMTP_HOST` | alamat server SMTP, mis. `smtp.gmail.com` |
| `SMTP_PORT` | `587` (STARTTLS) atau `465` (SSL) |
| `SMTP_USER` | akun login SMTP, biasanya alamat email pengirim |
| `SMTP_PASS` | kata sandi SMTP (Gmail: **sandi aplikasi**) |
| `MAIL_FROM` | nama dan alamat yang tampil pada email, mis. `"Arsip Surat <no-reply@instansi.go.id>"` |
| `SMTP_SECURE` | `true` hanya bila memakai port 465 |

4. **Tes**: `npm run test-email -- alamat-anda@contoh.id`. Perintah ini memeriksa koneksi dan login, lalu mengirim email tes. Bila gagal, pesan kesalahan dilengkapi saran perbaikan.
5. **Jalankan** `npm start`. Terminal menampilkan status email ("Email: koneksi dan login ke server email berhasil."). Lalu coba Lupa kata sandi dengan email Anda sendiri.

File `.env` berisi kata sandi: jangan dibagikan, jangan di-upload ke GitHub (sudah masuk `.gitignore`), dan jangan ikut dikirim bersama zip proyek. Variabel yang diisi langsung di terminal mengalahkan isi `.env`.

**Pilihan akun pengirim**
- **Email resmi instansi (disarankan untuk pemakaian sungguhan).** Minta tim IT membuat akun khusus, mis. `no-reply@instansi.go.id`, beserta `SMTP_HOST`, `SMTP_PORT`, dan jenis enkripsinya. Isi `MAIL_FROM` dengan alamat yang diizinkan untuk akun itu.
- **Gmail (untuk uji coba).** Buka akun Google, Keamanan, aktifkan **Verifikasi 2 langkah**, lalu buka halaman **Sandi aplikasi** (cari "App passwords" di pengaturan akun), buat sandi untuk "Mail", dan salin 16 karakternya. Isi `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=` alamat Gmail, `SMTP_PASS=` sandi aplikasi tadi (tanpa spasi), dan `MAIL_FROM` memakai alamat Gmail yang sama. Batas kirim Gmail sekitar 500 email per hari; sebaiknya bukan akun pribadi.
- **Layanan pengirim email** (mis. Brevo, Mailgun, Resend): daftar, verifikasi domain atau alamat pengirim, lalu salin data SMTP dari dashboard-nya ke `.env`.

**Pemecahan masalah**
| Pesan | Penyebab umum |
|---|---|
| Login ke server email ditolak | `SMTP_USER` atau `SMTP_PASS` salah; untuk Gmail belum memakai sandi aplikasi |
| Koneksi ditolak / alamat server tidak ditemukan | `SMTP_HOST` atau `SMTP_PORT` salah, atau tidak ada internet |
| Server tidak menjawab | jaringan memblokir port 587/465, atau host salah |
| Gagal membuat sambungan aman | cocokkan port dengan `SMTP_SECURE` (587 dengan `false`, 465 dengan `true`) |
| Alamat pengirim ditolak | `MAIL_FROM` memakai alamat yang tidak diizinkan akun SMTP |
| Email masuk spam | pakai email instansi dengan domain yang sudah dikonfigurasi (SPF/DKIM) |


## Keamanan dan batasan
- NIK termasuk data pribadi. Di database NIK disimpan apa adanya (tidak dienkripsi) dan hanya ditampilkan penuh kepada admin; pengguna biasa hanya melihat 4 digit terakhir NIK-nya sendiri. Lindungi folder `data/` (izin akses, cadangan terenkripsi) dan batasi siapa yang bisa masuk ke server.
- Lampiran: hanya PDF dan gambar, maksimal 10 MB, hanya bisa diakses setelah login.
- Semua pengguna yang login melihat arsip yang sama; pembatasan hanya pada hapus surat, folder, dan kelola pengguna.
- Belum ada perlindungan CSRF tambahan (cookie sudah SameSite=Lax); cocok untuk prototype atau jaringan internal.
- Cadangkan folder `data/` dan `uploads/` secara berkala.

## Tampilan mobile
Di layar 760px ke bawah: daftar surat berupa kartu, folder berupa chip, menu bawah, dan dialog berupa lembar dari bawah. Untuk mencobanya di Chrome: F12, lalu ikon Toggle device toolbar.
