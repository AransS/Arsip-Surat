const $=s=>document.querySelector(s),K="arsipsurat.v1",S="arsipsurat.me";
const ROM=["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=d=>new Date(d).toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"});
const uid=()=>Math.random().toString(36).slice(2,9);
const today=()=>new Date().toISOString().slice(0,10);
const nomor=(code,n,d)=>{d=new Date(d);return String(n).padStart(3,"0")+"/"+code+"/"+ROM[d.getMonth()]+"/"+d.getFullYear()};
let db,me=null,cur="all",reg=false,view="arsip",cfg={};

const isStaff=u=>u.role==="admin"||u.role==="admin2",RN={admin:"Admin 1 (penuh)",admin2:"Admin 2 (terbatas)",user:"Pengguna"};
async function api(url,opt={}){
 const o={method:opt.method||"GET",credentials:"same-origin",headers:{}};
 if(opt.json){o.body=JSON.stringify(opt.json);o.headers["Content-Type"]="application/json"}
 if(opt.form)o.body=opt.form;
 let r;try{r=await fetch(url,o)}catch(e){throw new Error("Tidak dapat terhubung ke server. Pastikan server berjalan.")}
 const d=await r.json().catch(()=>({}));
 if(!r.ok){if(r.status===401&&me){me=null;show()}{const x=new Error(d.error||"Terjadi kesalahan.");x.data=d;throw x}}
 return d;
}
async function refresh(){const[f,l,d,pd]=await Promise.all([api("/api/folders"),api("/api/letters"),api("/api/directory"),me.role==="admin"?api("/api/users/pending"):[]]);db={folders:f,letters:l,dir:d,pending:pd};$("#tadm").textContent="Pengguna"+(pd.length?" ("+pd.length+")":"")}
function toast(m){const t=$("#toast");t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,2600)}

/* login */
function mode(r){reg=r;$("#lt").textContent=r?"Daftar":"Masuk";$("#ls").textContent=r?"Pendaftaran diperiksa dan disetujui admin.":"Gunakan akun arsip Anda.";$("#lb").textContent=r?"Kirim pendaftaran":"Masuk";$("#lm").textContent=r?"Sudah punya akun?":"Belum punya akun?";$("#lsw").textContent=r?"Masuk":"Daftar";$("#llu").textContent=r?"Email":"Email atau nama pengguna";$("#lu").type=r?"email":"text";$("#lnw").hidden=!r;$("#lnp").hidden=$("#lnk").hidden=!r;["ln","lnip","lnik"].forEach(i=>$("#"+i).required=r);$("#lfg").parentElement.hidden=r;$("#le").textContent=""}
$("#lsw").onclick=()=>mode(!reg);
$("#lf").onsubmit=async e=>{
 e.preventDefault();
 const er=m=>$("#le").textContent=m;er("");
 try{
  const r=await api(reg?"/api/register":"/api/login",{method:"POST",json:reg?{email:$("#lu").value,password:$("#lp").value,name:$("#ln").value,nip:$("#lnip").value,nik:$("#lnik").value}:{id:$("#lu").value,password:$("#lp").value}});
  if(r.pending)return pendingView(r);
  me=r;view="arsip";await refresh();$("#lf").reset();show();
 }catch(x){if(x.data&&x.data.pending)return pendingView(x.data);er(x.message)}
};
$("#out").onclick=async()=>{try{await api("/api/logout",{method:"POST"})}catch(x){}me=null;view="arsip";show()};
function show(){$("#login").hidden=!!me;$("#app").hidden=!me;$("#mnav").hidden=!me;if(me){$("#who").textContent=me.name||me.username;$("#tadm").hidden=me.role!=="admin";go(view==="admin"&&me.role!=="admin"?"arsip":view)}}

/* list */
function render(){
 const cf=db.folders.find(x=>x.id===cur);$("#delf").hidden=!(me.role==="admin"&&cf&&!JENIS[cf.code]);$("#delf").textContent="Hapus folder";
 const cnt=id=>db.letters.filter(l=>id==="all"||l.f===id).length;
 $("#folders").innerHTML=[{id:"all",name:"Semua surat",code:""},...db.folders].map(f=>
  `<button class="fo${cur===f.id?" on":""}" data-f="${f.id}"><span>${esc(f.name)}${f.code&&!NOCODE.includes(f.code)?`<small>${esc(f.code)}</small>`:""}</span><b>${cnt(f.id)}</b></button>`).join("");
 const q=$("#q").value.toLowerCase(),st=$("#st").value;
 const list=db.letters.filter(l=>(cur==="all"||l.f===cur)&&(!st||(st==="y")===!!l.ttd)&&(l.nomor+l.perihal+l.pengirim).toLowerCase().includes(q))
  .sort((a,b)=>b.tgl.localeCompare(a.tgl)||b.nomor.localeCompare(a.nomor));
 $("#rows").innerHTML=list.map(l=>`<tr tabindex="0" data-id="${l.id}"><td class="no">${esc(l.nomor)}</td><td>${esc(l.perihal)}<span class="sub2">dari ${esc(l.pengirim)}</span></td><td>${l.jenis?JENIS[l.jenis]:"-"}</td><td>${fmt(l.tgl)}</td><td><span class="pill ${l.ttd?"ok":"wn"}">${l.ttd?"Diterima":"Belum diterima"}</span></td></tr>`).join("");
 $("#cards").innerHTML=list.map(l=>`<button class="card${l.ttd?" ok":""}" data-id="${l.id}"><span class="no">${esc(l.nomor)}</span><strong>${esc(l.perihal)}</strong><span class="sub2">${l.jenis?JENIS[l.jenis]:"Tanpa jenis"}</span><span class="meta"><span>${esc(l.pengirim)}<br>${fmt(l.tgl)}</span><span class="pill ${l.ttd?"ok":"wn"}">${l.ttd?"Diterima":"Belum diterima"}</span></span></button>`).join("");
 const n=$("#none");n.hidden=list.length>0;
 n.textContent=db.letters.length?"Tidak ada surat yang cocok. Ubah kata kunci atau filter.":"Belum ada surat. Pilih Surat baru untuk menambahkan.";
}
$("#folders").onclick=e=>{
 const b=e.target.closest("[data-f]");if(b){cur=b.dataset.f;render()}
};
$("#q").oninput=$("#st").onchange=render;
$("#rows").onclick=e=>{const r=e.target.closest("tr");if(r)detail(r.dataset.id)};
$("#rows").onkeydown=e=>{if(e.key==="Enter"){const r=e.target.closest("tr");if(r)detail(r.dataset.id)}};
$("#new").onclick=()=>letterDlg();
$("#cards").onclick=e=>{const r=e.target.closest("[data-id]");if(r)detail(r.dataset.id)};
$("#mnew").onclick=()=>{go("arsip");letterDlg()};
$("#macc").onclick=()=>go("akun");
$("#mhome").onclick=()=>{go("arsip");cur="all";$("#q").value="";$("#st").value="";render();scrollTo({top:0,behavior:"smooth"})};

/* dialogs */
const dlg=$("#dlg");
function open(html){dlg.innerHTML=html;if(!dlg.open)dlg.showModal()}
dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
document.addEventListener("click",e=>{if(e.target.matches("[data-x]"))dlg.close()});

const JENIS = { ST: "Surat Tugas", ND: "Nota Dinas", SD: "Surat Dinas", UND: "Undangan", PERNYA: "Surat Pernyataan", KET: "Surat Keterangan", BA: "Berita Acara", IZIN: "Surat Ijin atau Cuti", KEP: "Keputusan", PGT: "Pengantar", PRIN: "Surat Perintah", SPR: "Surat Peringatan", KPA: "Kuasa Pengguna Anggaran", PPK: "Pejabat Pembuat Komitmen" };
const NOCODE=["IZIN", "KEP", "PGT", "PRIN", "SPR", "KPA", "PPK"];
const BLN=["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
function letterDlg(ed){
 const typed=db.folders.filter(f=>JENIS[f.code]),isT=id=>typed.some(f=>f.id===id);
 const fid=ed&&isT(ed.f)?ed.f:isT(cur)?cur:typed[0].id;
 open(`<form id="lf2"><h2>${ed?"Edit surat":"Surat baru"}</h2>
 <div class="two"><label>Folder (jenis surat)<select id="nf">${typed.map(f=>`<option value="${f.id}"${f.id===fid?" selected":""}>${esc(f.name)}</option>`).join("")}</select></label>
 <label>Tanggal surat<input id="nt" type="date" value="${ed?ed.tgl:today()}" required></label></div>
 <label>Kode klasifikasi<input id="nk2" maxlength="30" value="${esc(ed?ed.klas:"TU.04")}" autocomplete="off" required></label>
 <p class="hint" id="nh">Memuat kuota...</p>
 <label>Perihal<input id="np" value="${esc(ed&&ed.perihal)}" required></label>
 <label>Pengirim<input id="ns" value="${esc(ed&&ed.pengirim)}" required></label>
 <label>Ringkasan pokok<textarea id="nc">${esc(ed&&ed.cat)}</textarea></label>
 <label>Tujuan surat<input id="ntj" maxlength="200" value="${esc(ed?ed.tujuan||ed.to.map(t=>t.name).join(", "):"")}" required></label>
 <label>Lampiran (Wajib PDF, maks. 10 MB)<input id="na" type="file" accept="application/pdf"${ed?"":" required"}></label>${ed&&ed.lamp?`<p class="hint">Lampiran saat ini: ${esc(ed.lamp.name)}. Pilih file baru untuk menggantinya.</p>`:""}
 <p class="err" id="ne" role="alert"></p>
 <div class="row"><button type="button" class="ghost" data-x>Batal</button><button class="pri">Simpan surat</button></div></form>`);
 const jenisOf=()=>{const x=db.folders.find(f=>f.id===$("#nf").value);return x?x.code:""};
 const nh=$("#nh"),nk=$("#nk2");
 async function upd(){
  $("#ne").textContent="";
  const j=jenisOf(),t=$("#nt").value;
  if(!j||!t)return;
  try{
   const info=await api("/api/numbering?jenis="+j+"&tgl="+t+(ed?"&except="+ed.id:""));
   const left=info.limit-info.used;
   nh.textContent="Nomor surat muncul setelah disimpan. "+(left>0?"Sisa kuota "+BLN[+t.slice(5,7)-1]+" "+t.slice(0,4)+": "+left+" dari "+info.limit+".":"Kuota bulan ini sudah habis.");
   nh.classList.toggle("bad",left<=0);
  }catch(x){nh.textContent=x.message}
 }
 $("#nf").onchange=upd;
 $("#nt").onchange=upd;
 upd();
 $("#lf2").onsubmit=async e=>{
  e.preventDefault();
  const fd=new FormData();
  fd.append("f",$("#nf").value);fd.append("perihal",$("#np").value);fd.append("pengirim",$("#ns").value);fd.append("tgl",$("#nt").value);fd.append("cat",$("#nc").value);
  fd.append("tujuan",$("#ntj").value);fd.append("klas",nk.value.trim());
  const fl=$("#na").files[0];if(fl)fd.append("lamp",fl);
  try{
   const r=await api(ed?"/api/letters/"+ed.id:"/api/letters",{method:ed?"PUT":"POST",form:fd});
   await refresh();cur=r.f;render();nomorDlg(r,ed?"Perubahan disimpan":"Surat disimpan");
  }catch(x){$("#ne").textContent=x.message}
 };
}

// Tampilan setelah simpan: nomor surat, bisa disalin dan diubah
function nomorDlg(l,judul){
 open(`<form id="nof"><h2>${judul}</h2>
 <p class="hint">Nomor surat</p><p class="no" style="font-size:1.3rem;overflow-wrap:anywhere">${esc(l.nomor)}</p>
 <div class="row" style="justify-content:flex-start"><button type="button" class="pri" id="cp">Salin nomor</button></div>
 <div class="two"><label>Kode klasifikasi<input id="ek" maxlength="30" value="${esc(l.klas)}" required></label>
 <label>Nomor urut<input id="eu" inputmode="numeric" maxlength="5" value="${esc(l.no||"")}" required></label>
 <label>Kode jenis<input id="ej" maxlength="30" value="${esc(l.kode)}" required></label></div>
 <p class="err" id="er2" role="alert"></p>
 <div class="row"><button class="ghost">Simpan perubahan nomor</button><button type="button" class="ghost" data-x>Selesai</button></div></form>`);
 $("#cp").onclick=()=>navigator.clipboard.writeText(l.nomor).then(()=>toast("Nomor disalin.")).catch(()=>toast("Tidak bisa menyalin. Blok nomornya lalu salin manual."));
 $("#nof").onsubmit=async e=>{
  e.preventDefault();
  const fd=new FormData(),v={f:l.f,perihal:l.perihal,pengirim:l.pengirim,tgl:l.tgl,cat:l.cat,tujuan:l.tujuan,klas:$("#ek").value.trim(),urut:$("#eu").value.trim(),kode:$("#ej").value.trim()};
  Object.entries(v).forEach(([k,x])=>fd.append(k,x));
  try{const r=await api("/api/letters/"+l.id,{method:"PUT",form:fd});await refresh();render();nomorDlg(r,"Nomor diperbarui")}
  catch(x){$("#er2").textContent=x.message}
 };
}

function detail(id){
 const l=db.letters.find(x=>x.id===id),f=db.folders.find(x=>x.id===l.f);
 const rc=l.ttd
  ?`<div class="rcpt"><div class="stamp">DITERIMA<small>${fmt(l.diterima)}</small></div><div><img src="/api/letters/${l.id}/signature" alt="Tanda tangan penerima"><div>${esc(l.penerima)}</div></div></div>`
  :`<div class="sign"><h3>Tanda terima</h3><label>Nama penerima<input id="rcv" maxlength="60"></label><p class="hint">Tanda tangan di kotak ini dengan jari atau mouse, atau unggah gambar tanda tangan.</p><label>Unggah gambar tanda tangan (PNG, JPG, atau WebP, maks. 3 MB)<input id="upsig" type="file" accept="image/png,image/jpeg,image/webp"></label><canvas id="pad" aria-label="Kotak tanda tangan"></canvas><p class="err" id="pe" role="alert"></p><div class="row" style="margin-top:0"><button type="button" class="ghost" id="clr">Hapus tanda tangan</button><button type="button" class="pri" id="ok">Simpan tanda terima</button></div></div>`;
 const att=l.lamp?`<div class="att">Lampiran: ${esc(l.lamp.name)} (${Math.round(l.lamp.size/1024)} KB) <a class="lnk" href="/api/letters/${l.id}/file?dl=1">Unduh</a>${l.lamp.mime.startsWith("image/")?`<img src="/api/letters/${l.id}/file" alt="Lampiran surat">`:` <a class="lnk" href="/api/letters/${l.id}/file" target="_blank" rel="noopener">Buka</a>`}</div>`:"";
 open(`<h2>${esc(l.perihal)}</h2><span class="pill ${l.ttd?"ok":"wn"}">${l.ttd?"Diterima":"Belum diterima"}</span>
 <dl><dt>Jenis</dt><dd>${l.jenis?JENIS[l.jenis]:"-"}</dd><dt>Nomor</dt><dd class="no">${esc(l.nomor)}</dd><dt>Folder</dt><dd>${esc(f?f.name:"-")}</dd><dt>Pengirim</dt><dd>${esc(l.pengirim)}</dd><dt>Tanggal</dt><dd>${fmt(l.tgl)}</dd><dt>Tujuan</dt><dd>${l.tujuan?esc(l.tujuan):l.pub?"Semua pengguna":l.to.length?l.to.map(t=>esc(t.name)).join(", "):"Hanya pembuat dan admin"}</dd>${l.cat?`<dt>Ringkasan pokok</dt><dd>${esc(l.cat)}</dd>`:""}</dl>${att}${rc}
 <div class="row">${l.can?`<button class="ghost dng" id="del">Hapus surat</button>`:""}${l.can?`<button class="ghost" id="ed">Edit atau pindah folder</button>`:""}${l.ttd?`<button class="ghost" id="pr">Cetak atau simpan PDF</button>`:""}<button class="ghost" data-x>Tutup</button></div>`);
 if($("#ed"))$("#ed").onclick=()=>letterDlg(l);if(l.ttd)$("#pr").onclick=()=>printRcpt(l);let armed=false;if($("#del"))$("#del").onclick=async e=>{
  if(!armed){armed=true;e.target.textContent="Klik lagi untuk menghapus";return}
  try{await api("/api/letters/"+id,{method:"DELETE"});await refresh();dlg.close();render();toast("Surat dihapus.")}catch(x){toast(x.message)}
 };
 if(!l.ttd){
  const p=pad();$("#clr").onclick=()=>{p.clear();$("#upsig").value=""};
  $("#upsig").onchange=e=>{
   const f=e.target.files[0];if(!f)return;
   if(!/^image\/(png|jpe?g|webp)$/.test(f.type)){e.target.value="";return $("#pe").textContent="Gunakan gambar PNG, JPG, atau WebP."}
   if(f.size>3*1024*1024){e.target.value="";return $("#pe").textContent="Gambar terlalu besar. Maksimal 3 MB."}
   const u=URL.createObjectURL(f),im=new Image();
   im.onload=()=>{p.put(im);URL.revokeObjectURL(u);$("#pe").textContent=""};
   im.onerror=()=>{URL.revokeObjectURL(u);$("#pe").textContent="Gambar tidak bisa dibaca. Coba file lain."};
   im.src=u;
  };
  $("#ok").onclick=async()=>{
   const n=$("#rcv").value.trim();
   if(!n)return $("#pe").textContent="Isi nama penerima.";
   if(!p.dirty)return $("#pe").textContent="Tanda tangan masih kosong. Gambar di kotak atau unggah gambar tanda tangan.";
   try{await api("/api/letters/"+id+"/receipt",{method:"POST",json:{name:n,signature:sig($("#pad"))}});await refresh();render();detail(id);toast("Tanda terima disimpan.")}catch(x){$("#pe").textContent=x.message}
  };
 }
}
function sig(c){
 let out="";
 for(const mw of [600,400,300]){
  const k=Math.min(1,mw/c.width),o=document.createElement("canvas");
  o.width=Math.round(c.width*k);o.height=Math.round(c.height*k);
  o.getContext("2d").drawImage(c,0,0,o.width,o.height);
  out=o.toDataURL("image/png");if(out.length<620000)break;
 }
 return out;
}
function pad(){
 const c=$("#pad"),r=window.devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;
 c.width=w*r;c.height=h*r;const x=c.getContext("2d");x.scale(r,r);
 const blank=()=>{x.fillStyle="#fff";x.fillRect(0,0,w,h)};blank();
 x.lineWidth=2.2;x.lineCap=x.lineJoin="round";x.strokeStyle="#16233F";
 let d=false,dirty=false;const pt=e=>{const b=c.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]};
 c.onpointerdown=e=>{d=true;c.setPointerCapture(e.pointerId);const[a,b]=pt(e);x.beginPath();x.moveTo(a,b);x.lineTo(a+.1,b+.1);x.stroke();dirty=true};
 c.onpointermove=e=>{if(!d)return;const[a,b]=pt(e);x.lineTo(a,b);x.stroke();x.beginPath();x.moveTo(a,b)};
 c.onpointerup=c.onpointercancel=()=>d=false;
 return{clear(){blank();dirty=false},put(im){blank();const k=Math.min(w/im.width,h/im.height),dw=im.width*k,dh=im.height*k;x.drawImage(im,(w-dw)/2,(h-dh)/2,dw,dh);dirty=true},get dirty(){return dirty}};
}

function printRcpt(l){
 const f=db.folders.find(x=>x.id===l.f);
 $("#pa").innerHTML=`<h2>Tanda terima surat</h2><dl><dt>Jenis</dt><dd>${l.jenis?JENIS[l.jenis]:"-"}</dd><dt>Nomor</dt><dd>${esc(l.nomor)}</dd><dt>Folder</dt><dd>${esc(f?f.name:"-")}</dd><dt>Perihal</dt><dd>${esc(l.perihal)}</dd><dt>Pengirim</dt><dd>${esc(l.pengirim)}</dd><dt>Tanggal surat</dt><dd>${fmt(l.tgl)}</dd><dt>Diterima</dt><dd>${new Date(l.diterima).toLocaleString("id-ID")}</dd><dt>Penerima</dt><dd>${esc(l.penerima)}</dd></dl><img class="sg" src="/api/letters/${l.id}/signature" alt="Tanda tangan penerima"><div class="stamp">DITERIMA</div>`;
 dlg.close();const im=$("#pa img"),go=()=>setTimeout(()=>window.print(),50);im.complete?go():im.onload=go;
}

/* ---- halaman ---- */
function go(v){
 view=v;
 $("#vArsip").hidden=v!=="arsip";$("#vAkun").hidden=v!=="akun";$("#vAdmin").hidden=v!=="admin";
 document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.v===v));
 if(v==="arsip")render();else if(v==="akun")accView();else admView();
 scrollTo(0,0);
}
$("#tabs").onclick=$("#vAkun").onclick=e=>{const b=e.target.closest("[data-v]");if(b)go(b.dataset.v)};
$("#delf").onclick=async e=>{
 const b=e.currentTarget;
 if(!b.dataset.a){b.dataset.a=1;b.textContent="Klik lagi untuk menghapus";setTimeout(()=>{delete b.dataset.a;b.textContent="Hapus folder"},4000);return}
 delete b.dataset.a;
 try{await api("/api/folders/"+cur,{method:"DELETE"});cur="all";await refresh();render();toast("Folder dihapus.")}
 catch(x){toast(x.message);b.textContent="Hapus folder"}
};

function accView(){
 $("#vAkun").innerHTML=`<h2>Pengaturan akun</h2>
 <section class="card2"><h3>Profil</h3>
  <dl><dt>Pengguna</dt><dd>${esc(me.username)}</dd><dt>Peran</dt><dd>${RN[me.role]||"Pengguna"}</dd><dt>Email</dt><dd>${me.email?esc(me.email):"Belum ada"}</dd>${me.nip?`<dt>NIP</dt><dd>${esc(me.nip)}</dd>`:""}${me.nik?`<dt>NIK</dt><dd>${esc(me.nik)}</dd>`:""}</dl>
  <form id="fp"><label>Nama tampilan<input id="an" maxlength="60" value="${esc(me.name)}"></label><p class="err" id="ape" role="alert"></p><button class="pri">Simpan profil</button></form></section>
 <section class="card2"><h3>${me.email?"Ubah email":"Tambah email"}</h3>
  <form id="fe2"><label>Email baru<input id="ne2" type="email" required></label>${me.hasPassword?`<label>Kata sandi saat ini<input id="np2" type="password" autocomplete="current-password" required></label>`:""}<p class="err" id="ee" role="alert"></p><button class="pri">Simpan email</button></form></section>
 <section class="card2"><h3>${me.hasPassword?"Ganti kata sandi":"Buat kata sandi"}</h3>
  <form id="fw">${me.hasPassword?`<label>Kata sandi saat ini<input id="wc" type="password" autocomplete="current-password" required></label>`:""}<label>Kata sandi baru (minimal 6 karakter)<input id="wn" type="password" autocomplete="new-password" minlength="6" required></label><label>Ulangi kata sandi baru<input id="wr" type="password" autocomplete="new-password" required></label><p class="err" id="awe" role="alert"></p><button class="pri">Simpan kata sandi</button></form></section>
 <section class="card2"><h3>Sesi</h3><div class="row" style="justify-content:flex-start;margin:0">${me.role==="admin"?`<button class="ghost" data-v="admin">Kelola pengguna${db.pending&&db.pending.length?" ("+db.pending.length+")":""}</button>`:""}<button class="ghost dng" id="lo">Keluar</button></div></section>`;
 $("#fp").onsubmit=async e=>{e.preventDefault();try{me=await api("/api/account",{method:"PUT",json:{name:$("#an").value}});$("#who").textContent=me.name||me.username;toast("Profil disimpan.")}catch(x){$("#ape").textContent=x.message}};
 $("#fe2").onsubmit=async e=>{
  e.preventDefault();$("#ee").textContent="";
  try{me=await api("/api/account/email",{method:"POST",json:{email:$("#ne2").value,password:$("#np2")?$("#np2").value:""}});toast("Email disimpan.");accView()}
  catch(x){$("#ee").textContent=x.message}
 };
 $("#fw").onsubmit=async e=>{
  e.preventDefault();const n=$("#wn").value;
  if(n!==$("#wr").value)return $("#awe").textContent="Kata sandi baru dan pengulangannya tidak sama.";
  try{me=await api("/api/account/password",{method:"POST",json:{current:$("#wc")?$("#wc").value:"",next:n}});toast("Kata sandi diganti.");accView()}catch(x){$("#awe").textContent=x.message}
 };
 $("#lo").onclick=()=>$("#out").click();
}

async function admView(){
 const box=$("#vAdmin");let us;
 try{us=await api("/api/users")}catch(x){box.innerHTML=`<h2>Kelola pengguna</h2><p class="err">${esc(x.message)}</p>`;return}
 const isP=u=>u.status==="pending",pend=us.filter(isP),rest=us.filter(u=>!isP(u));
 db.pending=pend;$("#tadm").textContent="Pengguna"+(pend.length?" ("+pend.length+")":"");
 const stt=u=>u.status==="rejected"?"Ditolak":!u.hasPassword?"Perlu reset sandi":"Aktif";
 const dt=d=>d?new Date(d.replace(" ","T")+"Z").toLocaleDateString("id-ID",{day:"numeric",month:"short",year:"numeric"}):"-";
 box.innerHTML=`<h2>Kelola pengguna</h2>
 <section class="card2"><h3>Menunggu persetujuan (${pend.length})</h3>${pend.length?`<div class="panel"><table><thead><tr><th>Pemohon</th><th>NIP</th><th>NIK</th><th>Mendaftar</th><th>Aksi</th></tr></thead><tbody>${pend.map(u=>`<tr data-u="${u.id}"><td data-n="${esc(u.username)}">${esc(u.name||u.username)}<span class="sub2">${esc(u.email)}</span></td><td class="no">${esc(u.nip)}</td><td class="no">${esc(u.nik)}</td><td>${dt(u.createdAt)}</td><td class="act"><button class="pri" data-ap>Setujui</button><button class="ghost dng" data-rj>Tolak</button></td></tr>`).join("")}</tbody></table></div><p class="hint">Cocokkan NIP dan NIK dengan data kepegawaian sebelum menyetujui.</p>`:`<p class="hint">Tidak ada pendaftaran yang menunggu.</p>`}</section>
 <section class="card2"><h3>Tambah pengguna</h3><p class="hint">Admin 1 mengelola pengguna dan pendaftaran. Admin 2 hanya mengelola surat: melihat, mengedit, dan menghapus semua surat.</p><form id="fu" class="two"><label>Nama pengguna<input id="un" required></label><label>Kata sandi awal<input id="up" type="password" minlength="6" required></label><label>Email (opsional)<input id="ue2" type="email"></label><label>Peran<select id="ur"><option value="user">Pengguna</option><option value="admin2">Admin 2 (terbatas)</option><option value="admin">Admin 1 (penuh)</option></select></label><div><p class="err" id="ue" role="alert"></p><button class="pri">Tambah</button></div></form></section>
 <div class="panel"><table><thead><tr><th>Pengguna</th><th>Email</th><th>NIP</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rest.map(u=>`<tr data-u="${u.id}"><td data-n="${esc(u.username)}">${esc(u.username)}${u.name?`<span class="sub2">${esc(u.name)}</span>`:""}</td><td>${esc(u.email||"-")}</td><td class="no">${esc(u.nip||"-")}</td><td><select data-role aria-label="Peran ${esc(u.username)}"${u.self?" disabled":""}><option value="user"${u.role==="user"?" selected":""}>Pengguna</option><option value="admin2"${u.role==="admin2"?" selected":""}>Admin 2 (terbatas)</option><option value="admin"${u.role==="admin"?" selected":""}>Admin 1 (penuh)</option></select></td><td>${stt(u)}</td><td class="act"><button class="ghost" data-pw>Reset sandi</button>${u.status==="rejected"?`<button class="ghost" data-ap>Setujui</button>`:""}${u.self?"":`<button class="ghost dng" data-rm>Hapus</button>`}</td></tr>`).join("")}</tbody></table></div>`;
 $("#fu").onsubmit=async e=>{e.preventDefault();try{await api("/api/users",{method:"POST",json:{username:$("#un").value,password:$("#up").value,role:$("#ur").value,email:$("#ue2").value}});toast("Pengguna ditambahkan.");admView()}catch(x){$("#ue").textContent=x.message}};
 box.onchange=async e=>{
  const s=e.target.closest("[data-role]");if(!s)return;
  try{await api("/api/users/"+s.closest("tr").dataset.u,{method:"PUT",json:{role:s.value}});toast("Peran diubah.")}catch(x){toast(x.message);admView()}
 };
 box.onclick=async e=>{
  const tr=e.target.closest("tr[data-u]");if(!tr)return;const id=tr.dataset.u,b=e.target;
  const arm=()=>{if(b.dataset.a)return true;b.dataset.a=1;b.textContent="Klik lagi";setTimeout(()=>{if(b.isConnected){delete b.dataset.a;admView()}},4000);return false};
  if(b.matches("[data-pw]")){
   const p=prompt("Kata sandi baru untuk "+tr.firstElementChild.dataset.n+" (minimal 6 karakter):");if(!p)return;
   try{await api("/api/users/"+id+"/password",{method:"POST",json:{password:p}});toast("Kata sandi direset.")}catch(x){toast(x.message)}
  }else if(b.matches("[data-rm]")){
   if(!arm())return;
   try{await api("/api/users/"+id,{method:"DELETE"});toast("Pengguna dihapus.");admView()}catch(x){toast(x.message)}
  }else if(b.matches("[data-ap]")){
   try{await api("/api/users/"+id+"/approve",{method:"POST"});toast("Pengguna disetujui. Pemberitahuan dikirim ke emailnya.");admView()}catch(x){toast(x.message)}
  }else if(b.matches("[data-rj]")){
   if(!arm())return;
   try{await api("/api/users/"+id+"/reject",{method:"POST"});toast("Pendaftaran ditolak.");admView()}catch(x){toast(x.message)}
  }
 };
}

async function initCfg(){
 try{cfg=await api("/api/config")}catch(e){return}
 $("#lsw").hidden=$("#lm").hidden=!cfg.allowRegister;
 const nm=cfg.mailConfigured===false;$("#lfg").hidden=nm;$("#lfn").hidden=!nm;
}

/* ---- hitung mundur kirim ulang kode (lupa kata sandi) ---- */
let vt=0;
function tick(n,b,w){
 clearInterval(vt);
 const f=()=>{b.disabled=n>0;w.textContent=n>0?"(tunggu "+n+" detik)":"";if(n<=0)clearInterval(vt);n--};
 f();vt=setInterval(f,1000);
}

/* ---- menunggu persetujuan admin ---- */
function pendingView(r){
 ["lf","rf"].forEach(i=>$("#"+i).hidden=true);$("#pf").hidden=false;
 $("#pm").textContent="Pendaftaran untuk "+(r.email||"akun Anda")+" sudah kami terima. Akun belum bisa dipakai sampai admin menyetujuinya.";
 $("#pn").textContent="Admin akan memeriksa NIP dan NIK Anda. "+(cfg.mailConfigured?"Pemberitahuan dikirim lewat email setelah pendaftaran disetujui atau ditolak. Anda juga bisa mencoba masuk kembali nanti.":"Anda tidak akan menerima email; coba masuk kembali nanti, dan bila sudah disetujui Anda langsung bisa masuk.");
}
$("#pk").onclick=()=>{$("#pf").hidden=true;$("#lf").hidden=false;$("#lf").reset();mode(false)};

/* ---- lupa kata sandi ---- */
let rstep=1;
$("#lfg").onclick=()=>{
 $("#lf").hidden=true;$("#rf").hidden=false;rstep=1;
 $("#rs2").hidden=true;["rc","rp","rr"].forEach(i=>{$("#"+i).required=false;$("#"+i).value=""});
 $("#rsub").textContent="Masukkan email akun Anda. Kami akan mengirim kode 6 digit.";
 $("#rb").textContent="Kirim kode";$("#rrs").hidden=true;$("#rw").textContent="";$("#rd").hidden=true;$("#rerr").textContent="";
 $("#re").readOnly=false;$("#re").value=$("#lu").value.includes("@")?$("#lu").value.trim():"";$("#re").focus();
};
$("#rk").onclick=()=>{clearInterval(vt);$("#rf").hidden=true;$("#lf").hidden=false};
$("#rf").onsubmit=async e=>{
 e.preventDefault();const er=m=>$("#rerr").textContent=m;er("");
 try{
  if(rstep===1){
   const r=await api("/api/forgot",{method:"POST",json:{email:$("#re").value}});
   rstep=2;$("#rs2").hidden=false;["rc","rp","rr"].forEach(i=>$("#"+i).required=true);
   $("#rsub").textContent="Jika email terdaftar, kode 6 digit sudah dikirim ke "+$("#re").value.trim()+". Kode berlaku 15 menit.";
   $("#re").readOnly=true;$("#rb").textContent="Atur kata sandi";$("#rrs").hidden=false;$("#rd").hidden=cfg.mailConfigured!==false;
   tick(r.wait||60,$("#rrs"),$("#rw"));$("#rc").focus();
  }else{
   if($("#rp").value!==$("#rr").value)return er("Kata sandi baru dan pengulangannya tidak sama.");
   await api("/api/forgot/reset",{method:"POST",json:{email:$("#re").value,code:$("#rc").value,password:$("#rp").value}});
   clearInterval(vt);$("#rf").hidden=true;$("#lf").hidden=false;$("#lf").reset();mode(false);toast("Kata sandi diganti. Silakan masuk.");
  }
 }catch(x){er(x.message)}
};
$("#rrs").onclick=async()=>{
 try{const r=await api("/api/forgot",{method:"POST",json:{email:$("#re").value}});tick(r.wait||60,$("#rrs"),$("#rw"));toast("Jika email terdaftar, kode baru dikirim.")}
 catch(x){$("#rerr").textContent=x.message}
};

/* start */
(async()=>{
 try{me=await api("/api/me");await refresh()}catch(e){me=null}
 show();initCfg();
})();
