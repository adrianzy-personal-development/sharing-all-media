import { createHash, pbkdf2Sync, randomUUID } from "node:crypto";
import { ADMIN_USERNAMES } from "./config";
import { deleteKey, readJSON, writeJSON } from "./store";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) { super(message); this.status = status; this.code = code; }
}

/* ---------- tipe data ---------- */
export type IpEntry = { ip: string; at: number };
export type UserRecord = {
  username: string; passwordHash: string; salt: string; bio: string; avatarKey: string | null; createdAt: number;
  lastIp?: string; ips?: IpEntry[];
};
export type SessionRecord = { username: string; expiresAt: number };
export type ChatRecord = { id: string; members: string[]; createdAt: number };
export type AccessRecord = {
  allowed: string[]; owner: string; name: string; contentType: string; size: number;
  purpose: "media" | "chat" | "avatar" | "group" | "report"; createdAt: number; parts: string[]; partSizes: number[]; complete: boolean;
};
export type Attachment = { key: string; name: string; contentType: string; size: number };
export type MessageRecord = { id: string; chatId: string; sender: string; text: string; attachment: Attachment | null; createdAt: number };
export type MediaRecord = { id: string; key: string; name: string; contentType: string; size: number; caption: string; username: string; createdAt: number };
export type GroupRole = "owner" | "admin" | "member";
export type GroupMember = { username: string; role: GroupRole; joinedAt: number };
export type GroupRecord = {
  id: string; name: string; description: string; avatarKey: string | null; members: GroupMember[];
  createdBy: string; createdAt: number; onlyAdminsSend: boolean; onlyAdminsEdit: boolean; inviteCode: string;
};
export type GroupMessage = {
  id: string; groupId: string; sender: string; text: string; attachment: Attachment | null;
  system: boolean; deleted: boolean; createdAt: number;
};
export type LastMessage = { text: string; sender: string; at: number };
export type ReportRecord = {
  id: string; reporter: string; target: string; category: string; reason: string; evidence: Attachment;
  status: "pending" | "confirmed" | "rejected"; createdAt: number;
  reviewedBy?: string; reviewedAt?: number; note?: string; bannedIps?: string[]; skippedIps?: string[];
};
export type IpBan = { ip: string; username: string; reportId: string; bannedBy: string; createdAt: number };
export type UserBan = { username: string; reportId: string; reason: string; bannedBy: string; createdAt: number };

/* ---------- util ---------- */
export const json = (data: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
export const ipId = (ip: string) => hashKey(`ip:${ip}`).slice(0, 32);
export const userKey = (username: string) => `users/${username}.json`;
export const groupKey = (id: string) => `groups/${id}.json`;
export const passwordDigest = (password: string, salt: string) => pbkdf2Sync(password, salt, 210_000, 32, "sha256").toString("hex");
export const isAdminName = (username: string) => ADMIN_USERNAMES.includes(username);
export const nameFromKey = (key: string) => key.split("/").pop()?.replace(/\.json$/, "") || "";

export function cleanUsername(value: unknown) {
  const username = String(value ?? "").trim().toLowerCase().replace(/^@/, "");
  if (!/^[a-z0-9_.-]{3,20}$/.test(username)) throw new ApiError("Username harus 3–20 karakter: huruf, angka, titik, _ atau -.");
  return username;
}
export function cleanFileName(value: unknown) {
  const name = String(value ?? "file").split(/[\\/]/).pop() || "file";
  return name.replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim().slice(0, 160) || "file";
}
export function publicUser(user: UserRecord) {
  return { username: user.username, bio: user.bio || "", avatarKey: user.avatarKey || null, createdAt: user.createdAt, isAdmin: isAdminName(user.username) };
}
export function getCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie") || "";
  const entry = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}
export function cookieHeader(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  return `sm_session=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
export async function parseBody<T>(request: Request): Promise<T> {
  try { return (await request.json()) as T; } catch { throw new ApiError("Data yang dikirim tidak valid."); }
}
export const userExists = async (username: string) => Boolean(await readJSON<UserRecord>(userKey(username)));

/* ---------- alamat IP ---------- */
export function getClientIp(request: Request): string {
  const h = request.headers;
  for (const name of ["eo-connecting-ip", "cf-connecting-ip", "x-real-ip"]) {
    const v = h.get(name)?.trim();
    if (v) return normalizeIp(v);
  }
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (xff) return normalizeIp(xff);
  return "unknown";
}
function normalizeIp(raw: string) {
  return raw.toLowerCase().replace(/^::ffff:/, "").replace(/^\[|\]$/g, "").slice(0, 64);
}

async function touchIp(user: UserRecord, ip: string) {
  if (ip === "unknown" || user.lastIp === ip) return user;
  const ips = [{ ip, at: Date.now() }, ...(user.ips || []).filter((entry) => entry.ip !== ip)].slice(0, 8);
  const updated = { ...user, lastIp: ip, ips };
  await writeJSON(userKey(user.username), updated);
  return updated;
}

/* ---------- sesi & banned ---------- */
export const SESSION_AGE = 30 * 24 * 60 * 60;

export async function readSessionUser(request: Request): Promise<UserRecord | null> {
  const sessionId = getCookie(request, "sm_session");
  if (!sessionId || !/^[a-f0-9-]{36}$/i.test(sessionId)) return null;
  const session = await readJSON<SessionRecord>(`sessions/${sessionId}.json`);
  if (!session || session.expiresAt < Date.now()) return null;
  return readJSON<UserRecord>(userKey(session.username));
}

/** Dipanggil di awal setiap request: tolak alamat IP yang sudah dibanned (kecuali admin). */
export async function assertIpAllowed(request: Request) {
  const ip = getClientIp(request);
  if (ip === "unknown") return;
  const ban = await readJSON<IpBan>(`bans/ip/${ipId(ip)}.json`);
  if (!ban) return;
  const maybeAdmin = await readSessionUser(request);
  if (maybeAdmin && isAdminName(maybeAdmin.username)) return;
  throw new ApiError("Akses ditolak: alamat IP kamu diblokir karena pelanggaran yang sudah dikonfirmasi admin.", 403, "IP_BANNED");
}

export async function assertUserNotBanned(username: string) {
  if (isAdminName(username)) return;
  const ban = await readJSON<UserBan>(`bans/users/${username}.json`);
  if (ban) throw new ApiError("Akun ini diblokir karena pelanggaran yang sudah dikonfirmasi admin.", 403, "USER_BANNED");
}

export async function currentUser(request: Request): Promise<UserRecord> {
  const sessionId = getCookie(request, "sm_session");
  if (!sessionId || !/^[a-f0-9-]{36}$/i.test(sessionId)) throw new ApiError("Silakan login terlebih dahulu.", 401);
  const session = await readJSON<SessionRecord>(`sessions/${sessionId}.json`);
  if (!session || session.expiresAt < Date.now()) {
    if (session) await deleteKey(`sessions/${sessionId}.json`);
    throw new ApiError("Sesi login sudah berakhir. Silakan login lagi.", 401);
  }
  const user = await readJSON<UserRecord>(userKey(session.username));
  if (!user) throw new ApiError("Akun tidak ditemukan.", 401);
  await assertUserNotBanned(user.username);
  return touchIp(user, getClientIp(request));
}

export async function requireAdmin(request: Request) {
  const user = await currentUser(request);
  if (!isAdminName(user.username)) throw new ApiError("Halaman ini khusus admin.", 403);
  return user;
}

export async function createSession(request: Request, username: string) {
  const id = randomUUID();
  await writeJSON(`sessions/${id}.json`, { username, expiresAt: Date.now() + SESSION_AGE * 1000 } satisfies SessionRecord);
  let user = (await readJSON<UserRecord>(userKey(username)))!;
  user = await touchIp(user, getClientIp(request));
  return json({ user: publicUser(user) }, 200, { "Set-Cookie": cookieHeader(request, id, SESSION_AGE) });
}

/* ---------- blokir antar-user ---------- */
export const isBlocked = async (blocker: string, target: string) => Boolean(await readJSON(`blocks/${blocker}/${target}.json`));
