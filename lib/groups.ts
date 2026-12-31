import { randomBytes, randomUUID } from "node:crypto";
import {
  ApiError, currentUser, groupKey, isBlocked, json, nameFromKey, parseBody, userKey,
  type Attachment, type AccessRecord, type GroupMember, type GroupMessage, type GroupRecord, type LastMessage, type UserRecord, cleanUsername, hashKey,
} from "./core";
import { deleteKey, listKeys, readJSON, readMany, writeJSON } from "./store";

const MAX_MEMBERS = 256;

const newCode = () => randomBytes(8).toString("base64url").replace(/[-_]/g, "x").slice(0, 10).toUpperCase();
const isAdminRole = (m?: GroupMember | null) => Boolean(m && (m.role === "owner" || m.role === "admin"));

async function loadGroup(id: string): Promise<GroupRecord> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new ApiError("Grup tidak ditemukan.", 404);
  const group = await readJSON<GroupRecord>(groupKey(id));
  if (!group) throw new ApiError("Grup tidak ditemukan.", 404);
  return group;
}
export async function requireGroupMember(id: string, username: string) {
  const group = await loadGroup(id);
  const me = group.members.find((m) => m.username === username);
  if (!me) throw new ApiError("Kamu bukan anggota grup ini.", 403);
  return { group, me };
}

async function pushSystem(group: GroupRecord, text: string) {
  const msg: GroupMessage = { id: randomUUID(), groupId: group.id, sender: "system", text, attachment: null, system: true, deleted: false, createdAt: Date.now() };
  await writeJSON(`gmessages/${group.id}/${msg.id}.json`, msg);
  await writeJSON(`glast/${group.id}.json`, { text, sender: "", at: msg.createdAt } satisfies LastMessage);
}

async function membersView(group: GroupRecord) {
  const users = await readMany<UserRecord>(group.members.map((m) => userKey(m.username)));
  return group.members.map((m, i) => ({ username: m.username, role: m.role, joinedAt: m.joinedAt, bio: users[i]?.bio || "", avatarKey: users[i]?.avatarKey || null }));
}

async function groupView(group: GroupRecord, viewer: string) {
  const me = group.members.find((m) => m.username === viewer)!;
  return {
    id: group.id, name: group.name, description: group.description, avatarKey: group.avatarKey, createdAt: group.createdAt,
    createdBy: group.createdBy, onlyAdminsSend: group.onlyAdminsSend, onlyAdminsEdit: group.onlyAdminsEdit,
    myRole: me.role, inviteCode: isAdminRole(me) ? group.inviteCode : null, members: await membersView(group),
  };
}

async function saveGroup(group: GroupRecord) { await writeJSON(groupKey(group.id), group); }
async function indexMember(groupId: string, username: string) { await writeJSON(`usergroups/${username}/${groupId}.json`, { groupId, at: Date.now() }); }
async function unindexMember(groupId: string, username: string) { await deleteKey(`usergroups/${username}/${groupId}.json`); }

async function setInvite(group: GroupRecord) {
  if (group.inviteCode) await deleteKey(`invites/${group.inviteCode}.json`);
  group.inviteCode = newCode();
  await writeJSON(`invites/${group.inviteCode}.json`, { groupId: group.id });
}

async function validateAvatar(key: unknown, username: string) {
  const k = String(key || "");
  const access = await readJSON<AccessRecord>(`file-access/${hashKey(k)}.json`);
  if (!access || !access.complete || access.owner !== username || access.purpose !== "avatar") throw new ApiError("Foto grup tidak valid.");
  return k;
}

/** Keluarkan user dari semua grup (dipakai saat akun dibanned). */
export async function removeUserFromAllGroups(username: string) {
  const keys = await listKeys(`usergroups/${username}`);
  for (const key of keys) {
    const id = nameFromKey(key);
    const group = await readJSON<GroupRecord>(groupKey(id));
    await unindexMember(id, username);
    if (!group) continue;
    const wasOwner = group.members.find((m) => m.username === username)?.role === "owner";
    group.members = group.members.filter((m) => m.username !== username);
    if (group.members.length === 0) { await deleteGroup(group); continue; }
    if (wasOwner) { const next = group.members.find((m) => m.role === "admin") || group.members[0]; next.role = "owner"; }
    await saveGroup(group);
    await pushSystem(group, `@${username} dikeluarkan oleh sistem`);
  }
}

async function deleteGroup(group: GroupRecord) {
  for (const key of await listKeys(`gmessages/${group.id}`)) await deleteKey(key);
  await deleteKey(`glast/${group.id}.json`);
  if (group.inviteCode) await deleteKey(`invites/${group.inviteCode}.json`);
  await deleteKey(groupKey(group.id));
}

export async function handleGroups(request: Request, path: string[], method: string): Promise<Response | null> {
  if (path[0] !== "groups") return null;

  /* daftar grup milikku */
  if (path.length === 1 && method === "GET") {
    const user = await currentUser(request);
    const ids = (await listKeys(`usergroups/${user.username}`)).map(nameFromKey);
    const groups = (await readMany<GroupRecord>(ids.map(groupKey))).filter(Boolean) as GroupRecord[];
    const lasts = await readMany<LastMessage>(groups.map((g) => `glast/${g.id}.json`));
    const favs = new Set((await listKeys(`favorites/${user.username}`)).map(nameFromKey));
    const items = groups.map((g, i) => ({
      kind: "group" as const, id: g.id, name: g.name, avatarKey: g.avatarKey, memberCount: g.members.length,
      myRole: g.members.find((m) => m.username === user.username)?.role || "member", onlyAdminsSend: g.onlyAdminsSend,
      favorite: favs.has(g.id),
      lastMessage: lasts[i] ? (lasts[i]!.sender ? `${lasts[i]!.sender}: ${lasts[i]!.text}` : lasts[i]!.text) : "Grup baru dibuat",
      lastAt: lasts[i]?.at || g.createdAt,
    })).sort((a, b) => b.lastAt - a.lastAt);
    return json({ groups: items });
  }

  /* buat grup */
  if (path.length === 1 && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ name: string; description?: string; members?: string[] }>(request);
    const name = String(body.name ?? "").trim().slice(0, 40);
    if (name.length < 2) throw new ApiError("Nama grup minimal 2 karakter.");
    const wanted = Array.from(new Set((body.members || []).map((m) => cleanUsername(m)))).filter((m) => m !== user.username).slice(0, MAX_MEMBERS - 1);
    const members: GroupMember[] = [{ username: user.username, role: "owner", joinedAt: Date.now() }];
    const skipped: string[] = [];
    for (const username of wanted) {
      const exists = await readJSON<UserRecord>(userKey(username));
      if (!exists || (await isBlocked(username, user.username))) { skipped.push(username); continue; }
      members.push({ username, role: "member", joinedAt: Date.now() });
    }
    const group: GroupRecord = {
      id: randomUUID(), name, description: String(body.description ?? "").trim().slice(0, 200), avatarKey: null, members,
      createdBy: user.username, createdAt: Date.now(), onlyAdminsSend: false, onlyAdminsEdit: false, inviteCode: "",
    };
    await setInvite(group);
    await saveGroup(group);
    for (const m of members) await indexMember(group.id, m.username);
    await pushSystem(group, `@${user.username} membuat grup “${name}”`);
    return json({ group: await groupView(group, user.username), skipped }, 201);
  }

  /* gabung lewat kode undangan */
  if (path[1] === "join" && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ code: string }>(request);
    const code = String(body.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const invite = code ? await readJSON<{ groupId: string }>(`invites/${code}.json`) : null;
    if (!invite) throw new ApiError("Kode undangan tidak valid atau sudah diganti.", 404);
    const group = await loadGroup(invite.groupId);
    if (group.members.some((m) => m.username === user.username)) return json({ group: await groupView(group, user.username) });
    if (group.members.length >= MAX_MEMBERS) throw new ApiError("Grup sudah penuh.");
    group.members.push({ username: user.username, role: "member", joinedAt: Date.now() });
    await saveGroup(group);
    await indexMember(group.id, user.username);
    await pushSystem(group, `@${user.username} bergabung lewat tautan undangan`);
    return json({ group: await groupView(group, user.username) }, 201);
  }

  const id = path[1];
  if (!id) return null;

  /* info grup */
  if (path.length === 2 && method === "GET") {
    const user = await currentUser(request);
    const { group } = await requireGroupMember(id, user.username);
    return json({ group: await groupView(group, user.username) });
  }

  /* ubah info / pengaturan */
  if (path.length === 2 && method === "PATCH") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    const body = await parseBody<{ name?: string; description?: string; avatarKey?: string | null; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }>(request);
    const admin = isAdminRole(me);
    const wantsInfo = body.name !== undefined || body.description !== undefined || body.avatarKey !== undefined;
    if (wantsInfo && group.onlyAdminsEdit && !admin) throw new ApiError("Hanya admin yang boleh mengubah info grup.", 403);
    if ((body.onlyAdminsSend !== undefined || body.onlyAdminsEdit !== undefined) && !admin) throw new ApiError("Hanya admin yang boleh mengubah pengaturan grup.", 403);
    if (body.name !== undefined) {
      const name = String(body.name).trim().slice(0, 40);
      if (name.length < 2) throw new ApiError("Nama grup minimal 2 karakter.");
      if (name !== group.name) { group.name = name; await pushSystem(group, `@${user.username} mengganti nama grup menjadi “${name}”`); }
    }
    if (body.description !== undefined) group.description = String(body.description).trim().slice(0, 200);
    if (body.avatarKey !== undefined) group.avatarKey = body.avatarKey ? await validateAvatar(body.avatarKey, user.username) : null;
    if (body.onlyAdminsSend !== undefined) group.onlyAdminsSend = Boolean(body.onlyAdminsSend);
    if (body.onlyAdminsEdit !== undefined) group.onlyAdminsEdit = Boolean(body.onlyAdminsEdit);
    await saveGroup(group);
    return json({ group: await groupView(group, user.username) });
  }

  /* tambah anggota */
  if (path[2] === "members" && path.length === 3 && method === "POST") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    if (!isAdminRole(me)) throw new ApiError("Hanya admin grup yang bisa menambah anggota.", 403);
    const body = await parseBody<{ username: string }>(request);
    const username = cleanUsername(body.username);
    if (group.members.some((m) => m.username === username)) throw new ApiError("User ini sudah ada di grup.");
    if (group.members.length >= MAX_MEMBERS) throw new ApiError("Grup sudah penuh.");
    if (!(await readJSON(userKey(username)))) throw new ApiError("Username tidak ditemukan.", 404);
    if (await isBlocked(username, user.username)) throw new ApiError("User ini tidak bisa ditambahkan.", 403);
    group.members.push({ username, role: "member", joinedAt: Date.now() });
    await saveGroup(group);
    await indexMember(group.id, username);
    await pushSystem(group, `@${user.username} menambahkan @${username}`);
    return json({ group: await groupView(group, user.username) }, 201);
  }

  /* keluarkan anggota */
  if (path[2] === "members" && path[3] && method === "DELETE") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    const target = group.members.find((m) => m.username === path[3]);
    if (!target) throw new ApiError("Anggota tidak ditemukan.", 404);
    if (!isAdminRole(me)) throw new ApiError("Hanya admin grup yang bisa mengeluarkan anggota.", 403);
    if (target.role === "owner") throw new ApiError("Pembuat grup tidak bisa dikeluarkan.", 403);
    if (target.role === "admin" && me.role !== "owner") throw new ApiError("Hanya pembuat grup yang bisa mengeluarkan admin.", 403);
    if (target.username === user.username) throw new ApiError("Gunakan menu “Keluar dari grup”.");
    group.members = group.members.filter((m) => m.username !== target.username);
    await saveGroup(group);
    await unindexMember(group.id, target.username);
    await pushSystem(group, `@${user.username} mengeluarkan @${target.username}`);
    return json({ group: await groupView(group, user.username) });
  }

  /* jadikan admin / cabut admin */
  if (path[2] === "admins" && path[3] && (method === "POST" || method === "DELETE")) {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    if (!isAdminRole(me)) throw new ApiError("Hanya admin grup yang bisa mengatur admin.", 403);
    const target = group.members.find((m) => m.username === path[3]);
    if (!target) throw new ApiError("Anggota tidak ditemukan.", 404);
    if (target.role === "owner") throw new ApiError("Peran pembuat grup tidak bisa diubah.", 403);
    if (method === "POST") {
      if (target.role === "admin") throw new ApiError("User ini sudah menjadi admin.");
      target.role = "admin";
      await pushSystem(group, `@${user.username} menjadikan @${target.username} admin grup`);
    } else {
      if (target.role !== "admin") throw new ApiError("User ini bukan admin.");
      target.role = "member";
      await pushSystem(group, `@${user.username} mencabut status admin @${target.username}`);
    }
    await saveGroup(group);
    return json({ group: await groupView(group, user.username) });
  }

  /* reset kode undangan */
  if (path[2] === "invite" && path[3] === "reset" && method === "POST") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    if (!isAdminRole(me)) throw new ApiError("Hanya admin yang bisa mengganti kode undangan.", 403);
    await setInvite(group);
    await saveGroup(group);
    return json({ group: await groupView(group, user.username) });
  }

  /* keluar grup */
  if (path[2] === "leave" && method === "POST") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    group.members = group.members.filter((m) => m.username !== user.username);
    await unindexMember(group.id, user.username);
    if (group.members.length === 0) { await deleteGroup(group); return json({ left: true, deleted: true }); }
    if (me.role === "owner") {
      const next = group.members.find((m) => m.role === "admin") || [...group.members].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      next.role = "owner";
      await pushSystem(group, `@${user.username} keluar. @${next.username} sekarang menjadi pembuat grup`);
    } else await pushSystem(group, `@${user.username} keluar dari grup`);
    await saveGroup(group);
    return json({ left: true });
  }

  /* favorit */
  if (path[2] === "favorite" && method === "PATCH") {
    const user = await currentUser(request);
    await requireGroupMember(id, user.username);
    const body = await parseBody<{ favorite: boolean }>(request);
    const key = `favorites/${user.username}/${id}.json`;
    if (body.favorite) await writeJSON(key, { favorite: true, updatedAt: Date.now() }); else await deleteKey(key);
    return json({ favorite: Boolean(body.favorite) });
  }

  /* pesan grup */
  if (path[2] === "messages" && path.length === 3 && method === "GET") {
    const user = await currentUser(request);
    await requireGroupMember(id, user.username);
    const keys = await listKeys(`gmessages/${id}`);
    const all = (await readMany<GroupMessage>(keys)).filter(Boolean) as GroupMessage[];
    return json({ messages: all.sort((a, b) => a.createdAt - b.createdAt).slice(-200) });
  }

  if (path[2] === "messages" && path.length === 3 && method === "POST") {
    const user = await currentUser(request);
    const { group, me } = await requireGroupMember(id, user.username);
    if (group.onlyAdminsSend && !isAdminRole(me)) throw new ApiError("Hanya admin yang boleh mengirim pesan di grup ini.", 403);
    const body = await parseBody<{ text?: string; attachment?: Attachment | null }>(request);
    const text = String(body.text ?? "").trim().slice(0, 2000);
    let attachment: Attachment | null = null;
    if (body.attachment) {
      const key = String(body.attachment.key || "");
      const access = await readJSON<AccessRecord>(`file-access/${hashKey(key)}.json`);
      if (!access || !access.complete || access.purpose !== "group" || access.owner !== user.username || !access.allowed.includes(`group:${group.id}`)) {
        throw new ApiError("Lampiran tidak memiliki izin untuk grup ini.", 403);
      }
      attachment = { key, name: access.name, contentType: access.contentType, size: access.size };
    }
    if (!text && !attachment) throw new ApiError("Pesan tidak boleh kosong.");
    const message: GroupMessage = { id: randomUUID(), groupId: group.id, sender: user.username, text, attachment, system: false, deleted: false, createdAt: Date.now() };
    await writeJSON(`gmessages/${group.id}/${message.id}.json`, message);
    await writeJSON(`glast/${group.id}.json`, { text: text || attachment?.name || "Lampiran", sender: user.username, at: message.createdAt } satisfies LastMessage);
    return json({ message }, 201);
  }

  /* hapus pesan (pengirim atau admin grup) */
  if (path[2] === "messages" && path[3] && method === "DELETE") {
    const user = await currentUser(request);
    const { me } = await requireGroupMember(id, user.username);
    const key = `gmessages/${id}/${path[3]}.json`;
    const message = await readJSON<GroupMessage>(key);
    if (!message || message.system) throw new ApiError("Pesan tidak ditemukan.", 404);
    if (message.sender !== user.username && !isAdminRole(me)) throw new ApiError("Kamu tidak bisa menghapus pesan ini.", 403);
    await writeJSON(key, { ...message, text: "", attachment: null, deleted: true });
    return json({ deleted: true });
  }

  return null;
}

