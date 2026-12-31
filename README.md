# Sharing Media — Xyroozy

Website berbagi aplikasi, ZIP, dokumen, gambar, video, dan chat pribadi. Dibuat dengan **Next.js App Router** dan dirancang untuk EdgeOne Pages / EdgeOne Makers.

## Fitur

- Daftar dan login menggunakan username + password.
- Berbagi file ke feed publik: APK, ZIP, dokumen, gambar, video, dan format lain.
- Upload maksimal **90 MB per file** (divalidasi di browser dan API).
- Upload langsung ke EdgeOne Blob memakai pre-signed URL. File dipecah otomatis menjadi potongan 24.000.000 byte (di bawah batas objek Blob 25 MB), lalu disajikan kembali sebagai satu file saat diunduh atau dipreview.
- Chat pribadi antar-username dan pengiriman lampiran.
- Chat favorit.
- Pencarian username.
- Profile settings: foto profil dan bio.
- Tampilan mobile-first dark minimalist, mengikuti token warna dan dimensi dari design reference.


## Upgrade: Grup, Blokir, Laporan, Dashboard Admin

**Database:** semua data JSON (akun, chat, grup, laporan, banned) sekarang disimpan di **Upstash Redis** lewat REST API. Kredensial sudah ada di `lib/config.ts`, jadi **tidak perlu `.env`**. File upload tetap di EdgeOne Blob.

**Grup (mengikuti menu grup WhatsApp):** buat grup, info grup, ubah nama/deskripsi/foto, tambah & keluarkan anggota, jadikan/cabut admin, kode undangan (reset kapan saja), keluar grup (pembuat otomatis dialihkan), "hanya admin yang bisa kirim pesan", "hanya admin yang bisa ubah info grup", hapus pesan (pengirim/admin), pesan sistem, lampiran file grup, favorit. Semua ada di tab **Chats** (filter *Grup*) dan menu hamburger.

**Blokir user:** dari menu `⋯` di chat pribadi, atau menu *Pengguna diblokir* untuk membuka blokir. Pemblokir & yang diblokir tidak bisa saling kirim pesan pribadi; pemblokir tidak muncul di pencarian pihak yang diblokir.

**Laporkan username:** menu hamburger → *Laporkan username* (atau dari `⋯` chat / daftar anggota grup). Wajib: username, kategori, teks laporan (min. 10 karakter), dan **bukti** (gambar/video/PDF/teks, maks. 25 MB).

**Dashboard admin:** menu hamburger → *Dashboard admin* (hanya tampil untuk admin). Admin melihat laporan + bukti + IP terduga, lalu **Konfirmasi & banned** (2 ketukan) atau **Tolak**. Saat dikonfirmasi: akun di-banned, semua alamat IP yang tercatat milik akun itu di-banned otomatis, dan akun dikeluarkan dari semua grup. Tab *Daftar banned* untuk mencabut banned akun/IP.

### Akun admin
Akun admin tetap didefinisikan di `lib/config.ts` (`ADMIN_ACCOUNTS`). Bawaan: username `yandev`, password `yandev201115`. Cukup **login biasa** — akun dibuat/disinkronkan otomatis. Username admin tidak bisa didaftarkan lewat "Buat akun". Mengubah password di file itu langsung berlaku di login berikutnya. **Ganti password bawaan sebelum dipakai publik.**

### Catatan penting banned IP
- IP diambil dari header `eo-connecting-ip` / `cf-connecting-ip` / `x-real-ip` / `x-forwarded-for`. Pastikan salah satunya diisi platform hosting-mu dan tidak bisa dipalsukan klien.
- IP bersama (WiFi kampus, kantor, CGNAT operator seluler) bisa ikut memblokir orang lain. Admin bisa mencabut IP di tab *Daftar banned*.
- IP admin yang sedang mengonfirmasi dilewati, dan admin tidak terkena banned IP, agar tidak terkunci.
- Alamat IP pengguna disimpan di database (maks. 8 terakhir per akun). Sebutkan ini di kebijakan privasi.

## Jalankan lokal

Butuh Node.js 20 atau lebih baru.

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`.

Tidak perlu membuat file `.env`. Data JSON langsung ke Upstash Redis; saat lokal, file upload disimpan di folder `.data/`.

## Deploy ke EdgeOne Makers (Next.js full-stack)

**Penting:** Jangan gunakan tombol **Unggah File / Direct Upload** di dialog yang menerima ZIP untuk project source ini. Itu bukan alur deploy source Next.js full-stack. Project ini memakai App Router + API Route Handlers, sehingga harus dibuild sebagai framework Next.js.

Cara paling mudah tanpa mengisi environment variable:

1. Ekstrak ZIP ini.
2. Buat repository GitHub baru.
3. Upload **isi folder project** (file `package.json`, folder `app`, `lib`, dan `edgeone.json`) langsung ke root repository. Jangan upload folder pembungkusnya sebagai satu tingkat tambahan.
4. Di EdgeOne Makers pilih **Create Project → Import Git Repository**, lalu hubungkan repository tersebut.
5. Pilih preset **Next.js**. Build command `npm run build`, output `.next` (sudah disediakan juga dalam `edgeone.json`).
6. Jalankan deployment dan periksa Build Logs jika masih gagal.

Tidak perlu membuat `.env` atau mengisi environment variable untuk konfigurasi bawaan project ini. Integrasi Blob menggunakan namespace `sharing-media` dari SDK EdgeOne.

Alternatif tanpa Git: gunakan EdgeOne CLI dari komputer dengan perintah `edgeone pages deploy` setelah inisialisasi dan login. Ini bukan proses unggah ZIP lewat dialog browser.

### Catatan ukuran dan kapasitas

- Aplikasi menolak file yang lebih besar dari **90 MB**.
- Foto profil dibatasi **5 MB** dan hanya menerima gambar.
- Upload besar dikirim langsung ke Blob, bukan melewati API Edge Functions yang memiliki batas request body lebih kecil.
- Dokumentasi EdgeOne yang dipakai untuk integrasi ini menyebut kapasitas paket gratis Blob sebesar 1 GB per akun. Kapasitas total penyimpanan bukan batas per-file; cek kuota akun sebelum pemakaian ramai.
- Dokumentasi storage EdgeOne mencantumkan batas 25 MB per objek Blob. Karena itu project menyimpan file sebagai beberapa potongan 24.000.000 byte dan menyatukannya secara streaming saat diunduh. Lakukan satu uji upload 90 MB di project EdgeOne milikmu untuk memastikan kuota akun/layanan yang berlaku.

## Struktur inti

```text
app/
  api/[...path]/route.ts   # auth, profile, users, chat, media, upload, download
  globals.css             # design tokens dan responsive UI
  layout.tsx
  page.tsx                # aplikasi utama
lib/
  store.ts                # EdgeOne Blob + local development storage
```

## Keamanan dasar

- Password disimpan sebagai hash PBKDF2-SHA256 dengan salt acak, bukan plaintext.
- Session menggunakan cookie HttpOnly, SameSite=Lax.
- Akses lampiran chat dibatasi ke dua anggota percakapan.
- Nama file dibersihkan sebelum dipakai sebagai storage key.
- Ukuran file diperiksa kembali di API sebelum URL upload dibuat.

Ini adalah fondasi aplikasi sharing versi pertama. Untuk layanan publik berskala besar, tambahkan moderasi konten, pelaporan file, rate limit, antivirus scanning, kebijakan retensi, dan database transaksional.
