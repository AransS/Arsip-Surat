// Tes pengaturan email: npm run test-email -- alamat-tujuan@contoh.id
require("dotenv").config({ quiet: true });
const m = require("./mail");

(async () => {
  console.log("Tes pengaturan email Korespondensi Tata Usaha Biro\n");
  if (!m.mailConfigured) {
    console.log("SMTP belum diatur. Buat file .env (salin dari .env.example) lalu isi SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, dan MAIL_FROM.");
    console.log("Email bersifat opsional: tanpa email, aplikasi tetap berjalan, tetapi Lupa kata sandi dinonaktifkan dan email pemberitahuan tidak terkirim.");
    process.exit(1);
  }
  const to = process.argv[2] || m.from;
  console.log(` Server   : ${m.settings.host}:${m.settings.port} (${m.settings.secure ? "SSL" : "STARTTLS bila tersedia"})`);
  console.log(` Akun     : ${m.settings.user || "(tanpa login)"}`);
  console.log(` Pengirim : ${m.from || "(belum diisi)"}`);
  console.log(` Tujuan   : ${to || "(belum diisi)"}\n`);
  if (!to) { console.log("Tulis alamat tujuan: npm run test-email -- alamat@contoh.id"); process.exit(1); }
  try { await m.transport.verify(); console.log("1) Koneksi dan login ke server email: BERHASIL"); }
  catch (e) { console.log("1) Koneksi dan login ke server email: GAGAL\n   " + e.message + (m.explain(e) ? "\n   Saran: " + m.explain(e) : "")); process.exit(1); }
  try {
    await m.sendNotice(to, "Tes email Korespondensi Tata Usaha Biro", "Jika Anda menerima email ini, pengaturan email Korespondensi Tata Usaha Biro sudah benar.");
    console.log("2) Email tes terkirim ke " + to + ": BERHASIL\n\nPeriksa kotak masuk (dan folder spam). Pengaturan email siap dipakai (Lupa kata sandi dan email pemberitahuan).");
  } catch (e) { console.log("2) Mengirim email tes: GAGAL\n   " + e.message + (m.explain(e) ? "\n   Saran: " + m.explain(e) : "")); process.exit(1); }
})();
