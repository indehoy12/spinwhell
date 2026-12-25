# Undian Doorprize Reuni Akbar IKA SMABA

| Folder / file | Kegunaan |
|---|---|
| `apps-script/` | Versi utama, online. Spreadsheet tetap terkunci |
| `server.js`, `public/` | Cadangan di laptop (VS Code) |

## Pasang versi online
1. Spreadsheet > Ekstensi > Apps Script.
2. Tempel `Code.gs`. Buat file HTML bernama `Index` dan `Aset`, lalu tempel isinya.
3. Deploy > Aplikasi web > Jalankan sebagai: Saya, Akses: Hanya saya.
4. Jika kode diubah: Deploy > Kelola deployment > Edit > Versi baru.

## Jalankan cadangan
Pasang Node.js LTS, buka folder ini di VS Code, tekan F5, buka http://localhost:3000.
Data: akses spreadsheet lewat link, atau simpan unduhan CSV sebagai `data/peserta.csv`.

## Ceklis sebelum acara
- [ ] Jumlah "orang terdaftar" sesuai spreadsheet
- [ ] Hadiah dan jumlahnya sudah diisi di Pengaturan admin
- [ ] Panitia sudah dimasukkan ke daftar yang tidak ikut
- [ ] Uji putar, suara, dan proyektor
- [ ] Hapus semua pemenang dan data percobaan
- [ ] Hotspot cadangan siap

## Saat acara
Spasi: putar. F11: layar penuh. Setelah selesai, klik "Unduh pemenang".
Pakai satu versi saja, karena daftar pemenang keduanya terpisah.
