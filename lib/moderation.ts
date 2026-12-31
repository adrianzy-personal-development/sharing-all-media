import { randomUUID } from "node:crypto";
import {
  ApiError, cleanUsername, currentUser, getClientIp, hashKey, ipId, isAdminName, json, nameFromKey, parseBody,
  requireAdmin, userKey, type AccessRecord, type IpBan, type ReportRecord, type UserBan, type UserRecord,
} from "./core";
import { deleteKey, listKeys, readJSON, readMany, writeJSON } from "./store";
import { removeUserFromAllGroups } from "./groups";

export const REPORT_CATEGORIES = ["spam", "penipuan", "pelecehan", "konten-terlarang", "lainnya"] as const;
const MAX_PENDING_PER_REPORTER = 5;

export function evidenceTypeOk(contentType: string) {
  return contentType.startsWith("image/") || contentType.startsWith("video/") || contentType === "application/pdf" || contentType === "text/plain";
}

export async function handleModeration(request: Request, path: string[], method: string): Promise<Response | null> {
  /* ================= BLOKIR ================= */
  if (path[0] === "blocks") {
    const user = await currentUser(request);
    if (path.length === 1 && method === "GET") {
      const keys = await listKeys(`blocks/${user.username}`);
      const names = keys.map(nameFromKey);
      const users = await readMany<UserRecord>(names.map(userKey));
      return json({ blocks: names.map((username, i) => ({ username, avatarKey: users[i]?.avatarKey || null, bio: users[i]?.bio || "" })) });
    }
    if (path.length === 1 && method === "POST") {
      const body = await parseBody<{ username: string }>(request);
      const target = cleanUsername(body.username);
      if (target === user.username) throw new ApiError("Kamu tidak bisa memblokir diri sendiri.");
      if (!(await readJSON(userKey(target)))) throw new ApiError("Username tidak ditemukan.", 404);
      await writeJSON(`blocks/${user.username}/${target}.json`, { at: Date.now() });
      return json({ blocked: true, username: target }, 201);
    }
    if (path.length === 2 && method === "DELETE") {
      await deleteKey(`blocks/${user.username}/${cleanUsername(path[1])}.json`);
      return json({ blocked: false });
    }
  }

  /* ================= LAPORAN (user) ================= */
  if (path[0] === "reports" && path.length === 1 && method === "POST") {
    const user = await currentUser(request);
    const body = await parseBody<{ username: string; category: string; reason: string; evidenceKey: string }>(request);
    const target = cleanUsername(body.username);
    const category = String(body.category || "");
    const reason = String(body.reason ?? "").trim();
    if (target === user.username) throw new ApiError("Kamu tidak bisa melaporkan diri sendiri.");
    if (!(await readJSON(userKey(target)))) throw new ApiError("Username yang dilaporkan tidak ditemukan.", 404);
    if (isAdminName(target)) throw new ApiError("Akun admin tidak bisa dilaporkan lewat menu ini.", 403);
    if (!(REPORT_CATEGORIES as readonly string[]).includes(category)) throw new ApiError("Pilih kategori laporan.");
    if (reason.length < 10) throw new ApiError("Teks laporan wajib diisi (minimal 10 karakter).");
    if (reason.length > 1000) throw new ApiError("Teks laporan maksimal 1000 karakter.");
    const evidenceKey = String(body.evidenceKey || "");
    if (!evidenceKey) throw new ApiError("Bukti wajib dilampirkan (gambar, video, atau PDF).");
    const access = await readJSON<AccessRecord>(`file-access/${hashKey(evidenceKey)}.json`);
    if (!access || !access.complete || access.owner !== user.username || access.purpose !== "report") throw new ApiError("Bukti tidak valid. Unggah ulang buktinya.");
    if (!evidenceTypeOk(access.contentType)) throw new ApiError("Bukti harus berupa gambar, video, PDF, atau teks.");
    if (await readJSON(`reportpairs/${user.username}/${target}.json`)) throw new ApiError("Laporanmu untuk user ini masih menunggu ditinjau admin.", 409);
    if ((await listKeys(`reportpairs/${user.username}`)).length >= MAX_PENDING_PER_REPORTER) throw new ApiError("Terlalu banyak laporan yang masih menunggu. Tunggu admin meninjau dulu.", 429);
    const report: ReportRecord = {
      id: randomUUID(), reporter: user.username, target, category, reason,
      evidence: { key: evidenceKey, name: access.name, contentType: access.contentType, size: access.size },
      status: "pending", createdAt: Date.now(),
    };
    await writeJSON(`reports/${report.id}.json`, report);
    await writeJSON(`reportpairs/${user.username}/${target}.json`, { reportId: report.id });
    return json({ report: { id: report.id, status: report.status } }, 201);
  }

  /* ================= DASHBOARD ADMIN ================= */
  if (path[0] === "admin") {
    const admin = await requireAdmin(request);

    if (path[1] === "overview" && method === "GET") {
      const reports = (await readMany<ReportRecord>(await listKeys("reports"))).filter(Boolean) as ReportRecord[];
      return json({
        pending: reports.filter((r) => r.status === "pending").length,
        confirmed: reports.filter((r) => r.status === "confirmed").length,
        rejected: reports.filter((r) => r.status === "rejected").length,
        bannedUsers: (await listKeys("bans/users")).length,
        bannedIps: (await listKeys("bans/ip")).length,
        users: (await listKeys("users")).length,
      });
    }

    if (path[1] === "reports" && path.length === 2 && method === "GET") {
      const status = new URL(request.url).searchParams.get("status") || "pending";
      const reports = ((await readMany<ReportRecord>(await listKeys("reports"))).filter(Boolean) as ReportRecord[])
        .filter((r) => status === "all" || r.status === status)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100);
      const targets = await readMany<UserRecord>(reports.map((r) => userKey(r.target)));
      const banned = await readMany<UserBan>(reports.map((r) => `bans/users/${r.target}.json`));
      return json({
        reports: reports.map((r, i) => ({
          ...r,
          targetIps: (targets[i]?.ips || []).map((e) => e.ip),
          targetLastIp: targets[i]?.lastIp || null,
          targetBanned: Boolean(banned[i]),
        })),
      });
    }

    if (path[1] === "reports" && path[2] && path[3] === "confirm" && method === "POST") {
      const body = await parseBody<{ note?: string }>(request);
      const report = await readJSON<ReportRecord>(`reports/${path[2]}.json`);
      if (!report) throw new ApiError("Laporan tidak ditemukan.", 404);
      if (report.status !== "pending") throw new ApiError("Laporan ini sudah ditinjau.", 409);
      const target = await readJSON<UserRecord>(userKey(report.target));
      const candidates = Array.from(new Set([target?.lastIp, ...(target?.ips || []).map((e) => e.ip)].filter(Boolean) as string[]));
      const myIp = getClientIp(request);
      const bannedIps: string[] = [];
      const skippedIps: string[] = [];
      for (const ip of candidates) {
        if (ip === "unknown" || ip === myIp) { skippedIps.push(ip); continue; } // jangan sampai admin mengunci dirinya sendiri
        await writeJSON(`bans/ip/${ipId(ip)}.json`, { ip, username: report.target, reportId: report.id, bannedBy: admin.username, createdAt: Date.now() } satisfies IpBan);
        bannedIps.push(ip);
      }
      await writeJSON(`bans/users/${report.target}.json`, { username: report.target, reportId: report.id, reason: `${report.category}: ${report.reason}`.slice(0, 300), bannedBy: admin.username, createdAt: Date.now() } satisfies UserBan);
      await removeUserFromAllGroups(report.target).catch(() => {});
      const done: ReportRecord = { ...report, status: "confirmed", reviewedBy: admin.username, reviewedAt: Date.now(), note: String(body.note ?? "").trim().slice(0, 300), bannedIps, skippedIps };
      await writeJSON(`reports/${report.id}.json`, done);
      await deleteKey(`reportpairs/${report.reporter}/${report.target}.json`);
      return json({ report: done });
    }

    if (path[1] === "reports" && path[2] && path[3] === "reject" && method === "POST") {
      const body = await parseBody<{ note?: string }>(request);
      const report = await readJSON<ReportRecord>(`reports/${path[2]}.json`);
      if (!report) throw new ApiError("Laporan tidak ditemukan.", 404);
      if (report.status !== "pending") throw new ApiError("Laporan ini sudah ditinjau.", 409);
      const done: ReportRecord = { ...report, status: "rejected", reviewedBy: admin.username, reviewedAt: Date.now(), note: String(body.note ?? "").trim().slice(0, 300) };
      await writeJSON(`reports/${report.id}.json`, done);
      await deleteKey(`reportpairs/${report.reporter}/${report.target}.json`);
      return json({ report: done });
    }

    if (path[1] === "bans" && path.length === 2 && method === "GET") {
      const userKeys = await listKeys("bans/users");
      const ipKeys = await listKeys("bans/ip");
      const users = (await readMany<UserBan>(userKeys)).filter(Boolean) as UserBan[];
      const ips = (await readMany<IpBan>(ipKeys)).filter(Boolean) as IpBan[];
      return json({
        users: users.sort((a, b) => b.createdAt - a.createdAt),
        ips: ips.sort((a, b) => b.createdAt - a.createdAt).map((b) => ({ ...b, id: ipId(b.ip) })),
      });
    }
    if (path[1] === "bans" && path[2] === "user" && path[3] && method === "DELETE") {
      await deleteKey(`bans/users/${cleanUsername(path[3])}.json`);
      return json({ ok: true });
    }
    if (path[1] === "bans" && path[2] === "ip" && path[3] && method === "DELETE") {
      if (!/^[a-f0-9]{32}$/.test(path[3])) throw new ApiError("ID IP tidak valid.");
      await deleteKey(`bans/ip/${path[3]}.json`);
      return json({ ok: true });
    }
    return json({ error: "Endpoint admin tidak ditemukan." }, 404);
  }

  return null;
}

