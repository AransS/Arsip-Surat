const Database = require("better-sqlite3"), path = require("path"), fs = require("fs"), bcrypt = require("bcryptjs");
const dir = path.join(__dirname, "..", "data");
fs.mkdirSync(dir, { recursive: true });
const db = new Database(path.join(dir, "arsip.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8"));
db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
// Migrasi untuk database lama (sebelum ada peran dan login Google)
const cols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
for (const [n, d] of [["role", "TEXT NOT NULL DEFAULT 'user'"], ["display_name", "TEXT NOT NULL DEFAULT ''"], ["email", "TEXT"], ["google_sub", "TEXT"], ["has_password", "INTEGER NOT NULL DEFAULT 1"], ["email_verified", "INTEGER NOT NULL DEFAULT 1"], ["status", "TEXT NOT NULL DEFAULT 'active'"], ["nip", "TEXT"], ["nik", "TEXT"]])
  if (!cols.includes(n)) db.exec(`ALTER TABLE users ADD COLUMN ${n} ${d}`);
if (!db.prepare("PRAGMA table_info(letters)").all().some(c => c.name === "is_public"))
  db.exec("ALTER TABLE letters ADD COLUMN is_public INTEGER NOT NULL DEFAULT 1");  // surat lama tetap terlihat semua pengguna
for (const [n, d] of [["jenis", "TEXT"], ["no_urut", "INTEGER"], ["nomor_manual", "INTEGER NOT NULL DEFAULT 0"], ["klas", "TEXT"], ["kode", "TEXT"], ["tujuan", "TEXT NOT NULL DEFAULT ''"]])
  if (!db.prepare("PRAGMA table_info(letters)").all().some(c => c.name === n)) db.exec(`ALTER TABLE letters ADD COLUMN ${n} ${d}`);
// Seluruh teks nomor surat bisa diedit, jadi yang harus unik adalah teks nomornya (huruf besar/kecil dianggap sama)
db.exec("DROP INDEX IF EXISTS letters_jenis_no");
db.exec("DROP INDEX IF EXISTS letters_jenis_tahun_no");
try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS letters_nomor ON letters(lower(nomor))"); }
catch (e) { console.warn("Indeks nomor surat unik tidak dibuat (ada nomor ganda):", e.message); }
if (!db.prepare("PRAGMA table_info(email_codes)").all().some(c => c.name === "purpose"))
  db.exec("ALTER TABLE email_codes ADD COLUMN purpose TEXT NOT NULL DEFAULT 'verify'");
// NIP dan NIK unik selama pendaftarannya belum ditolak
for (const c of ["nip", "nik"]) {
  try { db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_${c} ON users(${c}) WHERE ${c} IS NOT NULL AND status <> 'rejected'`); }
  catch (e) { console.warn(`Indeks ${c} unik tidak dibuat (ada data ganda):`, e.message); }
}
try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(lower(email)) WHERE email IS NOT NULL AND email <> ''"); }
catch (e) { console.warn("Indeks email unik tidak dibuat (ada email ganda):", e.message); }
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_google ON users(google_sub) WHERE google_sub IS NOT NULL");
if (!db.prepare("SELECT 1 FROM users LIMIT 1").get()) {
  db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)").run("admin", bcrypt.hashSync("admin123", 10), "admin");
  console.log("Akun awal dibuat: admin / admin123 (segera ganti setelah login pertama).");
}
if (!db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) db.prepare("UPDATE users SET role = 'admin' WHERE id = (SELECT MIN(id) FROM users)").run();
// Verifikasi kode saat pendaftaran sudah dihapus: pendaftar cukup menunggu persetujuan admin
db.exec("UPDATE users SET email_verified = 1 WHERE email_verified = 0");
db.exec("DELETE FROM email_codes WHERE purpose <> 'reset'");
// Folder tetap = jenis surat. Tiap folder punya penomoran sendiri (maks. 50 nomor per bulan).
for (const [name, code] of [["Surat Tugas", "ST"], ["Nota Dinas", "ND"], ["Surat Dinas", "SD"], ["Undangan", "UND"], ["Surat Pernyataan", "PERNYA"], ["Surat Keterangan", "KET"], ["Berita Acara", "BA"], ["Surat Ijin atau Cuti", "IZIN"], ["Keputusan", "KEP"], ["Pengantar", "PGT"], ["Surat Perintah", "PRIN"], ["Surat Peringatan", "SPR"], ["Kuasa Pengguna Anggaran", "KPA"], ["Pejabat Pembuat Komitmen", "PPK"]])
  db.prepare("INSERT OR IGNORE INTO folders(name,code) VALUES(?,?)").run(name, code);
// Surat berjenis dipindahkan ke folder jenisnya; folder bawaan lama yang kosong dibuang
db.exec("UPDATE letters SET folder_id = (SELECT id FROM folders WHERE code = letters.jenis) WHERE jenis IN ('ST','ND','SD') AND folder_id <> (SELECT id FROM folders WHERE code = letters.jenis)");
db.exec("DELETE FROM folders WHERE code IN ('SM','SK','KU') AND id NOT IN (SELECT DISTINCT folder_id FROM letters)");
module.exports = db;
