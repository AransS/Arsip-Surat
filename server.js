require("dotenv").config({ quiet: true }); // baca file .env bila ada
const express = require("express"), path = require("path"), fs = require("fs"), crypto = require("crypto");
const bcrypt = require("bcryptjs"), multer = require("multer"), db = require("./db");
const { sendCode, sendNotice, mailConfigured } = require("./mail");

const PORT = process.env.PORT || 3000;
const ALLOW_REGISTER = process.env.ALLOW_REGISTER !== "false";
const UP = path.join(__dirname, "..", "uploads");
fs.mkdirSync(UP, { recursive: true });

const MIME = new Set(["application/pdf"]);
const upload = multer({
  storage: multer.diskStorage({ destination: UP, filename: (q, f, cb) => cb(null, crypto.randomUUID()) }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (q, f, cb) => MIME.has(f.mimetype) ? cb(null, true) : cb(new Error("Lampiran wajib berupa file PDF.")),
});
const up = (q, s, n) => upload.single("lamp")(q, s, e =>
  e ? s.status(400).json({ error: e.code === "LIMIT_FILE_SIZE" ? "File terlalu besar. Maksimal 10 MB." : e.message }) : n());

const app = express();
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);
app.use(express.json({ limit: "1mb" }));
app.use((q, s, n) => { q.body = q.body || {}; s.set("X-Content-Type-Options", "nosniff"); n(); });

/* ---------- sesi ---------- */
const cookies = q => Object.fromEntries((q.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(c => c[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join("="))]));
function startSession(s, uid) {
  const t = crypto.randomBytes(32).toString("hex"), age = 7 * 864e5;
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(t, uid, Date.now() + age);
  s.cookie("sid", t, { httpOnly: true, sameSite: "lax", maxAge: age, secure: process.env.NODE_ENV === "production" });
}
function auth(q, s, n) {
  const t = cookies(q).sid;
  const u = t && db.prepare("SELECT u.* FROM sessions x JOIN users u ON u.id = x.user_id WHERE x.token = ? AND x.expires_at > ? AND u.status = 'active'").get(t, Date.now());
  if (!u) return s.status(401).json({ error: "Sesi berakhir. Silakan masuk lagi." });
  q.user = u; q.token = t; n();
}

const maskNik = n => n ? "*".repeat(12) + String(n).slice(-4) : "";
const digits = v => String(v || "").replace(/[\s.\-]/g, "");
const notify = (to, subject, text) => { if (to) sendNotice(to, subject, text).catch(e => console.error("Gagal mengirim email:", e.message)); };
const pub = u => ({ id: String(u.id), username: u.username, name: u.display_name || "", email: u.email || "", status: u.status, nip: u.nip || "", nik: maskNik(u.nik), role: u.role, hasPassword: !!u.has_password });
const userById = id => db.prepare("SELECT * FROM users WHERE id = ?").get(id);
const USER_RE = /^[a-z0-9_.-]{3,30}$/, USER_MSG = "Nama pengguna 3-30 karakter (huruf, angka, titik, garis) dan kata sandi minimal 6 karakter.";
// Pembatas percobaan (disimpan di memori, reset saat server dijalankan ulang)
const hits = new Map();
const blocked = (key, max, ms) => {
  const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms);
  hits.set(key, a);
  return a.length >= max ? Math.ceil((a[0] + ms - now) / 60000) : 0; // menit tersisa
};
const hit = key => hits.set(key, [...(hits.get(key) || []), Date.now()]);
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some(t => now - t < 3600000)) hits.delete(k); }, 600000).unref();
const TOO_MANY = m => ({ error: `Terlalu banyak percobaan. Coba lagi dalam ${m} menit.` });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashCode = (c, salt) => crypto.createHash("sha256").update(salt + c).digest("hex");
const newUsername = email => {
  let base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 24);
  if (base.length < 3) base += "user";
  let name = base, n = 1;
  while (db.prepare("SELECT 1 FROM users WHERE username = ?").get(name)) name = base + (++n);
  return name;
};
// Buat dan kirim kode 6 digit. Jeda 60 detik per email agar tidak dipakai untuk spam.
async function issueCode(u, email, purpose = "verify") {
  const row = db.prepare("SELECT email, purpose, sent_at FROM email_codes WHERE user_id = ?").get(u.id);
  const wait = row && row.email === email && row.purpose === purpose ? Math.ceil((row.sent_at + 60000 - Date.now()) / 1000) : 0;
  if (wait > 0) return { wait };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0"), salt = crypto.randomBytes(8).toString("hex");
  db.prepare("INSERT OR REPLACE INTO email_codes(user_id,email,salt,code_hash,expires_at,attempts,sent_at,purpose) VALUES(?,?,?,?,?,0,?,?)")
    .run(u.id, email, salt, hashCode(code, salt), Date.now() + 15 * 60000, Date.now(), purpose);
  try { await sendCode(email, code, purpose); return { wait: 60 }; }
  catch (e) { console.error("Gagal mengirim email:", e.message); return { wait: 60, failed: true }; }
}
// Mengembalikan null bila kode benar, atau pesan kesalahan.
function checkCode(u, code, purpose = "verify") {
  const r = db.prepare("SELECT * FROM email_codes WHERE user_id = ?").get(u.id);
  if (!r || r.purpose !== purpose || r.expires_at < Date.now()) return "Kode sudah kedaluwarsa. Kirim ulang kode baru.";
  if (r.attempts >= 5) return "Terlalu banyak percobaan. Kirim ulang kode baru.";
  db.prepare("UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ?").run(u.id);
  const a = Buffer.from(hashCode(String(code || "").trim(), r.salt)), b = Buffer.from(r.code_hash);
  return crypto.timingSafeEqual(a, b) ? null : "Kode salah. Periksa lalu coba lagi.";
}
app.post("/api/register", (q, s) => {
  if (!ALLOW_REGISTER) return s.status(403).json({ error: "Pendaftaran akun dinonaktifkan." });
  const rk = "reg:" + q.ip, rm = blocked(rk, 10, 3600000);
  if (rm) return s.status(429).json(TOO_MANY(rm));
  hit(rk);
  const email = String(q.body.email || "").trim().toLowerCase(), p = String(q.body.password || ""), name = String(q.body.name || "").trim().slice(0, 60);
  const nip = digits(q.body.nip), nik = digits(q.body.nik);
  if (name.length < 3) return s.status(400).json({ error: "Nama lengkap wajib diisi." });
  if (!EMAIL_RE.test(email) || email.length > 120) return s.status(400).json({ error: "Format email tidak valid." });
  if (!/^\d{18}$/.test(nip) || /^(\d)\1+$/.test(nip)) return s.status(400).json({ error: "NIP harus 18 digit angka." });
  if (!/^\d{16}$/.test(nik) || /^(\d)\1+$/.test(nik)) return s.status(400).json({ error: "NIK harus 16 digit angka." });
  if (p.length < 6) return s.status(400).json({ error: "Kata sandi minimal 6 karakter." });
  const dup = c => db.prepare(`SELECT 1 FROM users WHERE ${c} = ? AND status <> 'rejected' AND lower(coalesce(email, '')) <> ?`).get(c === "nip" ? nip : nik, email);
  if (dup("nip")) return s.status(409).json({ error: "NIP ini sudah terdaftar. Hubungi admin bila ini keliru." });
  if (dup("nik")) return s.status(409).json({ error: "NIK ini sudah terdaftar. Hubungi admin bila ini keliru." });
  const u = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(email);
  if (u && u.status === "active") return s.status(409).json({ error: "Email sudah terdaftar. Silakan masuk." });
  if (u && u.status === "pending") return s.status(409).json({ error: "Pendaftaran dengan email ini sedang menunggu persetujuan admin." });
  if (u) db.prepare("UPDATE users SET password_hash = ?, has_password = 1, display_name = ?, nip = ?, nik = ?, status = 'pending' WHERE id = ?").run(bcrypt.hashSync(p, 10), name, nip, nik, u.id); // diajukan ulang setelah ditolak
  else db.prepare("INSERT INTO users(username,password_hash,display_name,email,email_verified,status,nip,nik) VALUES(?,?,?,?,1,'pending',?,?)").run(newUsername(email), bcrypt.hashSync(p, 10), name, email, nip, nik);
  s.json({ pending: true, email }); // tanpa kode verifikasi: tinggal menunggu persetujuan admin
});
const NO_MAIL = "Fitur lupa kata sandi belum tersedia. Hubungi admin untuk mengatur ulang kata sandi.";
app.post("/api/forgot", (q, s) => {
  if (!mailConfigured) return s.status(503).json({ error: NO_MAIL });
  const email = String(q.body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return s.status(400).json({ error: "Format email tidak valid." });
  const fk = "forgot:" + q.ip, m = blocked(fk, 10, 3600000);
  if (m) return s.status(429).json(TOO_MANY(m));
  hit(fk);
  const u = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(email);
  if (u) issueCode(u, email, "reset").catch(() => {}); // tidak ditunggu, agar waktu respons sama untuk email terdaftar dan tidak
  s.json({ ok: true, wait: 60 });
});
app.post("/api/forgot/reset", (q, s) => {
  if (!mailConfigured) return s.status(503).json({ error: NO_MAIL });
  const email = String(q.body.email || "").trim().toLowerCase(), p = String(q.body.password || "");
  if (p.length < 6) return s.status(400).json({ error: "Kata sandi baru minimal 6 karakter." });
  const u = db.prepare("SELECT * FROM users WHERE lower(email) = ?").get(email);
  const err = u ? checkCode(u, q.body.code, "reset") : "Kode salah atau sudah kedaluwarsa.";
  if (err) return s.status(400).json({ error: err });
  db.prepare("UPDATE users SET password_hash = ?, has_password = 1 WHERE id = ?").run(bcrypt.hashSync(p, 10), u.id);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(u.id);   // semua perangkat keluar
  db.prepare("DELETE FROM email_codes WHERE user_id = ?").run(u.id);
  for (const k of [...hits.keys()]) if (k.startsWith("login:" + email + "|") || k.startsWith("login:" + u.username + "|")) hits.delete(k);
  s.json({ ok: true });
});
app.post("/api/login", async (q, s) => {
  const id = String(q.body.id || "").trim().toLowerCase();
  const ak = "login:" + id + "|" + q.ip, ik = "loginip:" + q.ip;
  const m = Math.max(blocked(ak, 5, 15 * 60000), blocked(ik, 20, 15 * 60000));
  if (m) return s.status(429).json({ error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${m} menit.` });
  const r = id && db.prepare("SELECT * FROM users WHERE lower(email) = ? OR username = ?").get(id, id);
  if (!r || !r.has_password || !bcrypt.compareSync(String(q.body.password || ""), r.password_hash)) {
    hit(ak); hit(ik);
    return s.status(401).json({ error: "Email, nama pengguna, atau kata sandi salah. Periksa lalu coba lagi." });
  }
  hits.delete(ak);
  if (r.status === "pending") return s.status(403).json({ error: "Akun Anda masih menunggu persetujuan admin. Coba masuk kembali setelah disetujui.", pending: true, email: r.email });
  if (r.status === "rejected") return s.status(403).json({ error: "Pendaftaran Anda ditolak oleh admin. Hubungi admin untuk informasi lebih lanjut." });
  startSession(s, r.id); s.json(pub(r));
});
app.get("/api/config", (q, s) => s.json({ allowRegister: ALLOW_REGISTER, mailConfigured }));
app.post("/api/logout", (q, s) => {
  const t = cookies(q).sid; if (t) db.prepare("DELETE FROM sessions WHERE token = ?").run(t);
  s.clearCookie("sid"); s.json({});
});
app.use("/api", auth);
app.get("/api/me", (q, s) => s.json(pub(q.user)));
app.get("/api/directory", (q, s) => s.json(db.prepare("SELECT id, username, display_name FROM users ORDER BY username").all().map(u => ({ id: String(u.id), username: u.username, name: u.display_name || u.username }))));

/* ---------- akun sendiri ---------- */
// Admin 1 (role "admin") = penuh; Admin 2 (role "admin2") = terbatas: mengelola surat, tidak bisa mengubah akun orang atau menerima pendaftaran
const isStaff = u => u.role === "admin" || u.role === "admin2";
const admin = (q, s, n) => q.user.role === "admin" ? n() : s.status(403).json({ error: "Hanya Admin 1 (admin utama) yang dapat melakukan ini." });
const staff = (q, s, n) => isStaff(q.user) ? n() : s.status(403).json({ error: "Hanya admin yang dapat melakukan ini." });
const roleOf = v => ["admin", "admin2"].includes(v) ? v : "user";
app.put("/api/account", (q, s) => {
  db.prepare("UPDATE users SET display_name = ? WHERE id = ?").run(String(q.body.name || "").trim().slice(0, 60), q.user.id);
  s.json(pub(userById(q.user.id)));
});
// Ganti atau tambah email: kode dikirim ke email baru, baru berlaku setelah diverifikasi
app.post("/api/account/email", (q, s) => {
  const email = String(q.body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) return s.status(400).json({ error: "Format email tidak valid." });
  if (q.user.has_password && !bcrypt.compareSync(String(q.body.password || ""), q.user.password_hash)) return s.status(403).json({ error: "Kata sandi salah." });
  if (db.prepare("SELECT 1 FROM users WHERE lower(email) = ? AND id <> ?").get(email, q.user.id)) return s.status(409).json({ error: "Email sudah dipakai akun lain." });
  db.prepare("UPDATE users SET email = ?, email_verified = 1 WHERE id = ?").run(email, q.user.id);
  s.json(pub(userById(q.user.id)));
});
app.post("/api/account/password", (q, s) => {
  const next = String(q.body.next || "");
  if (next.length < 6) return s.status(400).json({ error: "Kata sandi baru minimal 6 karakter." });
  if (q.user.has_password && !bcrypt.compareSync(String(q.body.current || ""), q.user.password_hash)) return s.status(403).json({ error: "Kata sandi saat ini salah." });
  db.prepare("UPDATE users SET password_hash = ?, has_password = 1 WHERE id = ?").run(bcrypt.hashSync(next, 10), q.user.id);
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND token <> ?").run(q.user.id, q.token);
  s.json(pub(userById(q.user.id)));
});

/* ---------- kelola pengguna (admin) ---------- */
const adminView = u => ({ ...pub(u), nik: u.nik || "", createdAt: u.created_at });
app.get("/api/users", admin, (q, s) => s.json(db.prepare("SELECT * FROM users ORDER BY id").all().map(u => ({ ...adminView(u), self: u.id === q.user.id }))));
app.get("/api/users/pending", admin, (q, s) => s.json(db.prepare("SELECT * FROM users WHERE status = 'pending' ORDER BY id").all().map(adminView)));
app.post("/api/users/:id/approve", admin, (q, s) => {
  const id = Number(q.params.id), u = userById(id);
  if (!u) return s.status(404).json({ error: "Pengguna tidak ditemukan." });
  if (u.status === "active") return s.status(400).json({ error: "Akun sudah aktif." });
  try { db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(id); }
  catch { return s.status(409).json({ error: "NIP atau NIK ini sudah dipakai akun lain." }); }
  notify(u.email, "Pendaftaran Korespondensi Tata Usaha Biro disetujui", "Pendaftaran Anda di Korespondensi Tata Usaha Biro sudah disetujui admin. Silakan masuk dengan email dan kata sandi Anda.");
  s.json({});
});
app.post("/api/users/:id/reject", admin, (q, s) => {
  const id = Number(q.params.id), u = userById(id);
  if (!u) return s.status(404).json({ error: "Pengguna tidak ditemukan." });
  if (u.status !== "pending") return s.status(400).json({ error: "Hanya pendaftaran yang menunggu yang bisa ditolak." });
  db.prepare("UPDATE users SET status = 'rejected' WHERE id = ?").run(id);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
  notify(u.email, "Pendaftaran Korespondensi Tata Usaha Biro ditolak", "Maaf, pendaftaran Anda di Korespondensi Tata Usaha Biro tidak disetujui admin. Hubungi admin bila Anda merasa ini keliru.");
  s.json({});
});
app.post("/api/users", admin, (q, s) => {
  const u = String(q.body.username || "").trim().toLowerCase(), p = String(q.body.password || ""), role = roleOf(q.body.role);
  const email = String(q.body.email || "").trim().toLowerCase();
  if (!USER_RE.test(u) || p.length < 6) return s.status(400).json({ error: USER_MSG });
  if (email && !EMAIL_RE.test(email)) return s.status(400).json({ error: "Format email tidak valid." });
  if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(u)) return s.status(409).json({ error: "Nama pengguna sudah dipakai. Pilih nama lain." });
  if (email && db.prepare("SELECT 1 FROM users WHERE lower(email) = ?").get(email)) return s.status(409).json({ error: "Email sudah dipakai akun lain." });
  const id = db.prepare("INSERT INTO users(username,password_hash,role,email) VALUES(?,?,?,?)").run(u, bcrypt.hashSync(p, 10), role, email || null).lastInsertRowid;
  s.json(pub(userById(id)));
});
app.put("/api/users/:id", admin, (q, s) => {
  const id = Number(q.params.id), role = roleOf(q.body.role);
  if (!userById(id)) return s.status(404).json({ error: "Pengguna tidak ditemukan." });
  if (id === q.user.id) return s.status(400).json({ error: "Anda tidak dapat mengubah peran akun sendiri." });
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id); s.json({});
});
app.post("/api/users/:id/password", admin, (q, s) => {
  const id = Number(q.params.id), p = String(q.body.password || "");
  if (p.length < 6) return s.status(400).json({ error: "Kata sandi minimal 6 karakter." });
  if (!userById(id)) return s.status(404).json({ error: "Pengguna tidak ditemukan." });
  db.prepare("UPDATE users SET password_hash = ?, has_password = 1 WHERE id = ?").run(bcrypt.hashSync(p, 10), id);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id); s.json({});
});
const rmUser = db.transaction(id => {
  for (const [t, c] of [["letters", "created_by"], ["attachments", "uploaded_by"], ["receipts", "recorded_by"]]) db.prepare(`UPDATE ${t} SET ${c} = NULL WHERE ${c} = ?`).run(id);
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
});
app.delete("/api/users/:id", admin, (q, s) => {
  const id = Number(q.params.id);
  if (id === q.user.id) return s.status(400).json({ error: "Anda tidak dapat menghapus akun sendiri." });
  if (!userById(id)) return s.status(404).json({ error: "Pengguna tidak ditemukan." });
  rmUser(id); s.json({});
});

/* ---------- folder ---------- */
app.get("/api/folders", (q, s) => {
  const n = {};
  for (const r of db.prepare("SELECT folder_id f, substr(tgl,1,4) y, COUNT(*) c FROM letters GROUP BY 1,2").all()) (n[r.f] ||= {})[r.y] = r.c;
  s.json(db.prepare("SELECT id, name, code FROM folders ORDER BY id").all().map(f => ({ ...f, id: String(f.id), n: n[f.id] || {} })));
});

app.delete("/api/folders/:id", admin, (q, s) => {
  const id = Number(q.params.id);
  const fo = db.prepare("SELECT code FROM folders WHERE id = ?").get(id);
  if (!fo) return s.status(404).json({ error: "Folder tidak ditemukan." });
  if (JENIS[fo.code]) return s.status(400).json({ error: "Folder jenis surat bersifat tetap dan tidak dapat dihapus." });
  const n = db.prepare("SELECT COUNT(*) c FROM letters WHERE folder_id = ?").get(id).c;
  if (n) return s.status(409).json({ error: `Folder masih berisi ${n} surat. Pindahkan atau hapus suratnya dulu.` });
  db.prepare("DELETE FROM folders WHERE id = ?").run(id); s.json({});
});

/* ---------- surat ---------- */
// ---------- jenis dan penomoran surat ----------
const JENIS = { ST: "Surat Tugas", ND: "Nota Dinas", SD: "Surat Dinas", UND: "Undangan", PERNYA: "Surat Pernyataan", KET: "Surat Keterangan", BA: "Berita Acara", IZIN: "Surat Ijin atau Cuti", KEP: "Keputusan", PGT: "Pengantar", PRIN: "Surat Perintah", SPR: "Surat Peringatan", KPA: "Kuasa Pengguna Anggaran", PPK: "Pejabat Pembuat Komitmen" };
const QUOTA = 50, MAXNO = 99999; // maksimal 50 nomor per jenis per bulan; nomor urut 5 digit
const ROM = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
// Format nomor: TU.04/136/SJ-DAG.5/ST/01/2025 (klasifikasi / nomor / unit kerja / jenis / bulan / tahun)
const NO_PREFIX = process.env.NOMOR_PREFIX || "TU.04", NO_UNIT = process.env.NOMOR_UNIT || "SJ-DAG.5", NO_DIGITS = Number(process.env.NOMOR_DIGITS) || 0;
const fmtN = n => NO_DIGITS ? String(n).padStart(NO_DIGITS, "0") : String(n);
// Jenis tanpa kode sendiri memakai ST, sehingga berbagi nomor urut dan kuota dengan Surat Tugas
const NOCODE = ["IZIN", "KEP", "PGT", "PRIN", "SPR", "KPA", "PPK"];
const kode = j => NOCODE.includes(j) ? "ST" : j;
const grup = j => kode(j) === "ST" ? ["ST", ...NOCODE] : [j];
const inGrup = j => "jenis IN (" + grup(j).map(x => `'${x}'`).join(",") + ")"; // nilai dari daftar tetap
const fmtNo = (j, n, tgl, klas, kj) => `${klas || NO_PREFIX}/${fmtN(n)}/${NO_UNIT}/${kj || kode(j)}/${tgl.slice(5, 7)}/${tgl.slice(0, 4)}`;
const usedInMonth = (j, tgl, except = 0) => db.prepare("SELECT COUNT(*) c FROM letters WHERE " + inGrup(j) + " AND substr(tgl, 1, 7) = ? AND id <> ?").get(tgl.slice(0, 7), except).c;
// Nomor berikutnya = nomor tertinggi pada tahun itu + 1: lanjut terus lintas bulan dan setelah 50, tetapi kembali ke 00001 tiap tahun baru
const nextNo = (j, th) => db.prepare("SELECT COALESCE(MAX(no_urut), 0) + 1 n FROM letters WHERE " + inGrup(j) + " AND substr(tgl, 1, 4) = ?").get(th).n;
// Bagian kedua nomor (mis. 136 pada TU.04/136/SJ-DAG.5/ST/01/2025) dibaca sebagai nomor urut bila berupa angka 1-5 digit
const parseNo = t => { const g = String(t).split("/"); return g.length >= 2 && /^\d{1,5}$/.test(g[1].trim()) ? Number(g[1].trim()) : null; };
function numbering(d, ex) {
  const m = Number(d.tgl.slice(5, 7));
  if (m < 1 || m > 12) return { error: "Tanggal surat tidak valid.", status: 400 };
  const th = d.tgl.slice(0, 4), same = ex && ex.jenis === d.jenis && ex.tgl.slice(0, 4) === th;
  let no, nomor; const manual = 0;
  if (!/^[A-Za-z0-9.\-]{1,30}$/.test(d.klas)) return { error: "Kode klasifikasi hanya boleh huruf, angka, titik, dan strip (maksimal 30).", status: 400 };
  if (d.kode && !/^[A-Za-z0-9.\-]{1,30}$/.test(d.kode)) return { error: "Kode jenis hanya boleh huruf, angka, titik, dan strip (maksimal 30).", status: 400 };
  if (!d.kode && ex && ex.jenis === d.jenis) d.kode = ex.kode || ""; // kode manual dipertahankan selama jenisnya sama
  if (d.urut && !(/^\d{1,5}$/.test(d.urut) && Number(d.urut) > 0)) return { error: "Nomor surat harus berupa angka 1 sampai 99999.", status: 400 };
  // Edit tanpa mengubah jenis, bulan, klasifikasi, dan nomor: teks nomor lama dipertahankan
  if (ex && ex.jenis === d.jenis && ex.tgl.slice(0, 7) === d.tgl.slice(0, 7) && d.klas === (ex.klas || ex.nomor.split("/")[0]) && (!d.urut || Number(d.urut) === ex.no_urut) && (!d.kode || d.kode === (ex.kode || ex.nomor.split("/")[3])))
    return { no: ex.no_urut, nomor: ex.nomor, manual: ex.nomor_manual };
  no = d.urut ? Number(d.urut) : same && ex.no_urut ? ex.no_urut : nextNo(d.jenis, th);
  if (no > MAXNO) return { error: "Nomor urut sudah mencapai 99999 untuk jenis surat ini di tahun " + th + ".", status: 409 };
  nomor = fmtNo(d.jenis, no, d.tgl, d.klas, d.kode);
  if (db.prepare("SELECT 1 FROM letters WHERE lower(nomor) = lower(?) AND id <> ?").get(nomor, ex ? ex.id : 0))
    return { error: `Nomor surat ${nomor} sudah dipakai surat lain.`, status: 409 };
  const sameBucket = same && ex.tgl.slice(0, 7) === d.tgl.slice(0, 7);
  if (!sameBucket && usedInMonth(d.jenis, d.tgl, ex ? ex.id : 0) >= QUOTA)
    return { error: `Kuota nomor ${JENIS[d.jenis]} bulan ${BULAN[m - 1]} ${d.tgl.slice(0, 4)} sudah habis (maksimal ${QUOTA} per bulan).`, status: 409 };
  return { no, nomor, manual };
}
// Samakan format nomor semua surat berjenis dengan format saat ini (termasuk data dari versi lama)
db.transaction(() => {
  const up = db.prepare("UPDATE letters SET nomor = ? WHERE id = ? AND nomor <> ?");
  for (const r of db.prepare("SELECT id, jenis, no_urut, tgl, klas, kode FROM letters WHERE jenis IS NOT NULL AND no_urut IS NOT NULL AND nomor_manual = 0").all()) {
    const n = fmtNo(r.jenis, r.no_urut, r.tgl, r.klas, r.kode);
    try { up.run(n, r.id, n); } catch { /* bentrok dengan nomor lain: biarkan */ }
  }
})();
const SEL = `SELECT l.id, l.folder_id f, l.nomor, l.perihal, l.pengirim, l.tgl, l.catatan cat, l.created_by cb, l.is_public pub, l.jenis jenis, l.no_urut nou, l.nomor_manual nmn, l.klas, l.kode, l.tujuan,
  a.original_name an, a.size asz, a.mime am, r.receiver penerima, r.received_at diterima
  FROM letters l LEFT JOIN attachments a ON a.letter_id = l.id LEFT JOIN receipts r ON r.letter_id = l.id`;
const shape = (r, u, to) => ({ id: String(r.id), f: String(r.f), nomor: r.nomor, perihal: r.perihal, pengirim: r.pengirim, tgl: r.tgl, cat: r.cat || "",
  lamp: r.an ? { name: r.an, size: r.asz, mime: r.am } : null, jenis: r.jenis || "", no: r.nou || null, manual: !!r.nmn, klas: r.klas || r.nomor.split("/")[0], tujuan: r.tujuan || "", kode: r.kode || r.nomor.split("/")[3] || "", pub: !!r.pub, to: to || [], can: isStaff(u) || r.cb === u.id, ttd: !!r.diterima, penerima: r.penerima, diterima: r.diterima });
const one = (id, u) => shape(db.prepare(SEL + " WHERE l.id = ?").get(id), u, recs()[id]);
// Surat terlihat oleh: admin, pembuat, pengguna tujuan, atau semua pengguna bila is_public = 1
const VIS = "(? IN ('admin', 'admin2') OR l.is_public = 1 OR l.created_by = ? OR EXISTS (SELECT 1 FROM letter_recipients x WHERE x.letter_id = l.id AND x.user_id = ?))";
const canSee = (id, u) => !!db.prepare("SELECT 1 FROM letters l WHERE l.id = ? AND " + VIS).get(id, u.role, u.id, u.id);
const recs = () => {
  const m = {};
  for (const r of db.prepare("SELECT x.letter_id lid, u.id uid, u.username, u.display_name dn FROM letter_recipients x JOIN users u ON u.id = x.user_id ORDER BY u.username").all())
    (m[r.lid] ||= []).push({ id: String(r.uid), name: r.dn || r.username });
  return m;
};
const drop = f => f && fs.rm(f.path, () => {});
// jenis surat mengikuti folder yang dipilih
const clean = b => ({ f: Number(b.f), jenis: (db.prepare("SELECT code FROM folders WHERE id = ?").get(Number(b.f)) || {}).code || "", klas: String(b.klas || "").trim() || NO_PREFIX, urut: String(b.urut || "").trim(), kode: String(b.kode || "").trim(), tujuan: String(b.tujuan || "").trim().slice(0, 200), perihal: String(b.perihal || "").trim(), pengirim: String(b.pengirim || "").trim(), tgl: String(b.tgl || ""), cat: String(b.cat || "").trim(), });
const invalid = d => !JENIS[d.jenis] ? "Pilih jenis surat." : (!d.perihal || !d.pengirim || !/^\d{4}-\d{2}-\d{2}$/.test(d.tgl)) ? "Data surat belum lengkap." : !d.tujuan ? "Isi tujuan surat." : null;
function rmFile(id) {
  const a = db.prepare("SELECT stored_name FROM attachments WHERE letter_id = ?").get(id);
  if (a) { fs.rm(path.join(UP, a.stored_name), () => {}); db.prepare("DELETE FROM attachments WHERE letter_id = ?").run(id); }
}
function attach(id, f, uid) {
  rmFile(id);
  db.prepare("INSERT INTO attachments(letter_id,original_name,stored_name,mime,size,uploaded_by) VALUES(?,?,?,?,?,?)")
    .run(id, Buffer.from(f.originalname, "latin1").toString("utf8").slice(0, 200), f.filename, f.mimetype, f.size, uid);
}
const dupe = (e, s) => e.code === "SQLITE_CONSTRAINT_UNIQUE" ? s.status(409).json({ error: "Nomor surat ini sudah dipakai surat lain. Gunakan nomor lain." }) : s.status(500).json({ error: "Terjadi kesalahan di server." });

app.get("/api/numbering", (q, s) => {
  const j = String(q.query.jenis || ""), tgl = String(q.query.tgl || "");
  if (!JENIS[j] || !/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(tgl)) return s.status(400).json({ error: "Jenis atau tanggal tidak valid." });
  const exId = Number(q.query.except) || 0;
  let ex = exId ? db.prepare("SELECT * FROM letters WHERE id = ?").get(exId) : null;
  if (ex && !isStaff(q.user) && ex.created_by !== q.user.id) ex = null;
  const same = ex && ex.jenis === j && ex.tgl.slice(0, 4) === tgl.slice(0, 4) && ex.no_urut;
  const n = same ? ex.no_urut : nextNo(j, tgl.slice(0, 4));
  s.json({ next: n <= MAXNO ? n : null, nomor: n <= MAXNO ? fmtNo(j, n, tgl) : null, used: usedInMonth(j, tgl, ex ? ex.id : 0), limit: QUOTA });
});
app.get("/api/letters", (q, s) => {
  const m = recs();
  s.json(db.prepare(SEL + " WHERE " + VIS + " ORDER BY l.tgl DESC, l.id DESC").all(q.user.role, q.user.id, q.user.id).map(r => shape(r, q.user, m[r.id])));
});
app.post("/api/letters", up, (q, s) => {
  const d = clean(q.body), bad = invalid(d) || (!q.file ? "Lampiran PDF wajib diunggah." : null);
  if (bad) { drop(q.file); return s.status(400).json({ error: bad }); }
  const nm = numbering(d, null);
  if (nm.error) { drop(q.file); return s.status(nm.status).json({ error: nm.error }); }
  try {
    const id = db.prepare("INSERT INTO letters(folder_id,nomor,nomor_manual,jenis,no_urut,perihal,pengirim,tgl,catatan,created_by,klas,tujuan,kode) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run(d.f, nm.nomor, nm.manual, d.jenis, nm.no, d.perihal, d.pengirim, d.tgl, d.cat, q.user.id, d.klas, d.tujuan, d.kode || null).lastInsertRowid;
    if (q.file) attach(id, q.file, q.user.id);
    s.json(one(id, q.user));
  } catch (e) { drop(q.file); dupe(e, s); }
});
app.put("/api/letters/:id", up, (q, s) => {
  const d = clean(q.body), bad = invalid(d), id = Number(q.params.id);
  if (bad || !db.prepare("SELECT 1 FROM letters WHERE id = ?").get(id)) { drop(q.file); return s.status(400).json({ error: bad || "Surat tidak ditemukan." }); }
  const own = db.prepare("SELECT * FROM letters WHERE id = ?").get(id);
  if (!isStaff(q.user) && own.created_by !== q.user.id) { drop(q.file); return s.status(403).json({ error: "Hanya admin atau pembuat surat yang dapat mengubahnya." }); }
  const nm = numbering(d, own);
  if (nm.error) { drop(q.file); return s.status(nm.status).json({ error: nm.error }); }
  try {
    db.prepare("UPDATE letters SET folder_id=?, nomor=?, nomor_manual=?, jenis=?, no_urut=?, perihal=?, pengirim=?, tgl=?, catatan=?, klas=?, tujuan=?, kode=? WHERE id=?").run(d.f, nm.nomor, nm.manual, d.jenis, nm.no, d.perihal, d.pengirim, d.tgl, d.cat, d.klas, d.tujuan, d.kode || null, id);
    if (q.file) attach(id, q.file, q.user.id);
    s.json(one(id, q.user));
  } catch (e) { drop(q.file); dupe(e, s); }
});
app.delete("/api/letters/:id", (q, s) => {
  const id = Number(q.params.id), r = db.prepare("SELECT created_by FROM letters WHERE id = ?").get(id);
  if (!r) return s.json({});
  if (!isStaff(q.user) && r.created_by !== q.user.id) return s.status(403).json({ error: "Hanya admin atau pembuat surat yang dapat menghapusnya." });
  rmFile(id); db.prepare("DELETE FROM letters WHERE id = ?").run(id); s.json({});
});

/* ---------- tanda terima & file ---------- */
app.post("/api/letters/:id/receipt", (q, s) => {
  const name = String(q.body.name || "").trim().slice(0, 60), m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(q.body.signature || ""));
  const png = m && Buffer.from(m[1], "base64");
  if (!name || !png || png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) return s.status(400).json({ error: "Nama penerima dan tanda tangan wajib diisi." });
  if (png.length > 500000) return s.status(400).json({ error: "Gambar tanda tangan terlalu besar. Gunakan gambar yang lebih sederhana." });
  if (!canSee(q.params.id, q.user)) return s.status(404).json({ error: "Surat tidak ditemukan." });
  try {
    db.prepare("INSERT INTO receipts(letter_id,receiver,signature,received_at,recorded_by) VALUES(?,?,?,?,?)").run(q.params.id, name, png, new Date().toISOString(), q.user.id);
    s.json(one(q.params.id, q.user));
  } catch { s.status(409).json({ error: "Surat ini sudah ditandatangani." }); }
});
app.get("/api/letters/:id/signature", (q, s) => {
  if (!canSee(q.params.id, q.user)) return s.sendStatus(404);
  const r = db.prepare("SELECT signature FROM receipts WHERE letter_id = ?").get(q.params.id);
  r ? s.type("png").send(r.signature) : s.sendStatus(404);
});
app.get("/api/letters/:id/file", (q, s) => {
  if (!canSee(q.params.id, q.user)) return s.sendStatus(404);
  const a = db.prepare("SELECT * FROM attachments WHERE letter_id = ?").get(q.params.id);
  if (!a) return s.sendStatus(404);
  s.type(a.mime);
  s.set("Content-Disposition", `${q.query.dl ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.original_name)}`);
  fs.createReadStream(path.join(UP, a.stored_name)).pipe(s);
});

app.use(express.static(path.join(__dirname, "..", "public")));
app.listen(PORT, () => {
  console.log(`Korespondensi Tata Usaha Biro berjalan di http://localhost:${PORT}`);
  const mail = require("./mail");
  if (!mail.mailConfigured) return console.log("Email: belum diatur (opsional). Lupa kata sandi dinonaktifkan dan email pemberitahuan tidak terkirim. Lihat README bagian Email.");
  console.log(`Email: memakai SMTP ${mail.settings.host}:${mail.settings.port}, pengirim ${mail.from || "(MAIL_FROM belum diisi)"}`);
  mail.transport.verify().then(() => console.log("Email: koneksi dan login ke server email berhasil."))
    .catch(e => console.warn("Email: PERINGATAN, belum bisa terhubung ke server email: " + e.message + (mail.explain(e) ? "\n       " + mail.explain(e) : "") + "\n       Jalankan: npm run test-email -- alamat@contoh.id"));
});
