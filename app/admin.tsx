"use client";

import { useCallback, useEffect, useState } from "react";
import { FileVisual, Icon, api, formatDate, formatSize } from "./shared";
import type { ReportItem } from "./shared";

type Overview = { pending: number; confirmed: number; rejected: number; bannedUsers: number; bannedIps: number; users: number };
type UserBan = { username: string; reason: string; bannedBy: string; createdAt: number };
type IpBan = { id: string; ip: string; username: string; bannedBy: string; createdAt: number };
type View = "pending" | "confirmed" | "rejected" | "bans";
const LABEL: Record<string, string> = { spam: "Spam", penipuan: "Penipuan", pelecehan: "Pelecehan", "konten-terlarang": "Konten terlarang", lainnya: "Lainnya" };

function Evidence({ item }: { item: ReportItem["evidence"] }) {
  const src = `/api/download?key=${encodeURIComponent(item.key)}`;
  const isMedia = item.contentType.startsWith("image/") || item.contentType.startsWith("video/");
  return (
    <div className="evidence">
      <div className="evidence-view">{isMedia ? <FileVisual item={item} preview /> : <FileVisual item={item} />}</div>
      <div className="evidence-meta"><strong title={item.name}>{item.name}</strong><small>{formatSize(item.size)}</small></div>
      <a className="icon-action" href={src} aria-label="Unduh bukti"><Icon name="download" size={16} /></a>
    </div>
  );
}

function ReportCard({ report, notify, onDone }: { report: ReportItem; notify: (m: string) => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = report.status === "pending";

  async function decide(kind: "confirm" | "reject") {
    setBusy(true);
    try {
      const d = await api<{ report: ReportItem }>(`/api/admin/reports/${report.id}/${kind}`, { method: "POST", body: JSON.stringify({ note }) });
      notify(kind === "confirm" ? `@${report.target} dibanned${d.report.bannedIps?.length ? ` + ${d.report.bannedIps.length} IP` : ""}.` : "Laporan ditolak.");
      onDone();
    } catch (e: any) { notify(e.message); } finally { setBusy(false); setArmed(false); }
  }
  const ipCount = new Set(report.targetIps).size;

  return (
    <article className="report-card card-surface">
      <div className="report-top">
        <span className="report-users"><strong>@{report.reporter}</strong><Icon name="arrow" size={13} /><strong className="target">@{report.target}</strong></span>
        <span className={`status-pill ${report.status}`}>{report.status === "pending" ? "MENUNGGU" : report.status === "confirmed" ? "DIBANNED" : "DITOLAK"}</span>
      </div>
      <div className="report-meta"><span className="chip">{LABEL[report.category] || report.category}</span><time>{formatDate(report.createdAt)}</time></div>
      <p className="report-reason">{report.reason}</p>
      <Evidence item={report.evidence} />
      <div className="ip-box">
        <span className="mini-label">ALAMAT IP @{report.target.toUpperCase()}</span>
        {ipCount === 0 ? <small>Belum ada IP tercatat untuk user ini.</small> : <div className="chip-row">{Array.from(new Set(report.targetIps)).map((ip) => <span className="chip ip" key={ip}>{ip}</span>)}</div>}
      </div>
      {pending ? <>
        <input className="caption-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Catatan admin (opsional)" />
        <div className="report-actions">
          <button className="secondary-button" disabled={busy} onClick={() => decide("reject")}>Tolak</button>
          <button className={`primary-button ban-button ${armed ? "armed" : ""}`} disabled={busy} onClick={() => (armed ? decide("confirm") : (setArmed(true), window.setTimeout(() => setArmed(false), 4000)))}>
            <Icon name="ban" size={15} />{armed ? `Yakin? Ban akun + ${ipCount} IP` : "Konfirmasi & banned"}
          </button>
        </div>
      </> : <div className="report-result">
        <small>Ditinjau oleh @{report.reviewedBy} · {report.reviewedAt ? formatDate(report.reviewedAt) : ""}</small>
        {report.note && <p>“{report.note}”</p>}
        {report.status === "confirmed" && <small>IP dibanned: {report.bannedIps?.length ? report.bannedIps.join(", ") : "tidak ada"}{report.skippedIps?.length ? ` · dilewati: ${report.skippedIps.join(", ")}` : ""}</small>}
      </div>}
    </article>
  );
}

export function AdminDashboard({ notify, onBack }: { notify: (m: string) => void; onBack: () => void }) {
  const [view, setView] = useState<View>("pending");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [reports, setReports] = useState<ReportItem[] | null>(null);
  const [bans, setBans] = useState<{ users: UserBan[]; ips: IpBan[] } | null>(null);

  const load = useCallback(async () => {
    try {
      setOverview(await api<Overview>("/api/admin/overview"));
      if (view === "bans") setBans(await api("/api/admin/bans"));
      else setReports((await api<{ reports: ReportItem[] }>(`/api/admin/reports?status=${view}`)).reports);
    } catch (e: any) { notify(e.message); }
  }, [view, notify]);
  useEffect(() => { setReports(null); load(); const id = window.setInterval(load, 15000); return () => window.clearInterval(id); }, [load]);

  const unban = async (path: string, text: string) => { try { await api(path, { method: "DELETE" }); notify(text); await load(); } catch (e: any) { notify(e.message); } };
  const stat = (label: string, value: number | undefined, hot = false) => <div className={`stat ${hot ? "hot" : ""}`}><strong>{value ?? "–"}</strong><span>{label}</span></div>;

  return (
    <section className="page-section admin-section">
      <div className="page-heading compact-heading">
        <div><span className="eyebrow">ADMINISTRATION</span><h1>Dashboard <em>admin.</em></h1><p>Tinjau laporan dan kelola akun/IP yang diblokir.</p></div>
        <button className="icon-action large-action" onClick={onBack} aria-label="Kembali"><Icon name="back" /></button>
      </div>
      <div className="admin-stats">{stat("Menunggu", overview?.pending, (overview?.pending || 0) > 0)}{stat("Dibanned", overview?.bannedUsers)}{stat("IP diblokir", overview?.bannedIps)}{stat("Pengguna", overview?.users)}</div>
      <div className="chat-filter-row admin-tabs">
        {([["pending", "Menunggu"], ["confirmed", "Dikonfirmasi"], ["rejected", "Ditolak"], ["bans", "Daftar banned"]] as [View, string][]).map(([id, label]) =>
          <button key={id} className={view === id ? "active" : ""} onClick={() => setView(id)}>{label}</button>)}
      </div>

      {view !== "bans" && (reports === null ? <div className="sheet-loading"><i /></div> : reports.length === 0
        ? <div className="empty-state card-surface"><div className="empty-icon"><Icon name="shield" size={22} /></div><h3>{view === "pending" ? "Tidak ada laporan menunggu" : "Belum ada data"}</h3><p>Laporan dari pengguna akan muncul di sini beserta buktinya.</p></div>
        : <div className="report-list">{reports.map((r) => <ReportCard key={r.id} report={r} notify={notify} onDone={load} />)}</div>)}

      {view === "bans" && (bans === null ? <div className="sheet-loading"><i /></div> : <>
        <div className="section-title-row"><div><span className="eyebrow">ACCOUNTS</span><h2>Akun dibanned</h2></div><span className="count-label">{bans.users.length}</span></div>
        <div className="member-list card-surface ban-list">{bans.users.length === 0 ? <small className="ban-empty">Tidak ada.</small> : bans.users.map((b) => <div className="member-row" key={b.username}><span className="member-copy"><strong>@{b.username}</strong><small>{b.reason}</small></span><button className="secondary-button" onClick={() => unban(`/api/admin/bans/user/${b.username}`, `@${b.username} dibuka banned-nya.`)}>Cabut</button></div>)}</div>
        <div className="section-title-row"><div><span className="eyebrow">NETWORK</span><h2>Alamat IP dibanned</h2></div><span className="count-label">{bans.ips.length}</span></div>
        <div className="member-list card-surface ban-list">{bans.ips.length === 0 ? <small className="ban-empty">Tidak ada.</small> : bans.ips.map((b) => <div className="member-row" key={b.id}><span className="member-copy"><strong className="m">{b.ip}</strong><small>dari laporan @{b.username} · {formatDate(b.createdAt)}</small></span><button className="secondary-button" onClick={() => unban(`/api/admin/bans/ip/${b.id}`, "IP dibuka banned-nya.")}>Cabut</button></div>)}</div>
        <p className="admin-note">Mencabut banned akun tidak otomatis mencabut IP, begitu pula sebaliknya. Cabut keduanya bila ingin memulihkan penuh.</p>
      </>)}
    </section>
  );
}
