// Spinwheel doorprize, jalan di laptop. Butuh Node.js 18 ke atas, tanpa npm install.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const SHEET_ID = '1wR6ukHKdyMeNKY7EsQYq6gwjD-wojNLjp_Jmk8vG6cA';
const GID = 1302391934;
const PORT = 3000;
const URL_CSV = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${GID}`;
const file = n => path.join(__dirname, n);

const baca = (n, awal) => fs.existsSync(file(n)) ? JSON.parse(fs.readFileSync(file(n), 'utf8')) : awal;
const tulis = (n, isi) => fs.writeFileSync(file(n), JSON.stringify(isi, null, 2));
let setelan = baca('data/setelan.json', { hadiah: 'Hadiah hiburan | 10\nHadiah utama | 1', durasi: 7, bolehUlang: false, kecuali: '' });
let menang = baca('data/pemenang.json', []);
let cache = baca('data/cache.json', []), sumber = 'simpanan terakhir';

function parseCSV(teks) {
  const baris = []; let r = [], s = '', kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c !== '"') s += c;
      else if (teks[i + 1] === '"') { s += '"'; i++; }
      else kutip = false;
    } else if (c === '"') kutip = true;
    else if (c === ',') { r.push(s); s = ''; }
    else if (c === '\n') { r.push(s); baris.push(r); r = []; s = ''; }
    else if (c !== '\r') s += c;
  }
  if (s || r.length) { r.push(s); baris.push(r); }
  return baris;
}
// Kolom: Cap waktu, Nama, Angkatan, No. WA. Nomor WA sama dihitung sekali.
function olah(csv) {
  const unik = {};
  parseCSV(csv).slice(1).forEach(([, nama = '', angkatan = '', wa = '']) => {
    nama = nama.trim(); angkatan = angkatan.trim();
    if (!nama) return;
    const hp = wa.replace(/\D/g, '').replace(/^(62|0)/, '');
    const kunci = [hp, nama, angkatan].join('|').toLowerCase();
    unik[kunci] = { nama, angkatan, kunci };
  });
  return Object.values(unik);
}
// Utamakan data/peserta.csv (cadangan manual), kalau tidak ada ambil langsung dari Google
async function peserta() {
  if (fs.existsSync(file('data/peserta.csv'))) {
    sumber = 'file data/peserta.csv';
    return olah(fs.readFileSync(file('data/peserta.csv'), 'utf8'));
  }
  try {
    const res = await fetch(URL_CSV, { signal: AbortSignal.timeout(8000) });
    if (!res.ok || !String(res.headers.get('content-type')).includes('csv')) throw new Error('spreadsheet tidak bisa diakses');
    cache = olah(await res.text()); sumber = 'spreadsheet online';
    tulis('data/cache.json', cache);
  } catch (e) {
    if (!cache.length) throw new Error('Gagal mengambil data (' + e.message + '). Cek internet dan akses berbagi.');
    sumber = 'simpanan terakhir, sedang offline';
  }
  return cache;
}
const layak = semua => {
  const tolak = setelan.kecuali.toLowerCase().split('\n').map(x => x.trim()).filter(Boolean);
  return semua.filter(p => !tolak.includes(p.nama.toLowerCase()) &&
    !menang.some(m => m.kunci === p.kunci && (!setelan.bolehUlang || m.status !== 'Sah')));
};
async function ambilData() {
  const semua = await peserta(), calon = layak(semua);
  const hadiah = [{ nama: 'Doorprize', sisa: 999999 }]; // tanpa pengaturan hadiah
  return { setelan, hadiah, total: semua.length, jumlahLayak: calon.length, daftar: semua.map(p => [p.nama, p.angkatan, calon.includes(p) ? 1 : 0]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))), pemenang: menang, sumber,
    contoh: [...calon].sort(() => Math.random() - 0.5).slice(0, 24).map(p => p.nama) };
}
const aksi = {
  ambilData,
  async undi(namaHadiah) {
    const d = await ambilData();
    if (menang.some(m => m.status === 'Menunggu')) throw new Error('Sahkan atau hanguskan pemenang sebelumnya dulu.');
    const h = d.hadiah.find(x => x.nama === namaHadiah);
    if (!h || h.sisa < 1) throw new Error('Kuota hadiah ini sudah habis.');
    const calon = layak(await peserta());
    if (!calon.length) throw new Error('Belum ada peserta yang bisa diundi.');
    if (menang.some(m => m.status === 'Menunggu')) throw new Error('Undian sedang diproses.');
    const p = calon[crypto.randomInt(calon.length)];
    const w = { ...p, hadiah: h.nama, status: 'Menunggu', baris: menang.length, waktu: new Date().toLocaleString('id-ID') };
    menang.push(w); tulis('data/pemenang.json', menang);
    return w;
  },
  async putuskan(baris, hadir) {
    if (menang[baris]) menang[baris].status = hadir ? 'Sah' : 'Hangus';
    tulis('data/pemenang.json', menang);
    return ambilData();
  },
  async simpanSetelan(s) { setelan = s; tulis('data/setelan.json', s); return ambilData(); },
  async pulihkan(c) {
    const bersih = (m) => ({
      hadiah: String(m.hadiah || ''), nama: String(m.nama || ''), angkatan: String(m.angkatan || ''),
      kunci: String(m.kunci || ''), waktu: String(m.waktu || ''),
      status: ['Sah', 'Hangus', 'Menunggu'].includes(m.status) ? m.status : 'Hangus' });
    setelan = c.setelan; menang = c.pemenang.map((m, i) => ({ ...bersih(m), baris: i }));
    tulis('data/setelan.json', setelan); tulis('data/pemenang.json', menang);
    return ambilData();
  },
  async resetPemenang() { menang = []; tulis('data/pemenang.json', menang); return ambilData(); }
};
// Pengganti google.script.run supaya tampilan bisa dipakai di laptop
const jembatan = `<script>
const buat=(ok,no)=>new Proxy({},{get:(_,n)=>n==='withSuccessHandler'?f=>buat(f,no):n==='withFailureHandler'?f=>buat(ok,f):
 (...a)=>fetch('/api/'+n,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)})
 .then(r=>r.json()).then(j=>j.error?no(new Error(j.error)):ok(j.data)).catch(no)});
window.google={script:{get run(){return buat(()=>{},()=>{})}}};
</script>`;

http.createServer((req, res) => {
  const nama = req.url.replace('/api/', '');
  if (req.method === 'POST' && Object.hasOwn(aksi, nama) && req.headers['content-type'] === 'application/json') {
    let isi = '';
    req.on('data', c => isi += c);
    req.on('end', async () => {
      let hasil;
      try { hasil = { data: await aksi[nama](...JSON.parse(isi)) }; }
      catch (e) { hasil = { error: e.message }; }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(hasil));
    });
    return;
  }
  const html = fs.readFileSync(file('public/index.html'), 'utf8')
    .replace("<?!= include('Aset'); ?>", () => fs.readFileSync(file('public/Aset.html'), 'utf8') + jembatan);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
}).listen(PORT, '127.0.0.1', () => console.log(`Spinwheel siap: http://localhost:${PORT}`));
