const nodemailer = require("nodemailer");
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE, MAIL_FROM } = process.env;

const mailConfigured = !!SMTP_HOST;
const port = Number(SMTP_PORT || 587);
const secure = SMTP_SECURE === "true" || port === 465;
const from = MAIL_FROM || SMTP_USER;
const settings = { host: SMTP_HOST, port, secure, user: SMTP_USER };
const transport = mailConfigured ? nodemailer.createTransport({
  host: SMTP_HOST, port, secure,
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
}) : null;

// Petunjuk singkat untuk kesalahan SMTP yang paling umum
function explain(e) {
  const c = e.code || "", r = e.responseCode, m = e.message || "";
  if (c === "EAUTH" || r === 535 || r === 534) return "Login ke server email ditolak. Periksa SMTP_USER dan SMTP_PASS. Untuk Gmail gunakan Sandi Aplikasi 16 karakter, bukan kata sandi akun.";
  if (c === "ECONNREFUSED" || /ECONNREFUSED/.test(m)) return "Koneksi ditolak. Periksa SMTP_HOST dan SMTP_PORT.";
  if (c === "ENOTFOUND" || c === "EDNS" || /ENOTFOUND/.test(m)) return "Alamat server tidak ditemukan. Periksa penulisan SMTP_HOST dan koneksi internet.";
  if (c === "ETIMEDOUT" || /timed? ?out/i.test(m)) return "Server email tidak menjawab. Periksa SMTP_HOST, SMTP_PORT, koneksi internet, atau apakah jaringan kantor memblokir port email.";
  if (c === "ESOCKET" || /wrong version number|ssl|tls/i.test(m)) return "Gagal membuat sambungan aman. Coba port 587 dengan SMTP_SECURE=false, atau port 465 dengan SMTP_SECURE=true.";
  if (c === "EENVELOPE" || r === 550 || r === 553) return "Alamat pengirim atau tujuan ditolak server. Pastikan MAIL_FROM memakai alamat yang boleh dipakai akun SMTP ini.";
  return "";
}

async function sendCode(to, code, purpose = "verify") {
  const reset = purpose === "reset";
  // Tanpa SMTP (mode pengembangan): kode dicetak di terminal server.
  if (!transport) { console.log(`[EMAIL-DEV] Kode ${reset ? "reset kata sandi" : "verifikasi"} untuk ${to}: ${code}`); return; }
  const note = reset
    ? "Gunakan kode ini untuk mengatur ulang kata sandi Korespondensi Tata Usaha Biro. Jika Anda tidak memintanya, abaikan email ini dan kata sandi Anda tidak berubah."
    : "Jika Anda tidak merasa mendaftar atau mengubah email di Korespondensi Tata Usaha Biro, abaikan email ini.";
  await transport.sendMail({
    from,
    to,
    subject: `${reset ? "Kode reset kata sandi" : "Kode verifikasi"} Korespondensi Tata Usaha Biro: ${code}`,
    text: `Kode Anda: ${code}\n\nKode berlaku 15 menit. ${note}`,
    html: `<p>Kode Anda:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>Kode berlaku 15 menit. ${note}</p>`,
  });
}

// Pemberitahuan biasa (mis. pendaftaran disetujui atau ditolak)
async function sendNotice(to, subject, text) {
  if (!transport) { console.log(`[EMAIL-DEV] Pemberitahuan ke ${to} — ${subject}`); return; }
  await transport.sendMail({ from, to, subject, text });
}
module.exports = { sendCode, sendNotice, mailConfigured, transport, settings, from, explain };
