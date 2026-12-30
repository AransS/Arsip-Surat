-- Skema database Arsip Surat (SQLite). Dijalankan otomatis saat server mulai.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',          -- 'admin' atau 'user'
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  google_sub TEXT,                            -- ID akun Google bila terhubung
  email_verified INTEGER NOT NULL DEFAULT 1,  -- tidak dipakai lagi (verifikasi kode saat daftar sudah dihapus)
  status TEXT NOT NULL DEFAULT 'active',      -- 'pending' (menunggu admin), 'active', atau 'rejected'
  nip TEXT,
  nik TEXT,
  has_password INTEGER NOT NULL DEFAULT 1,    -- 0 bila hanya masuk lewat Google
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id INTEGER NOT NULL REFERENCES folders(id),
  nomor TEXT NOT NULL,
  jenis TEXT,                                 -- ST (Surat Tugas), ND (Nota Dinas), SD (Surat Dinas)
  no_urut INTEGER,                            -- nomor urut (bagian kedua nomor) bila terbaca; 1-99999, kembali ke 1 tiap tahun
  nomor_manual INTEGER NOT NULL DEFAULT 0,    -- 1 = teks nomor ditulis/diubah manual (tidak ikut disamakan otomatis)
  perihal TEXT NOT NULL,
  pengirim TEXT NOT NULL,
  tgl TEXT NOT NULL,
  catatan TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 1,       -- 1 = semua pengguna, 0 = hanya tujuan tertentu
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (folder_id, nomor)
);
-- File lampiran: metadata di sini, file aslinya di folder uploads/
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  letter_id INTEGER NOT NULL UNIQUE REFERENCES letters(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Tanda terima: nama penerima + gambar tanda tangan (PNG)
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  letter_id INTEGER NOT NULL UNIQUE REFERENCES letters(id) ON DELETE CASCADE,
  receiver TEXT NOT NULL,
  signature BLOB NOT NULL,
  received_at TEXT NOT NULL,
  recorded_by INTEGER REFERENCES users(id)
);

-- Tujuan surat (bila is_public = 0, hanya pembuat, admin, dan pengguna di tabel ini yang dapat melihat)
CREATE TABLE IF NOT EXISTS letter_recipients (
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (letter_id, user_id)
);

-- Kode verifikasi email (6 digit, disimpan sebagai hash, berlaku 15 menit)
CREATE TABLE IF NOT EXISTS email_codes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  salt TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'verify'   -- 'verify', 'email' (ganti email), atau 'reset' (lupa kata sandi)
);
