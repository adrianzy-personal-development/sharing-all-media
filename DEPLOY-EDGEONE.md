# Deploy ke EdgeOne Makers

Project ini adalah Next.js full-stack, bukan folder static HTML.

1. Extract ZIP.
2. Upload **isi folder ini** ke root repository GitHub (bukan folder pembungkus).
3. EdgeOne Makers → Create Project → Import Git Repository.
4. Framework: Next.js.
5. Build: `npm run build`.
6. Output: `.next`.
7. Deploy.

Jangan gunakan menu Unggah File/Direct Upload untuk ZIP source ini. Direct Upload bukan pengganti build Next.js full-stack. Tidak perlu membuat `.env` untuk konfigurasi default project ini.

`edgeone.json` sudah menyimpan build command, install command, dan output directory.

## Catatan login/daftar
Kalau storage EdgeOne (`@edgeone/pages-blob`) belum aktif, aplikasi otomatis pindah ke penyimpanan memori server (+ `/tmp`) sehingga daftar & login tetap jalan tanpa setup. Data di mode ini bisa hilang saat server restart/redeploy; aktifkan Blob storage EdgeOne agar permanen.
