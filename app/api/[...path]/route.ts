import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ADMIN_ACCOUNTS } from "@/lib/config";
import {
  ApiError, assertIpAllowed, assertUserNotBanned, cleanFileName, cleanUsername, createSession, currentUser, getCookie, cookieHeader,
  hashKey, isAdminName, isBlocked, json, nameFromKey, parseBody, passwordDigest, publicUser, userExists, userKey,
  type AccessRecord, type Attachment, type ChatRecord, type LastMessage, type MediaRecord, type MessageRecord, type UserRecord,
} from "@/lib/core";
import { createUploadUrl, deleteKey, isFallbackMode, listKeys, readBinaryStream, readCombinedStream, readJSON, readMany, writeBinary, writeJSON } from "@/lib/store";
import { handleGroups, requireGroupMember } from "@/lib/groups";
import { evidenceTypeOk, handleModeration } from "@/lib/moderation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 90 * 1024 * 1024;
const MAX_EVIDENCE_SIZE = 25 * 1024 * 1024;
const MAX_AVATAR_SIZE = 5 * 1024 * 1024;

async function requireChatMember(chatId: string, username: string) {
  const chat = await readJSON<ChatRecord>(`chats/${chatId}.json`);
  if (!chat || !chat.members.includes(username)) throw new ApiError("Chat tidak ditemukan atau kamu tidak punya akses.", 404);
  return chat;
}

async function readMessages(chatId: string) {
  const keys = await listKeys(`messages/${chatId}`);
  const messages = (await readMany<MessageRecord>(keys)).filter(Boolean) as MessageRecord[];
  return messages.sort((a, b) => a.createdAt - b.createdAt).slice(-200);
}

async function route(request: NextRequest) {
  const path = new URL(request.url).pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  const method = request.method.toUpperCase();

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const origin = request.headers.get("origin");
    if (origin && origin !== "null") {
      let originHost = "";
      try { originHost = new URL(origin).host; } catch { /* origin rusak */ }
      const hosts = new Set<string>([new URL(request.url).host]);
      for (const name of ["host", "x-forwarded-host", "x-original-host"]) {
        const value = request.headers.get(name);
        if (value) value.split(",").forEach((item) => hosts.add(item.trim()));
      }
      if (!originHost || !hosts.has(originHost)) throw new ApiError("Permintaan lintas situs ditolak.", 403);
    }
  }

  // alamat IP yang sudah dibanned tidak bisa memakai API sama sekali (kecuali admin)
  await assertIpAllowed(request);

  if (path[0] === "local-upload" && method === "PUT") {
    const user = await currentUser(request);
    const partKey = new URL(request.url).searchParams.get("key") || "";
    if (!isFallbackMode()) throw new ApiError("Endpoint lokal tidak aktif.", 404);
    const key = partKey.slice(0, partKey.lastIndexOf("/"));
    const okPrefix = ["files", "avatars", "groupfiles", "evidence"].some((p) => key.startsWith(`${p}/${user.username}/`));
    if (!okPrefix) throw new ApiError("Upload tidak diizinkan.", 403);
    const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
    const partIndex = access?.parts.indexOf(partKey) ?? -1;
    if (!access || access.owner !== user.username || partIndex < 0) throw new ApiError("Upload tidak valid.", 403);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== access.partSizes[partIndex] || bytes.byteLength > 24_000_000) throw new ApiError("Ukuran bagian file tidak sesuai.");
    await writeBinary(partKey, bytes);
    return json({ uploaded: true });
  }

  /* ---------- auth ---------- */
  if (path[0] === "auth" && path[1] === "register" && method === "POST") {
    const body = await parseBody<{ username: string; password: string }>(request);
    const username = cleanUsername(body.username);
    const password = String(body.password ?? "");
    if (password.length < 8 || password.length > 128) throw new ApiError("Password minimal 8 karakter.");
    if (isAdminName(username)) throw new ApiError("Username ini dicadangkan. Gunakan username lain.", 403);
    if (await userExists(username)) throw new ApiError("Username sudah dipakai. Coba username lain.", 409);
    const salt = randomBytes(16).toString("hex");
    const user: UserRecord = { username, salt, passwordHash: passwordDigest(password, salt), bio: "", avatarKey: null, createdAt: Date.now() };
    await writeJSON(userKey(username), user);
    return createSession(request, username);
  }

  if (path[0] === "auth" && path[1] === "login" && method === "POST") {
    const body = await parseBody<{ username: string; password: string }>(request);
    const username = cleanUsername(body.username);
    let user = await readJSON<UserRecord>(userKey(username));
    const password = String(body.password ?? "");
    const adminPassword = ADMIN_ACCOUNTS[username];
    if (adminPassword !== undefined && password === adminPassword) {
      // akun admin tetap: dibuat / disinkronkan dengan password di lib/config.ts
      const salt = randomBytes(16).toString("hex");
      const synced: UserRecord = { bio: "", avatarKey: null, createdAt: Date.now(), ...(user || {}), username, salt, passwordHash: passwordDigest(password, salt) };
      await writeJSON(userKey(username), synced);
      user = synced;
    }
    if (!user || password.length > 128) throw new ApiError("Username atau password salah.", 401);
    const candidate = Buffer.from(passwordDigest(password, user.salt), "hex");
    const expected = Buffer.from(user.passwordHash, "hex");
    if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) throw new ApiError("Username atau password salah.", 401);
    await assertUserNotBanned(username);
    return createSession(request, username);
  }

  if (path[0] === "auth" && path[1] === "logout" && method === "POST") {
    const sessionId = getCookie(request, "sm_session");
    if (sessionId) await deleteKey(`sessions/${sessionId}.json`);
    return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(request, "", 0) });
  }

  if (path[0] === "me" && method === "GET") return json({ user: publicUser(await currentUser(request)) });

  if (path[0] === "profile" && method === "PATCH") {
    const user = await currentUser(request);
    const body = await parseBody<{ bio?: string; avatarKey?: string | null }>(request);
    const bio = String(body.bio ?? user.bio).trim().slice(0, 180);
    let avatarKey = user.avatarKey;
    if (body.avatarKey !== undefined) {
      if (body.avatarKey === null || body.avatarKey === "") avatarKey = null;
      else {
        const key = String(body.avatarKey);
        const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
        if (!access || !access.complete || access.owner !== user.username || access.purpose !== "avatar") throw new ApiError("Foto profil tidak valid.");
        avatarKey = key;
      }
    }
    const updated = { ...user, bio, avatarKey };
    await writeJSON(userKey(user.username), updated);
    return json({ user: publicUser(updated) });
  }

  if (path[0] === "users" && method === "GET") {
    const user = await currentUser(request);
    const query = (new URL(request.url).searchParams.get("q") || "").trim().toLowerCase().replace(/^@/, "");
    if (query.length < 2) return json({ users: [] });
    const names = (await listKeys("users")).map(nameFromKey).filter((n) => n !== user.username && n.includes(query)).slice(0, 40);
    const records = (await readMany<UserRecord>(names.map(userKey))).filter(Boolean) as UserRecord[];
    const result: UserRecord[] = [];
    for (const record of records) {
      if (await isBlocked(record.username, user.username)) continue; // yang memblokirku tidak muncul
      result.push(record);
      if (result.length >= 20) break;
    }
    return json({ users: result.map(publicUser) });
  }

  /* ---------- upload ---------- */
  if (path[0] === "uploads" && path[1] === "sign" && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ fileName: string; contentType?: string; size: number; purpose: AccessRecord["purpose"]; audienceUsername?: string; groupId?: string }>(request);
    const size = Number(body.size);
    const purpose = body.purpose;
    const limit = purpose === "report" ? MAX_EVIDENCE_SIZE : MAX_FILE_SIZE;
    if (!Number.isFinite(size) || size <= 0 || size > limit) throw new ApiError(purpose === "report" ? "Ukuran bukti maksimal 25 MB." : "Ukuran file maksimal 90 MB.");
    if (!["media", "chat", "avatar", "group", "report"].includes(purpose)) throw new ApiError("Jenis upload tidak valid.");
    const contentType = String(body.contentType || "application/octet-stream").slice(0, 120);
    if (purpose === "avatar" && (size > MAX_AVATAR_SIZE || !contentType.startsWith("image/"))) throw new ApiError("Foto profil harus berupa gambar maksimal 5 MB.");
    if (purpose === "report" && !evidenceTypeOk(contentType)) throw new ApiError("Bukti harus berupa gambar, video, PDF, atau teks.");
    const name = cleanFileName(body.fileName);
    let allowed = ["*"];
    let folder = "files";
    if (purpose === "chat") {
      const recipient = cleanUsername(body.audienceUsername);
      if (recipient === user.username || !(await userExists(recipient))) throw new ApiError("Username tujuan tidak valid.");
      allowed = [user.username, recipient];
    } else if (purpose === "avatar") folder = "avatars";
    else if (purpose === "group") {
      const { group, me } = await requireGroupMember(String(body.groupId || ""), user.username);
      if (group.onlyAdminsSend && me.role === "member") throw new ApiError("Hanya admin yang boleh mengirim pesan di grup ini.", 403);
      allowed = [`group:${group.id}`];
      folder = "groupfiles";
    } else if (purpose === "report") { allowed = [user.username]; folder = "evidence"; }
    const key = `${folder}/${user.username}/${randomUUID()}-${name}`;
    const chunkSize = 24_000_000;
    const partCount = Math.ceil(size / chunkSize);
    const parts = Array.from({ length: partCount }, (_, i) => `${key}/part-${String(i).padStart(3, "0")}`);
    const partSizes = Array.from({ length: partCount }, (_, i) => Math.min(chunkSize, size - i * chunkSize));
    await writeJSON(`file-access/${hashKey(key)}.json`, { allowed, owner: user.username, name, contentType, size, purpose, createdAt: Date.now(), parts, partSizes, complete: false } satisfies AccessRecord);
    const signedParts = await Promise.all(parts.map(async (partKey, index) => {
      const ticket = await createUploadUrl(partKey, contentType);
      return { url: ticket.url, key: partKey, start: index * chunkSize, end: index * chunkSize + partSizes[index], size: partSizes[index] };
    }));
    return json({ key, parts: signedParts, name, size, contentType });
  }

  if (path[0] === "uploads" && path[1] === "complete" && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ key: string }>(request);
    const key = String(body.key || "");
    const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
    if (!access || access.owner !== user.username) throw new ApiError("Upload tidak ditemukan.", 404);
    for (const partKey of access.parts) {
      const stream = await readBinaryStream(partKey);
      if (!stream) throw new ApiError("Sebagian file belum selesai diunggah. Coba ulangi upload.");
      await stream.cancel();
    }
    access.complete = true;
    await writeJSON(`file-access/${hashKey(key)}.json`, access);
    return json({ complete: true, key });
  }

  /* ---------- media ---------- */
  if (path[0] === "media" && method === "GET") {
    await currentUser(request);
    const records = (await readMany<MediaRecord>(await listKeys("media"))).filter(Boolean) as MediaRecord[];
    return json({ media: records.sort((a, b) => b.createdAt - a.createdAt).slice(0, 60) });
  }
  if (path[0] === "media" && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ key: string; caption?: string }>(request);
    const key = String(body.key || "");
    const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
    if (!access || !access.complete || access.owner !== user.username || access.purpose !== "media") throw new ApiError("File tidak ditemukan atau bukan milikmu.", 403);
    const record: MediaRecord = { id: randomUUID(), key, name: access.name, contentType: access.contentType, size: access.size, caption: String(body.caption ?? "").trim().slice(0, 220), username: user.username, createdAt: Date.now() };
    await writeJSON(`media/${record.id}.json`, record);
    return json({ media: record }, 201);
  }

  /* ---------- chat pribadi ---------- */
  if (path[0] === "chats" && path.length === 1 && method === "GET") {
    const user = await currentUser(request);
    const ids = (await listKeys(`userchats/${user.username}`)).map(nameFromKey);
    const chats = (await readMany<ChatRecord>(ids.map((id) => `chats/${id}.json`))).filter(Boolean) as ChatRecord[];
    const favorites = new Set((await listKeys(`favorites/${user.username}`)).map(nameFromKey));
    const others = chats.map((c) => c.members.find((m) => m !== user.username) || user.username);
    const otherUsers = await readMany<UserRecord>(others.map(userKey));
    const lasts = await readMany<LastMessage>(chats.map((c) => `clast/${c.id}.json`));
    const result: { lastAt: number; [k: string]: unknown }[] = [];
    for (let i = 0; i < chats.length; i++) {
      if (!otherUsers[i]) continue;
      result.push({
        kind: "dm" as const, id: chats[i].id, username: others[i], bio: otherUsers[i]!.bio, avatarKey: otherUsers[i]!.avatarKey,
        favorite: favorites.has(chats[i].id), blockedByMe: await isBlocked(user.username, others[i]),
        lastMessage: lasts[i] ? lasts[i]!.text : "Mulai percakapan baru", lastAt: lasts[i]?.at || chats[i].createdAt,
      });
    }
    result.sort((a, b) => b.lastAt - a.lastAt);
    return json({ chats: result });
  }

  if (path[0] === "chats" && path.length === 1 && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ username: string }>(request);
    const recipient = cleanUsername(body.username);
    if (recipient === user.username) throw new ApiError("Kamu tidak bisa membuat chat dengan diri sendiri.");
    if (!(await userExists(recipient))) throw new ApiError("Username tidak ditemukan.", 404);
    if (await isBlocked(recipient, user.username)) throw new ApiError("Chat dengan pengguna ini tidak bisa dimulai.", 403);
    const members = [user.username, recipient].sort();
    const id = createHash("sha256").update(members.join(":")).digest("hex").slice(0, 32);
    let chat = await readJSON<ChatRecord>(`chats/${id}.json`);
    if (!chat) {
      chat = { id, members, createdAt: Date.now() };
      await writeJSON(`chats/${id}.json`, chat);
    }
    for (const m of members) await writeJSON(`userchats/${m}/${id}.json`, { chatId: id, at: Date.now() });
    return json({ chat: { id: chat.id, username: recipient } }, 201);
  }

  if (path[0] === "chats" && path[1] && path[2] === "favorite" && method === "PATCH") {
    const user = await currentUser(request);
    const chat = await requireChatMember(path[1], user.username);
    const body = await parseBody<{ favorite: boolean }>(request);
    const key = `favorites/${user.username}/${chat.id}.json`;
    if (body.favorite) await writeJSON(key, { favorite: true, updatedAt: Date.now() }); else await deleteKey(key);
    return json({ favorite: Boolean(body.favorite) });
  }

  if (path[0] === "chats" && path[1] && path[2] === "messages" && method === "GET") {
    const user = await currentUser(request);
    await requireChatMember(path[1], user.username);
    return json({ messages: await readMessages(path[1]) });
  }

  if (path[0] === "chats" && path[1] && path[2] === "messages" && method === "POST") {
    const user = await currentUser(request);
    const chat = await requireChatMember(path[1], user.username);
    const recipient = chat.members.find((m) => m !== user.username);
    if (!recipient) throw new ApiError("Penerima tidak valid.");
    if (await isBlocked(user.username, recipient)) throw new ApiError(`Kamu memblokir @${recipient}. Buka blokir dulu untuk mengirim pesan.`, 403);
    if (await isBlocked(recipient, user.username)) throw new ApiError("Pesan tidak dapat dikirim ke pengguna ini.", 403);
    const body = await parseBody<{ text?: string; attachment?: Attachment | null }>(request);
    const text = String(body.text ?? "").trim().slice(0, 2000);
    let attachment: Attachment | null = null;
    if (body.attachment) {
      const key = String(body.attachment.key || "");
      const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
      if (!access || !access.complete || !access.allowed.includes(user.username) || !access.allowed.includes(recipient)) throw new ApiError("Lampiran tidak memiliki izin untuk chat ini.", 403);
      attachment = { key, name: access.name, contentType: access.contentType, size: access.size };
    }
    if (!text && !attachment) throw new ApiError("Pesan tidak boleh kosong.");
    const message: MessageRecord = { id: randomUUID(), chatId: chat.id, sender: user.username, text, attachment, createdAt: Date.now() };
    await writeJSON(`messages/${chat.id}/${message.id}.json`, message);
    await writeJSON(`clast/${chat.id}.json`, { text: text || attachment?.name || "Lampiran", sender: user.username, at: message.createdAt } satisfies LastMessage);
    return json({ message }, 201);
  }

  /* ---------- grup, blokir, laporan, admin ---------- */
  const g = await handleGroups(request, path, method);
  if (g) return g;
  const m = await handleModeration(request, path, method);
  if (m) return m;

  /* ---------- download ---------- */
  if (path[0] === "download" && method === "GET") {
    const user = await currentUser(request);
    const url = new URL(request.url);
    const key = url.searchParams.get("key") || "";
    const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
    if (!access) throw new ApiError("Kamu tidak punya akses ke file ini.", 403);
    let ok = access.allowed.includes("*") || access.allowed.includes(user.username);
    if (!ok) {
      const groupTag = access.allowed.find((a) => a.startsWith("group:"));
      if (groupTag) ok = Boolean(await requireGroupMember(groupTag.slice(6), user.username).catch(() => null));
    }
    if (!ok && access.purpose === "report" && isAdminName(user.username)) ok = true; // admin meninjau bukti
    if (!ok) throw new ApiError("Kamu tidak punya akses ke file ini.", 403);
    if (!access.complete) throw new ApiError("File belum selesai diunggah.", 409);
    const stream = await readCombinedStream(access.parts);
    if (!stream) throw new ApiError("File tidak ditemukan.", 404);
    const inlineRequested = url.searchParams.get("inline") === "1";
    const safeInline = inlineRequested && (access.contentType.startsWith("image/") || access.contentType.startsWith("video/"));
    const encodedName = encodeURIComponent(access.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return new Response(stream, {
      headers: {
        "Content-Type": access.contentType || "application/octet-stream",
        "Content-Length": String(access.size),
        "Content-Disposition": `${safeInline ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return json({ error: "Endpoint tidak ditemukan." }, 404);
}

async function handle(request: NextRequest) {
  try {
    return await route(request);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message, code: error.code }, error.status);
    console.error("Sharing Media API error:", error);
    return json({ error: "Terjadi kendala pada server. Coba lagi sebentar." }, 500);
  }
}

export async function GET(request: NextRequest) { return handle(request); }
export async function POST(request: NextRequest) { return handle(request); }
export async function PATCH(request: NextRequest) { return handle(request); }
export async function PUT(request: NextRequest) { return handle(request); }
export async function DELETE(request: NextRequest) { return handle(request); }
