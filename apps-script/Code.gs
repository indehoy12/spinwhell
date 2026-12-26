const SHEET_ID = '1wR6ukHKdyMeNKY7EsQYq6gwjD-wojNLjp_Jmk8vG6cA';
const GID_PESERTA = 1302391934;   // tab jawaban formulir
const TAB_PEMENANG = 'Pemenang';

function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Undian Doorprize Reuni Akbar IKA SMABA')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function include(nama) { return HtmlService.createHtmlOutputFromFile(nama).getContent(); }

function setelan_() {
  const s = PropertiesService.getScriptProperties().getProperty('setelan');
  return s ? JSON.parse(s) : { hadiah: 'Hadiah hiburan | 10\nHadiah utama | 1', durasi: 7, bolehUlang: false, kecuali: '' };
}
function tabPemenang_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let t = ss.getSheetByName(TAB_PEMENANG);
  if (!t) {
    t = ss.insertSheet(TAB_PEMENANG);
    t.appendRow(['Waktu', 'Hadiah', 'Nama', 'Angkatan', 'No. WA', 'Status', 'Kunci']);
  }
  return t;
}
// Satu orang = satu nomor WA (daftar dobel tetap dihitung sekali)
function peserta_() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets().find(s => s.getSheetId() === GID_PESERTA);
  const unik = {};
  sh.getDataRange().getDisplayValues().slice(1).forEach(r => {
    const nama = r[1].trim(), angkatan = r[2].trim();
    if (!nama) return;
    const hp = r[3].replace(/\D/g, '').replace(/^(62|0)/, '');
    const kunci = [hp, nama, angkatan].join('|').toLowerCase();
    unik[kunci] = { nama: nama, angkatan: angkatan, hp: hp, kunci: kunci };
  });
  return Object.values(unik);
}
function pemenang_() {
  return tabPemenang_().getDataRange().getDisplayValues().slice(1).map((r, i) =>
    ({ baris: i + 2, waktu: r[0], hadiah: r[1], nama: r[2], angkatan: r[3], status: r[5], kunci: String(r[6]).replace(/^k:/, '') }));
}
function layak_(semua, menang, set) {
  const tolak = set.kecuali.toLowerCase().split('\n').map(x => x.trim()).filter(String);
  return semua.filter(p => !tolak.includes(p.nama.toLowerCase()) &&
    !menang.some(m => m.kunci === p.kunci && (!set.bolehUlang || m.status !== 'Sah')));
}
function ambilData() {
  const set = setelan_(), menang = pemenang_(), semua = peserta_(), layak = layak_(semua, menang, set);
  const hadiah = [{ nama: 'Doorprize', sisa: 999999 }]; // tanpa pengaturan hadiah
  return { setelan: set, hadiah: hadiah, total: semua.length,
    contoh: layak.sort(() => Math.random() - 0.5).slice(0, 24).map(p => p.nama),
    jumlahLayak: layak.length, daftar: semua.map(p => [p.nama, p.angkatan, layak.includes(p) ? 1 : 0]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))), pemenang: menang };
}
// Pemenang dipilih di server, acak dari SEMUA peserta yang layak
function undi(namaHadiah) {
  const kunci = LockService.getScriptLock(); kunci.waitLock(10000);
  try {
    const data = ambilData();
    if (data.pemenang.some(m => m.status === 'Menunggu')) throw new Error('Sahkan atau hanguskan pemenang sebelumnya dulu.');
    const h = data.hadiah.find(x => x.nama === namaHadiah);
    if (!h || h.sisa < 1) throw new Error('Kuota hadiah ini sudah habis.');
    const calon = layak_(peserta_(), data.pemenang, data.setelan);
    if (!calon.length) throw new Error('Belum ada peserta yang bisa diundi.');
    const p = calon[Math.floor(Math.random() * calon.length)];
    const aman = v => /^[=+\-@]/.test(v) ? "'" + v : v;
    const t = tabPemenang_();
    t.appendRow([new Date(), aman(h.nama), aman(p.nama), aman(p.angkatan),
      p.hp ? '****' + p.hp.slice(-4) : '', 'Menunggu', 'k:' + p.kunci]);
    return { nama: p.nama, angkatan: p.angkatan, baris: t.getLastRow() };
  } finally { kunci.releaseLock(); }
}
function putuskan(baris, hadir) {
  tabPemenang_().getRange(baris, 6).setValue(hadir ? 'Sah' : 'Hangus');
  return ambilData();
}
function simpanSetelan(s) {
  PropertiesService.getScriptProperties().setProperty('setelan', JSON.stringify(s));
  return ambilData();
}
function pulihkan(c) {
  const kunci = LockService.getScriptLock(); kunci.waitLock(10000);
  try {
    const aman = v => { v = String(v || ''); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    const baris = c.pemenang.map(m => [aman(m.waktu), aman(m.hadiah), aman(m.nama), aman(m.angkatan), '',
      ['Sah', 'Hangus', 'Menunggu'].indexOf(m.status) < 0 ? 'Hangus' : m.status, 'k:' + (m.kunci || '')]);
    const t = tabPemenang_();
    if (t.getLastRow() > 1) t.getRange(2, 1, t.getLastRow() - 1, 7).clearContent();
    if (baris.length) t.getRange(2, 1, baris.length, 7).setValues(baris);
    PropertiesService.getScriptProperties().setProperty('setelan', JSON.stringify(c.setelan));
  } finally { kunci.releaseLock(); }
  return ambilData();
}
function resetPemenang() {
  const t = tabPemenang_();
  if (t.getLastRow() > 1) t.deleteRows(2, t.getLastRow() - 1);
  return ambilData();
}
