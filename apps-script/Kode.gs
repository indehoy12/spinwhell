const KUNCI = 'GANTI-DENGAN-KUNCI-ANDA';
const SHEET_ID = '1wR6ukHKdyMeNKY7EsQYq6gwjD-wojNLjp_Jmk8vG6cA';
const GID_PESERTA = 1302391934;

function doGet(e) {
  if (e.parameter.kunci !== KUNCI) return ContentService.createTextOutput('ditolak');
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheets().find(s => s.getSheetId() === GID_PESERTA);
  const csv = sh.getDataRange().getDisplayValues()
    .map(r => r.slice(0, 4).map(v => '"' + v.replace(/"/g, '""') + '"').join(',')).join('\n');
  return ContentService.createTextOutput('OK\n' + csv);
}

function doPost(e) {
  if (e.parameter.kunci !== KUNCI) return ContentService.createTextOutput('ditolak');
  const kunci = LockService.getScriptLock();
  kunci.waitLock(5000);
  try {
    const aman = v => /^[=+\-@]/.test(v) ? "'" + v : v;
    const baris = [['Waktu', 'Hadiah', 'Nama', 'Angkatan', 'Status']]
      .concat(JSON.parse(e.postData.contents).map(r => r.map(v => aman(String(v)))));
    const ss = SpreadsheetApp.openById(SHEET_ID);
    const tab = ss.getSheetByName('Pemenang') || ss.insertSheet('Pemenang');
    tab.clearContents();
    tab.getRange(1, 1, baris.length, 5).setValues(baris);
    return ContentService.createTextOutput('OK');
  } finally {
    kunci.releaseLock();
  }
}
