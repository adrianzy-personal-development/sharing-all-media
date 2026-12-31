import type { ReactNode } from "react";

export type PublicUser = { username: string; bio: string; avatarKey: string | null; createdAt: number; isAdmin?: boolean };
export type MediaItem = { id: string; key: string; name: string; contentType: string; size: number; caption: string; username: string; createdAt: number };
export type DmItem = { kind: "dm"; id: string; username: string; bio: string; avatarKey: string | null; favorite: boolean; blockedByMe: boolean; lastMessage: string; lastAt: number };
export type GroupItem = { kind: "group"; id: string; name: string; avatarKey: string | null; memberCount: number; myRole: "owner" | "admin" | "member"; onlyAdminsSend: boolean; favorite: boolean; lastMessage: string; lastAt: number };
export type ChatItem = DmItem | GroupItem;
export type Attachment = { key: string; name: string; contentType: string; size: number };
export type Message = { id: string; chatId?: string; groupId?: string; sender: string; text: string; attachment: Attachment | null; createdAt: number; system?: boolean; deleted?: boolean };
export type UploadTicket = { key: string; parts: { url: string; key: string; start: number; end: number; size: number }[]; name: string; size: number; contentType: string };
export type SearchUser = PublicUser;
export type GroupMemberView = { username: string; role: "owner" | "admin" | "member"; joinedAt: number; bio: string; avatarKey: string | null };
export type GroupInfo = { id: string; name: string; description: string; avatarKey: string | null; createdAt: number; createdBy: string; onlyAdminsSend: boolean; onlyAdminsEdit: boolean; myRole: "owner" | "admin" | "member"; inviteCode: string | null; members: GroupMemberView[] };
export type ReportItem = { id: string; reporter: string; target: string; category: string; reason: string; evidence: Attachment; status: "pending" | "confirmed" | "rejected"; createdAt: number; reviewedBy?: string; reviewedAt?: number; note?: string; bannedIps?: string[]; skippedIps?: string[]; targetIps: string[]; targetLastIp: string | null; targetBanned: boolean };

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: { ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...(init.headers || {}) },
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) { const err: any = new Error(data?.error || `Permintaan gagal (${response.status}).`); err.code = data?.code; throw err; }
  return data as T;
}

export function Icon({ name, size = 19 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6a7.5 7.5 0 1 1 17-3.5Z"/><path d="M8 11h8M8 14h5"/></>,
    user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 21a7 7 0 0 1 14 0"/></>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    upload: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></>,
    video: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></>,
    heart: <><path d="M20.8 8.8c0 5.2-8.8 10.2-8.8 10.2S3.2 14 3.2 8.8a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z"/></>,
    heartFill: <path d="M20.8 8.8c0 5.2-8.8 10.2-8.8 10.2S3.2 14 3.2 8.8a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z" fill="currentColor" stroke="currentColor"/>,
    send: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 18v3h16v-3"/></>,
    more: <><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></>,
    spark: <><path d="m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7Z"/></>,
    edit: <><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5Z"/><path d="m13.5 7 3.5 3.5"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    back: <><path d="m15 18-6-6 6-6"/></>,
    paperclip: <><path d="m8 12.5 6.8-6.8a3 3 0 0 1 4.2 4.2l-8.5 8.5a5 5 0 0 1-7.1-7.1l8.1-8.1"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>,
    logout: <><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
    ban: <><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></>,
    flag: <><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    trash: <><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/></>,
    link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></>,
    dash: <><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></>,
    userplus: <><circle cx="9" cy="8" r="3.5"/><path d="M3 21a6 6 0 0 1 12 0M19 8v6m-3-3h6"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
  };
  return <svg {...common}>{paths[name] || paths.file}</svg>;
}

export function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatDate(value: number) {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

export function initial(username: string) { return username?.slice(0, 1).toUpperCase() || "S"; }
export function fileKind(type: string, name: string) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (["apk", "aab", "exe", "msi", "dmg", "appimage"].includes(ext)) return "app";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  return "file";
}

export function Avatar({ username, avatarKey, size = "md" }: { username: string; avatarKey?: string | null; size?: "sm" | "md" | "lg" }) {
  const src = avatarKey ? `/api/download?key=${encodeURIComponent(avatarKey)}&inline=1` : "";
  return <span className={`avatar avatar-${size}`}>{src ? <img src={src} alt={`Foto profil ${username}`} /> : <span>{initial(username)}</span>}</span>;
}

export function FileVisual({ item, preview = false }: { item: { key: string; name: string; contentType: string; size: number }; preview?: boolean }) {
  const kind = fileKind(item.contentType, item.name);
  const src = `/api/download?key=${encodeURIComponent(item.key)}${preview ? "&inline=1" : ""}`;
  if (preview && kind === "image") return <img className="media-preview" src={src} alt={item.name} loading="lazy" />;
  if (preview && kind === "video") return <video className="media-preview" src={src} controls preload="metadata" />;
  const icon = kind === "image" ? "image" : kind === "video" ? "video" : kind === "app" ? "file" : "file";
  return <div className={`file-visual kind-${kind}`}><Icon name={icon} size={24} /><span>{kind === "app" ? "APP" : kind === "archive" ? "ZIP" : kind === "video" ? "VIDEO" : kind === "image" ? "IMAGE" : "FILE"}</span></div>;
}


export type UploadPurpose = "media" | "chat" | "avatar" | "group" | "report";

export async function uploadToStorage(
  file: File,
  purpose: UploadPurpose,
  extra: { audienceUsername?: string; groupId?: string } = {},
  onProgress?: (value: number) => void,
): Promise<UploadTicket> {
  const limit = purpose === "report" ? 25 * 1024 * 1024 : 90 * 1024 * 1024;
  if (file.size <= 0 || file.size > limit) throw new Error(purpose === "report" ? "Ukuran bukti maksimal 25 MB." : "Ukuran file maksimal 90 MB.");
  if (purpose === "avatar" && (file.size > 5 * 1024 * 1024 || !file.type.startsWith("image/"))) throw new Error("Foto harus berupa gambar maksimal 5 MB.");
  const ticket = await api<UploadTicket>("/api/uploads/sign", {
    method: "POST",
    body: JSON.stringify({ fileName: file.name, contentType: file.type || "application/octet-stream", size: file.size, purpose, ...extra }),
  });
  let completed = 0;
  await Promise.all(ticket.parts.map(async (part) => {
    const result = await fetch(part.url, {
      method: "PUT", body: file.slice(part.start, part.end),
      headers: { "Content-Type": file.type || "application/octet-stream" },
      credentials: part.url.startsWith("/") ? "same-origin" : "omit",
    });
    if (!result.ok) throw new Error(`Upload bagian file gagal (${result.status}). Periksa kapasitas storage EdgeOne.`);
    completed += 1;
    onProgress?.(Math.round((completed / ticket.parts.length) * 72) + 12);
  }));
  await api("/api/uploads/complete", { method: "POST", body: JSON.stringify({ key: ticket.key }) });
  onProgress?.(88);
  return ticket;
}
