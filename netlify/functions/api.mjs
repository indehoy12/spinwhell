import { getStore } from '@netlify/blobs';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

const AWAL = { setelan: { hadiah: 'Hadiah hiburan | 10\nHadiah utama | 1', durasi: 7, bolehUlang: false, kecuali: '' }, menang: [] };
const hash = s => createHash('sha256').update(String(s)).digest();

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
// Kolom: Cap waktu, Nama, Angkatan, No. WA. Nomor WA tidak disimpan, hanya sidiknya.
function olah(csv) {
  const unik = {};
  parseCSV(csv).slice(1).forEach(([, nama = '', angkatan = '', wa = '']) => {
    nama = nama.trim(); angkatan = angkatan.trim();
    if (!nama) return;
    const hp = wa.replace(/\D/g, '').replace(/^(62|0)/, '');
    const kunci = hash([hp, nama, angkatan].join('|').toLowerCase()).toString('hex').slice(0, 16);
    unik[kunci] = { nama, angkatan, kunci };
  });
  return Object.values(unik);
}

// Salin daftar pemenang ke spreadsheet. Kalau gagal, undian tetap jalan.
async function salin(menang) {
  try {
    const res = await fetch(process.env.PESERTA_URL, { method: 'POST', signal: AbortSignal.timeout(6000),
      body: JSON.stringify(menang.map(m => [m.waktu, m.hadiah, m.nama, m.angkatan, m.status])) });
    if (await res.text() !== 'OK') throw new Error('ditolak skrip');
  } catch (e) { console.error('Gagal menyalin pemenang:', e.message); }
}

export function buat(store) {
  async function peserta() {
    try {
      const res = await fetch(process.env.PESERTA_URL, { signal: AbortSignal.timeout(7000) });
      const teks = await res.text();
      if (!teks.startsWith('OK\n')) throw new Error(teks.startsWith('ditolak') ? 'kunci salah' : 'akses skrip belum "Siapa saja"');
      const semua = olah(teks.slice(3));
      await store.setJSON('cache', semua);
      return { semua, sumber: 'spreadsheet online' };
    } catch (e) {
      const semua = await store.get('cache', { type: 'json' });
      if (!semua) throw new Error('Gagal mengambil peserta (' + e.message + '). Cek PESERTA_URL.');
      return { semua, sumber: 'simpanan terakhir' };
    }
  }
  const baca = async () => {
    const x = await store.getWithMetadata('keadaan', { type: 'json' });
    return { k: x ? x.data : structuredClone(AWAL), etag: x?.etag };
  };
  // Tulis hanya jika belum diubah orang lain, supaya undian tidak bisa dobel
  async function ubah(fn) {
    const { k, etag } = await baca();
    const hasil = fn(k);
    const { modified } = await store.setJSON('keadaan', k, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (!modified) throw new Error('Data baru saja berubah, coba lagi.');
    await salin(k.menang);
    return hasil;
  }
  const layak = (semua, { setelan, menang }) => {
    const tolak = setelan.kecuali.toLowerCase().split('\n').map(x => x.trim()).filter(Boolean);
    return semua.filter(p => !tolak.includes(p.nama.toLowerCase()) &&
      !menang.some(m => m.kunci === p.kunci && (!setelan.bolehUlang || m.status !== 'Sah')));
  };
  const hadiah = () => [{ nama: 'Doorprize', sisa: 999999 }]; // tanpa pengaturan hadiah
  async function ambilData() {
    const { semua, sumber } = await peserta(), { k } = await baca(), calon = layak(semua, k);
    return { setelan: k.setelan, hadiah: hadiah(k), total: semua.length, jumlahLayak: calon.length, daftar: semua.map(p => [p.nama, p.angkatan, calon.includes(p) ? 1 : 0]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))), pemenang: k.menang, sumber,
      contoh: [...calon].sort(() => Math.random() - 0.5).slice(0, 24).map(p => p.nama) };
  }
  return {
    ambilData,
    async undi(namaHadiah) {
      const { semua } = await peserta();
      return ubah(k => {
        if (k.menang.some(m => m.status === 'Menunggu')) throw new Error('Sahkan atau hanguskan pemenang sebelumnya dulu.');
        if (!hadiah(k).some(h => h.nama === namaHadiah && h.sisa > 0)) throw new Error('Kuota hadiah ini sudah habis.');
        const calon = layak(semua, k);
        if (!calon.length) throw new Error('Belum ada peserta yang bisa diundi.');
        const w = { ...calon[randomInt(calon.length)], hadiah: namaHadiah, status: 'Menunggu', baris: k.menang.length,
          waktu: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) };
        k.menang.push(w);
        return w;
      });
    },
    async putuskan(baris, hadir) {
      await ubah(k => { if (k.menang[baris]) k.menang[baris].status = hadir ? 'Sah' : 'Hangus'; });
      return ambilData();
    },
    async simpanSetelan(s) { await ubah(k => { k.setelan = s; }); return ambilData(); },
    async pulihkan(c) {
      const bersih = (m) => ({
      hadiah: String(m.hadiah || ''), nama: String(m.nama || ''), angkatan: String(m.angkatan || ''),
      kunci: String(m.kunci || ''), waktu: String(m.waktu || ''),
      status: ['Sah', 'Hangus', 'Menunggu'].includes(m.status) ? m.status : 'Hangus' });
      await ubah(k => { k.setelan = c.setelan; k.menang = c.pemenang.map((m, i) => ({ ...bersih(m), baris: i })); });
      return ambilData();
    },
    async resetPemenang() { await ubah(k => { k.menang = []; }); return ambilData(); }
  };
}

export default async req => {
  const { ADMIN_PASSWORD, PESERTA_URL } = process.env;
  if (!ADMIN_PASSWORD || !PESERTA_URL) return Response.json({ error: 'ADMIN_PASSWORD atau PESERTA_URL belum diisi di Netlify.' });
  const kirim = hash(decodeURIComponent(req.headers.get('x-sandi') || ''));
  if (!timingSafeEqual(kirim, hash(ADMIN_PASSWORD))) return new Response('ditolak', { status: 401 });
  const aksi = buat(getStore({ name: 'spinwheel', consistency: 'strong' }));
  const nama = new URL(req.url).pathname.split('/').pop();
  if (req.method !== 'POST' || !Object.hasOwn(aksi, nama)) return new Response('tidak ada', { status: 404 });
  try { return Response.json({ data: await aksi[nama](...await req.json()) }); }
  catch (e) { return Response.json({ error: e.message }); }
};
export const config = { path: '/api/:nama' };
