"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Avatar, Icon, api, formatSize, uploadToStorage } from "./shared";
import type { GroupInfo, SearchUser } from "./shared";

type Notify = (message: string) => void;

export function Sheet({ eyebrow, title, onClose, children }: { eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet card-surface" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
          <button className="icon-action" onClick={onClose} aria-label="Tutup"><Icon name="close" size={17} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </section>
    </div>
  );
}

/** Kotak pencarian username yang dipakai di beberapa sheet. */
function UserPicker({ placeholder, onPick, exclude = [], notify }: { placeholder: string; onPick: (u: SearchUser) => void; exclude?: string[]; notify: Notify }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchUser[]>([]);
  useEffect(() => {
    const query = q.trim().toLowerCase();
    if (query.length < 2) { setResults([]); return; }
    const id = window.setTimeout(() => {
      api<{ users: SearchUser[] }>(`/api/users?q=${encodeURIComponent(query)}`).then((d) => setResults(d.users || [])).catch((e) => notify(e.message));
    }, 250);
    return () => window.clearTimeout(id);
  }, [q, notify]);
  const shown = results.filter((u) => !exclude.includes(u.username));
  return (
    <div className="picker">
      <div className="user-search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} /></div>
      {shown.length > 0 && <div className="search-results">{shown.map((u) => (
        <button type="button" key={u.username} className="search-result" onClick={() => { onPick(u); setQ(""); setResults([]); }}>
          <Avatar username={u.username} avatarKey={u.avatarKey} /><span><strong>@{u.username}</strong><small>{u.bio || "Belum ada bio"}</small></span><Icon name="plus" size={16} />
        </button>))}</div>}
    </div>
  );
}

/* ================= BUAT GRUP / GABUNG ================= */
export function CreateGroupSheet({ onClose, notify, onDone }: { onClose: () => void; notify: Notify; onDone: (groupId: string) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await api<{ group: GroupInfo; skipped: string[] }>("/api/groups", { method: "POST", body: JSON.stringify({ name, description, members }) });
      notify(data.skipped?.length ? `Grup dibuat. Dilewati: ${data.skipped.map((s) => "@" + s).join(", ")}` : "Grup berhasil dibuat.");
      onDone(data.group.id);
    } catch (err: any) { notify(err.message); } finally { setBusy(false); }
  }
  async function join(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const data = await api<{ group: GroupInfo }>("/api/groups/join", { method: "POST", body: JSON.stringify({ code }) });
      notify(`Berhasil bergabung ke ${data.group.name}.`);
      onDone(data.group.id);
    } catch (err: any) { notify(err.message); } finally { setBusy(false); }
  }
  return (
    <Sheet eyebrow="NEW GROUP" title="Buat grup" onClose={onClose}>
      <form onSubmit={create}>
        <label className="profile-label">Nama grup<input value={name} onChange={(e) => setName(e.target.value)} placeholder="contoh: Tim Berbagi" maxLength={40} required /></label>
        <label className="profile-label">Deskripsi (opsional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={200} placeholder="Tentang grup ini..." /></label>
        <div className="mini-label sheet-label">TAMBAH ANGGOTA ({members.length})</div>
        {members.length > 0 && <div className="chip-row">{members.map((m) => <button type="button" key={m} className="chip" onClick={() => setMembers(members.filter((x) => x !== m))}>@{m} <Icon name="close" size={12} /></button>)}</div>}
        <UserPicker placeholder="Cari username untuk ditambahkan" notify={notify} exclude={members} onPick={(u) => setMembers([...members, u.username])} />
        <button className="primary-button full-button" type="submit" disabled={busy || name.trim().length < 2}>{busy ? "Memproses..." : "Buat grup"}<Icon name="arrow" size={18} /></button>
      </form>
      <div className="sheet-divider" />
      <form onSubmit={join}>
        <div className="mini-label sheet-label">ATAU GABUNG DENGAN KODE UNDANGAN</div>
        <div className="inline-form"><input className="caption-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kode undangan" maxLength={16} /><button className="secondary-button" type="submit" disabled={busy || code.trim().length < 4}>Gabung</button></div>
      </form>
    </Sheet>
  );
}

/* ================= INFO GRUP ================= */
export function GroupInfoSheet({ groupId, me, notify, onClose, onChanged, onLeft, onOpenDm, onReport }: {
  groupId: string; me: string; notify: Notify; onClose: () => void; onChanged: () => void; onLeft: () => void;
  onOpenDm: (username: string) => void; onReport: (username: string) => void;
}) {
  const [info, setInfo] = useState<GroupInfo | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const load = useCallback(async () => {
    try { const d = await api<{ group: GroupInfo }>(`/api/groups/${groupId}`); setInfo(d.group); setName(d.group.name); setDescription(d.group.description); }
    catch (e: any) { notify(e.message); closeRef.current(); }
  }, [groupId, notify]);
  useEffect(() => { load(); }, [load]);

  async function act(fn: () => Promise<any>, okMessage?: string) {
    try { const d = await fn(); if (d?.group) { setInfo(d.group); } if (okMessage) notify(okMessage); onChanged(); }
    catch (e: any) { notify(e.message); }
  }
  if (!info) return <Sheet eyebrow="GROUP" title="Info grup" onClose={onClose}><div className="sheet-loading"><i /></div></Sheet>;

  const isAdmin = info.myRole !== "member";
  const canEditInfo = isAdmin || !info.onlyAdminsEdit;
  const patch = (body: object, msg?: string) => act(() => api<{ group: GroupInfo }>(`/api/groups/${groupId}`, { method: "PATCH", body: JSON.stringify(body) }), msg);

  async function changeAvatar(file?: File) {
    if (!file) return;
    try { const t = await uploadToStorage(file, "avatar"); await patch({ avatarKey: t.key }, "Foto grup diperbarui."); }
    catch (e: any) { notify(e.message); }
  }

  return (
    <Sheet eyebrow="GROUP INFO" title={info.name} onClose={onClose}>
      <div className="group-hero">
        <div className="profile-avatar-wrap"><Avatar username={info.name} avatarKey={info.avatarKey} size="lg" />
          {canEditInfo && <><button className="avatar-edit" onClick={() => avatarInput.current?.click()} aria-label="Ganti foto grup"><Icon name="edit" size={14} /></button><input ref={avatarInput} type="file" accept="image/*" className="hidden-input" onChange={(e) => { changeAvatar(e.target.files?.[0]); e.target.value = ""; }} /></>}
        </div>
        <p className="group-desc">{info.description || "Belum ada deskripsi grup."}</p>
        <span className="member-since">{info.members.length} ANGGOTA · DIBUAT OLEH @{info.createdBy}</span>
        {canEditInfo && !editing && <button className="secondary-button" onClick={() => setEditing(true)}><Icon name="edit" size={14} /> Edit info</button>}
      </div>

      {editing && <form className="edit-box" onSubmit={(e) => { e.preventDefault(); patch({ name, description }, "Info grup disimpan.").then(() => setEditing(false)); }}>
        <label className="profile-label">Nama<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <label className="profile-label">Deskripsi<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={200} /></label>
        <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setEditing(false)}>Batal</button><button className="primary-button" type="submit">Simpan<Icon name="check" size={16} /></button></div>
      </form>}

      {isAdmin && <>
        <div className="mini-label sheet-label">PENGATURAN ADMIN</div>
        <button className="toggle-row" onClick={() => patch({ onlyAdminsSend: !info.onlyAdminsSend })}><span><strong>Hanya admin yang bisa kirim pesan</strong><small>Anggota biasa hanya bisa membaca.</small></span><i className={`switch ${info.onlyAdminsSend ? "on" : ""}`} /></button>
        <button className="toggle-row" onClick={() => patch({ onlyAdminsEdit: !info.onlyAdminsEdit })}><span><strong>Hanya admin yang bisa ubah info grup</strong><small>Nama, deskripsi, dan foto grup.</small></span><i className={`switch ${info.onlyAdminsEdit ? "on" : ""}`} /></button>
        <div className="invite-box"><span><small>KODE UNDANGAN</small><strong>{info.inviteCode}</strong></span>
          <button className="icon-action" aria-label="Salin kode" onClick={() => { navigator.clipboard?.writeText(info.inviteCode || "").then(() => notify("Kode undangan disalin."), () => notify("Salin manual: " + info.inviteCode)); }}><Icon name="link" size={16} /></button>
          <button className="icon-action" aria-label="Ganti kode" onClick={() => act(() => api(`/api/groups/${groupId}/invite/reset`, { method: "POST", body: "{}" }), "Kode undangan diganti.")}><Icon name="spark" size={16} /></button></div>
        <div className="mini-label sheet-label">TAMBAH ANGGOTA</div>
        <UserPicker placeholder="Cari username..." notify={notify} exclude={info.members.map((m) => m.username)} onPick={(u) => act(() => api(`/api/groups/${groupId}/members`, { method: "POST", body: JSON.stringify({ username: u.username }) }), `@${u.username} ditambahkan.`)} />
      </>}

      <div className="mini-label sheet-label">ANGGOTA ({info.members.length})</div>
      <div className="member-list">{info.members.map((m) => {
        const mine = m.username === me;
        const canManage = isAdmin && !mine && m.role !== "owner" && (m.role === "member" || info.myRole === "owner");
        return <div className="member-row" key={m.username}>
          <Avatar username={m.username} avatarKey={m.avatarKey} />
          <span className="member-copy"><strong>@{m.username}{mine ? " (kamu)" : ""}</strong><small>{m.bio || "Pengguna Sharing Media"}</small></span>
          {m.role !== "member" && <span className={`role-badge ${m.role}`}>{m.role === "owner" ? "PEMILIK" : "ADMIN"}</span>}
          {!mine && <span className="member-actions">
            <button className="icon-action" aria-label={`Chat @${m.username}`} onClick={() => onOpenDm(m.username)}><Icon name="chat" size={15} /></button>
            <button className="icon-action" aria-label={`Laporkan @${m.username}`} onClick={() => onReport(m.username)}><Icon name="flag" size={15} /></button>
            {isAdmin && m.role !== "owner" && (m.role === "member"
              ? <button className="icon-action" aria-label="Jadikan admin" onClick={() => act(() => api(`/api/groups/${groupId}/admins/${m.username}`, { method: "POST", body: "{}" }), `@${m.username} sekarang admin.`)}><Icon name="shield" size={15} /></button>
              : <button className="icon-action" aria-label="Cabut admin" onClick={() => act(() => api(`/api/groups/${groupId}/admins/${m.username}`, { method: "DELETE" }), `Admin @${m.username} dicabut.`)}><Icon name="userplus" size={15} /></button>)}
            {canManage && <button className="icon-action danger" aria-label="Keluarkan" onClick={() => act(() => api(`/api/groups/${groupId}/members/${m.username}`, { method: "DELETE" }), `@${m.username} dikeluarkan.`)}><Icon name="trash" size={15} /></button>}
          </span>}
        </div>;
      })}</div>

      <button className="logout-button" onClick={async () => {
        if (!confirmLeave) { setConfirmLeave(true); window.setTimeout(() => setConfirmLeave(false), 3500); return; }
        try { await api(`/api/groups/${groupId}/leave`, { method: "POST", body: "{}" }); notify("Kamu keluar dari grup."); onLeft(); } catch (e: any) { notify(e.message); }
      }}><Icon name="logout" size={17} /> {confirmLeave ? "Ketuk lagi untuk keluar" : "Keluar dari grup"}</button>
    </Sheet>
  );
}

/* ================= DAFTAR BLOKIR ================= */
export function BlocksSheet({ onClose, notify, onChanged }: { onClose: () => void; notify: Notify; onChanged: () => void }) {
  const [blocks, setBlocks] = useState<SearchUser[] | null>(null);
  const load = useCallback(() => api<{ blocks: SearchUser[] }>("/api/blocks").then((d) => setBlocks(d.blocks)).catch((e) => notify(e.message)), [notify]);
  useEffect(() => { load(); }, [load]);
  return (
    <Sheet eyebrow="PRIVACY" title="Pengguna diblokir" onClose={onClose}>
      {blocks === null ? <div className="sheet-loading"><i /></div> : blocks.length === 0 ? <div className="chat-empty"><div className="empty-icon"><Icon name="ban" /></div><strong>Belum ada yang diblokir</strong><p>Pengguna yang kamu blokir tidak bisa mengirim pesan pribadi kepadamu.</p></div> :
        <div className="member-list">{blocks.map((b) => <div className="member-row" key={b.username}><Avatar username={b.username} avatarKey={b.avatarKey} /><span className="member-copy"><strong>@{b.username}</strong><small>{b.bio || "Pengguna Sharing Media"}</small></span>
          <button className="secondary-button" onClick={async () => { try { await api(`/api/blocks/${b.username}`, { method: "DELETE" }); notify(`@${b.username} dibuka blokirnya.`); await load(); onChanged(); } catch (e: any) { notify(e.message); } }}>Buka blokir</button></div>)}</div>}
    </Sheet>
  );
}

/* ================= MENU CHAT PRIBADI ================= */
export function ChatActionsSheet({ username, blocked, onClose, onToggleBlock, onReport }: { username: string; blocked: boolean; onClose: () => void; onToggleBlock: () => void; onReport: () => void }) {
  return (
    <Sheet eyebrow="CHAT OPTIONS" title={`@${username}`} onClose={onClose}>
      <button className="action-row" onClick={onToggleBlock}><span className="action-icon"><Icon name="ban" size={18} /></span><span><strong>{blocked ? "Buka blokir" : "Blokir pengguna"}</strong><small>{blocked ? "Izinkan pesan pribadi lagi." : "Tidak bisa saling kirim pesan pribadi."}</small></span></button>
      <button className="action-row danger" onClick={onReport}><span className="action-icon"><Icon name="flag" size={18} /></span><span><strong>Laporkan username</strong><small>Kirim laporan beserta bukti ke admin.</small></span></button>
    </Sheet>
  );
}

/* ================= LAPORKAN USERNAME ================= */
const CATEGORIES: [string, string][] = [["spam", "Spam"], ["penipuan", "Penipuan"], ["pelecehan", "Pelecehan"], ["konten-terlarang", "Konten terlarang"], ["lainnya", "Lainnya"]];

export function ReportSheet({ initialUsername = "", onClose, notify }: { initialUsername?: string; onClose: () => void; notify: Notify }) {
  const [username, setUsername] = useState(initialUsername);
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const ready = username.trim().length >= 3 && category && reason.trim().length >= 10 && file;

  function pick(f: File | null) {
    if (!f) { setFile(null); return; }
    if (!(f.type.startsWith("image/") || f.type.startsWith("video/") || f.type === "application/pdf" || f.type === "text/plain")) { notify("Bukti harus berupa gambar, video, PDF, atau teks."); return; }
    if (f.size > 25 * 1024 * 1024) { notify("Ukuran bukti maksimal 25 MB."); return; }
    setFile(f);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || !file) { notify("Lengkapi username, kategori, teks laporan, dan bukti."); return; }
    setBusy(true); setProgress(12);
    try {
      const ticket = await uploadToStorage(file, "report", {}, setProgress);
      await api("/api/reports", { method: "POST", body: JSON.stringify({ username, category, reason, evidenceKey: ticket.key }) });
      notify("Laporan terkirim. Admin akan meninjaunya.");
      onClose();
    } catch (err: any) { notify(err.message); } finally { setBusy(false); setProgress(0); }
  }
  return (
    <Sheet eyebrow="REPORT" title="Laporkan username" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="profile-label">Username yang dilaporkan<input value={username} onChange={(e) => setUsername(e.target.value.replace(/^@/, ""))} placeholder="contoh: username_pelanggar" maxLength={20} required /></label>
        <div className="mini-label sheet-label">KATEGORI</div>
        <div className="chip-row">{CATEGORIES.map(([id, label]) => <button type="button" key={id} className={`chip ${category === id ? "hi" : ""}`} onClick={() => setCategory(id)}>{label}</button>)}</div>
        <label className="profile-label">Teks laporan (wajib)<textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={1000} placeholder="Jelaskan apa yang terjadi, kapan, dan di mana (minimal 10 karakter)." required /></label>
        <div className="form-footer solo"><span>{reason.length}/1000</span></div>
        <div className="mini-label sheet-label">BUKTI (WAJIB)</div>
        <input ref={input} type="file" accept="image/*,video/*,application/pdf,text/plain" className="hidden-input" onChange={(e) => pick(e.target.files?.[0] || null)} />
        <button type="button" className={`file-picker ${file ? "has-file" : ""}`} onClick={() => input.current?.click()}>
          <span className="picker-symbol"><Icon name={file ? "check" : "image"} size={18} /></span>
          <span className="picker-copy"><strong>{file ? file.name : "Lampirkan screenshot / video / PDF"}</strong><small>{file ? formatSize(file.size) : "Maksimal 25 MB"}</small></span><Icon name="arrow" size={18} />
        </button>
        {busy && <div className="progress-track"><span style={{ width: `${progress || 30}%` }} /></div>}
        <button className="primary-button full-button" type="submit" disabled={busy || !ready}>{busy ? "Mengirim..." : "Kirim laporan"}<Icon name="flag" size={16} /></button>
        <div className="upload-note"><Icon name="shield" size={14} /> Jika admin mengonfirmasi, akun dan alamat IP yang dilaporkan akan diblokir otomatis.</div>
      </form>
    </Sheet>
  );
}
