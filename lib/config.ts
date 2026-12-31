// Konfigurasi tetap (tanpa .env). Nilai ini dibaca di SERVER saja, tidak dikirim ke browser.
// Variabel environment BOLEH dipakai untuk menimpa, tetapi tidak wajib.

export const UPSTASH_REDIS_REST_URL =
  process.env.UPSTASH_REDIS_REST_URL || "https://precious-crawdad-182842.upstash.io";
export const UPSTASH_REDIS_REST_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN || "gQAAAAAAAso6AAIgcDFiZTkyNGYyMTA5YjM0ZjQ1YjQ3OGUwNWQ4Njc3MWFiMQ";

// Akun admin tetap: username -> password. Akun dibuat/disinkronkan otomatis saat login.
// Username ini tidak bisa didaftarkan lewat "Buat akun".
export const ADMIN_ACCOUNTS: Record<string, string> = { yandev: "yandev201115" };
export const ADMIN_USERNAMES: string[] = Object.keys(ADMIN_ACCOUNTS);
