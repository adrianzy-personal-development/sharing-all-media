"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent, TouchEvent as ReactTouchEvent } from "react";

import { Avatar, FileVisual, Icon, api, fileKind, formatDate, formatSize, uploadToStorage } from "./shared";
import type { Attachment, ChatItem, DmItem, GroupItem, MediaItem, Message, PublicUser, SearchUser } from "./shared";
import { AdminDashboard } from "./admin";
import { BlocksSheet, ChatActionsSheet, CreateGroupSheet, GroupInfoSheet, ReportSheet } from "./sheets";

type Tab = "home" | "chats" | "profile";
const TAB_ORDER: Tab[] = ["home", "chats", "profile"];

export default function SharingMediaApp() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [tab, setTabRaw] = useState<Tab>("home");
  const [slideDir, setSlideDir] = useState<"next" | "prev">("next");
  const [shake, setShake] = useState(false);
  const [authDir, setAuthDir] = useState<"next" | "prev">("next");
  const [adminOpen, setAdminOpen] = useState(false);
  const [sheet, setSheet] = useState<null | "create-group" | "group-info" | "blocks" | "report" | "chat-actions">(null);
  const [reportTarget, setReportTarget] = useState("");
  const tabRef = useRef<Tab>("home");
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const setTab = useCallback((next: Tab) => {
    setAdminOpen(false);
    const from = TAB_ORDER.indexOf(tabRef.current);
    const to = TAB_ORDER.indexOf(next);
    if (from === to) return;
    setSlideDir(to > from ? "next" : "prev");
    tabRef.current = next;
    setTabRaw(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [chatFilter, setChatFilter] = useState<"all" | "groups" | "favorites">("all");
  const [activeChat, setActiveChat] = useState<ChatItem | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [searchUsername, setSearchUsername] = useState("");
  const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
  const [messageText, setMessageText] = useState("");
  const [chatFile, setChatFile] = useState<File | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [profileEditing, setProfileEditing] = useState(false);
  const [profileBio, setProfileBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [showChatOnMobile, setShowChatOnMobile] = useState(false);
  const messageEndRef = useRef<HTMLDivElement | null>(null);
  const publicMediaInput = useRef<HTMLInputElement | null>(null);
  const chatFileInput = useRef<HTMLInputElement | null>(null);
  const avatarInput = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  const loadMedia = useCallback(async () => {
    try {
      const data = await api<{ media: MediaItem[] }>("/api/media");
      setMedia(data.media || []);
    } catch (error: any) { notify(error.message); }
  }, [notify]);

  const loadChats = useCallback(async () => {
    try {
      const [dm, gr] = await Promise.all([api<{ chats: DmItem[] }>("/api/chats"), api<{ groups: GroupItem[] }>("/api/groups")]);
      const merged: ChatItem[] = [...(dm.chats || []), ...(gr.groups || [])].sort((a, b) => b.lastAt - a.lastAt);
      setChats(merged);
      setActiveChat((cur) => (cur ? merged.find((c) => c.id === cur.id && c.kind === cur.kind) || cur : cur));
    } catch (error: any) { notify(error.message); }
  }, [notify]);

  const loadMessages = useCallback(async (chat: ChatItem) => {
    try {
      const data = await api<{ messages: Message[] }>(`/api/${chat.kind === "group" ? "groups" : "chats"}/${chat.id}/messages`);
      setMessages(data.messages || []);
    } catch (error: any) { notify(error.message); }
  }, [notify]);

  useEffect(() => {
    let alive = true;
    api<{ user: PublicUser }>("/api/me")
      .then((data) => { if (alive) { setUser(data.user); setProfileBio(data.user.bio || ""); } })
      .catch(() => { if (alive) setUser(null); })
      .finally(() => { if (alive) setAuthReady(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!user) return;
    loadMedia();
    loadChats();
    const id = window.setInterval(() => { loadMedia(); loadChats(); }, 12000);
    return () => window.clearInterval(id);
  }, [user, loadMedia, loadChats]);

  useEffect(() => {
    if (!activeChat) { setMessages([]); return; }
    loadMessages(activeChat);
    const id = window.setInterval(() => loadMessages(activeChat), 3500);
    return () => window.clearInterval(id);
  }, [activeChat?.id, activeChat?.kind, loadMessages]);

  useEffect(() => {
    const box = messageEndRef.current?.parentElement; if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length, activeChat?.id]);

  function onTouchStart(event: ReactTouchEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, video, .message-area, .chat-list, .sheet-backdrop")) { touchRef.current = null; return; }
    const touch = event.touches[0];
    touchRef.current = { x: touch.clientX, y: touch.clientY, t: Date.now() };
  }
  function onTouchEnd(event: ReactTouchEvent) {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 110 || Math.abs(dx) < Math.abs(dy) * 2.5 || Date.now() - start.t > 700) return;
    const index = TAB_ORDER.indexOf(tabRef.current);
    const next = dx < 0 ? TAB_ORDER[index + 1] : TAB_ORDER[index - 1];
    if (!next) return;
    setShowChatOnMobile(false);
    setTab(next);
  }

  const filteredChats = useMemo(() => chats.filter((chat) => chatFilter === "all" || (chatFilter === "favorites" ? chat.favorite : chat.kind === "group")), [chats, chatFilter]);

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const data = await api<{ user: PublicUser }>(endpoint, { method: "POST", body: JSON.stringify({ username: authName, password: authPassword }) });
      setUser(data.user);
      setProfileBio(data.user.bio || "");
      setAuthPassword("");
      notify(authMode === "login" ? "Berhasil masuk. Halo lagi!" : "Akun berhasil dibuat.");
    } catch (error: any) {
      notify(error.message);
      setShake(false);
      window.setTimeout(() => setShake(true), 20);
      window.setTimeout(() => setShake(false), 450);
    }
  }

  async function logout() {
    try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } catch { /* clear local view either way */ }
    setUser(null); setActiveChat(null); setTab("home"); setMenuOpen(false); setChats([]); setMedia([]); setSheet(null); setAdminOpen(false);
  }

  async function openChatWith(username: string) {
    try {
      const data = await api<{ chat: { id: string; username: string } }>("/api/chats", { method: "POST", body: JSON.stringify({ username }) });
      const existing = chats.find((item) => item.id === data.chat.id && item.kind === "dm");
      const next: ChatItem = existing || { kind: "dm", id: data.chat.id, username, bio: "", avatarKey: null, favorite: false, blockedByMe: false, lastMessage: "Mulai percakapan baru", lastAt: Date.now() };
      setActiveChat(next);
      setShowChatOnMobile(true);
      setTab("chats");
      setMenuOpen(false);
      setSheet(null);
      await loadChats();
      await loadMessages(next);
    } catch (error: any) { notify(error.message); }
  }

  async function searchUsers(event?: FormEvent) {
    event?.preventDefault();
    const query = searchUsername.trim().toLowerCase();
    if (query.length < 2) { setSearchResults([]); return; }
    try {
      const data = await api<{ users: SearchUser[] }>(`/api/users?q=${encodeURIComponent(query)}`);
      setSearchResults(data.users || []);
    } catch (error: any) { notify(error.message); }
  }

  async function toggleFavorite(chat: ChatItem) {
    try {
      await api(`/api/${chat.kind === "group" ? "groups" : "chats"}/${chat.id}/favorite`, { method: "PATCH", body: JSON.stringify({ favorite: !chat.favorite }) });
      await loadChats();
      if (activeChat?.id === chat.id) setActiveChat({ ...chat, favorite: !chat.favorite });
    } catch (error: any) { notify(error.message); }
  }

  async function openGroup(id: string) {
    try {
      const gr = await api<{ groups: GroupItem[] }>("/api/groups");
      const item = gr.groups.find((g) => g.id === id);
      await loadChats();
      if (item) { setActiveChat(item); setShowChatOnMobile(true); setTab("chats"); setChatFilter("all"); }
    } catch (error: any) { notify(error.message); }
  }

  async function toggleBlock(chat: DmItem) {
    try {
      if (chat.blockedByMe) await api(`/api/blocks/${chat.username}`, { method: "DELETE" });
      else await api("/api/blocks", { method: "POST", body: JSON.stringify({ username: chat.username }) });
      notify(chat.blockedByMe ? `@${chat.username} dibuka blokirnya.` : `@${chat.username} diblokir.`);
      setActiveChat({ ...chat, blockedByMe: !chat.blockedByMe });
      setSheet(null);
      await loadChats();
    } catch (error: any) { notify(error.message); }
  }

  async function deleteGroupMessage(groupId: string, messageId: string) {
    try { await api(`/api/groups/${groupId}/messages/${messageId}`, { method: "DELETE" }); if (activeChat) await loadMessages(activeChat); }
    catch (error: any) { notify(error.message); }
  }

  async function sharePublicFile(event: FormEvent) {
    event.preventDefault();
    if (!uploadFile) { notify("Pilih file dulu ya."); return; }
    setUploading(true); setUploadProgress(12);
    try {
      const signed = await uploadToStorage(uploadFile, "media", undefined, setUploadProgress);
      setUploadProgress(94);
      await api("/api/media", { method: "POST", body: JSON.stringify({ key: signed.key, caption: uploadCaption }) });
      setUploadFile(null); setUploadCaption("");
      if (publicMediaInput.current) publicMediaInput.current.value = "";
      setUploadProgress(100);
      notify("File berhasil dibagikan ke semua pengguna!");
      await loadMedia();
    } catch (error: any) { notify(error.message); }
    finally { setUploading(false); window.setTimeout(() => setUploadProgress(0), 700); }
  }

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    if (!activeChat) return;
    if (!messageText.trim() && !chatFile) return;
    setUploading(true);
    try {
      let attachment: Attachment | null = null;
      if (chatFile) {
        const signed = activeChat.kind === "group"
          ? await uploadToStorage(chatFile, "group", { groupId: activeChat.id })
          : await uploadToStorage(chatFile, "chat", { audienceUsername: activeChat.username });
        attachment = { key: signed.key, name: signed.name, contentType: signed.contentType, size: signed.size };
      }
      await api(`/api/${activeChat.kind === "group" ? "groups" : "chats"}/${activeChat.id}/messages`, { method: "POST", body: JSON.stringify({ text: messageText.trim(), attachment }) });
      setMessageText(""); setChatFile(null);
      if (chatFileInput.current) chatFileInput.current.value = "";
      await loadMessages(activeChat); await loadChats();
    } catch (error: any) { notify(error.message); }
    finally { setUploading(false); }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    try {
      const data = await api<{ user: PublicUser }>("/api/profile", { method: "PATCH", body: JSON.stringify({ bio: profileBio }) });
      setUser(data.user); setProfileEditing(false); notify("Profil berhasil diperbarui.");
    } catch (error: any) { notify(error.message); }
    finally { setSavingProfile(false); }
  }

  async function changeAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !user) return;
    try {
      const signed = await uploadToStorage(file, "avatar");
      const data = await api<{ user: PublicUser }>("/api/profile", { method: "PATCH", body: JSON.stringify({ avatarKey: signed.key }) });
      setUser(data.user); notify("Foto profil berhasil diganti.");
    } catch (error: any) { notify(error.message); }
    finally { event.target.value = ""; }
  }

  function selectPublicFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    if (file && file.size > 90 * 1024 * 1024) { notify("File terlalu besar. Maksimal 90 MB."); event.target.value = ""; return; }
    setUploadFile(file);
  }

  function menuAction(action: "home" | "chats" | "favorites" | "search" | "profile" | "about" | "groups" | "blocks" | "report" | "admin") {
    setMenuOpen(false);
    if (action === "about") { notify("Sharing Media — ruang berbagi file, aplikasi, foto, dan video."); return; }
    if (action === "favorites") { setChatFilter("favorites"); setTab("chats"); return; }
    if (action === "search") { setTab("chats"); setChatFilter("all"); return; }
    if (action === "groups") { setTab("chats"); setSheet("create-group"); return; }
    if (action === "blocks") { setSheet("blocks"); return; }
    if (action === "report") { setReportTarget(""); setSheet("report"); return; }
    if (action === "admin") { setAdminOpen(true); window.scrollTo({ top: 0, behavior: "auto" }); return; }
    setTab(action);
  }

  if (!authReady) return <main className="boot-screen"><div className="brand-mark"><Icon name="upload" size={24} /></div><span>Sharing Media</span><i /></main>;

  if (!user) return (
    <main className="auth-screen">
      <div className="auth-orbit" />
      <section className="auth-card">
        <div className="brand-lockup"><div className="brand-mark"><Icon name="upload" size={23} /></div><div><strong>sharing media</strong><span>ruang berbagi milik bersama</span></div></div>
        <div className="auth-intro"><span className="eyebrow"><span className="status-dot" /> PRIVATE SPACE, OPEN SHARING</span><h1>Semua media,<br /><em>satu tempat.</em></h1><p>Bagikan aplikasi, file ZIP, gambar, dan video dengan temanmu.</p></div>
        <div className="auth-tabs"><span className={`auth-slider ${authMode}`} /><button type="button" className={authMode === "login" ? "active" : ""} onClick={() => { setAuthDir("prev"); setAuthMode("login"); }}>Masuk</button><button type="button" className={authMode === "register" ? "active" : ""} onClick={() => { setAuthDir("next"); setAuthMode("register"); }}>Buat akun</button></div>
        <form key={authMode} onSubmit={submitAuth} className={`auth-form auth-slide-${authDir}${shake ? " sh" : ""}`}>
          <label>Username<input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="contoh: xyroozy" autoComplete="username" minLength={3} maxLength={20} required /></label>
          <label>Password<input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Minimal 8 karakter" autoComplete={authMode === "login" ? "current-password" : "new-password"} minLength={8} maxLength={128} required /></label>
          <button className="primary-button full-button" type="submit">{authMode === "login" ? "Masuk ke akun" : "Daftar sekarang"}<Icon name="arrow" size={18} /></button>
        </form>
        <div className="auth-foot"><Icon name="shield" size={15} /> Upload dibatasi maksimal 90 MB per file</div>
      </section>
      {toast && <div className="toast"><span />{toast}</div>}
    </main>
  );

  return (
    <main className="app-shell" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="topbar">
        <div className="topbar-inner">
          <button className="brand-lockup brand-button" onClick={() => { setTab("home"); setMenuOpen(false); }} aria-label="Ke beranda"><div className="brand-mark"><Icon name="upload" size={19} /></div><div><strong>sharing media</strong><span>share without limits*</span></div></button>
          <div className="top-actions"><span className="online-label"><i /> ONLINE</span><button className={`menu-toggle ${menuOpen ? "open" : ""}`} onClick={() => setMenuOpen((v) => !v)} aria-label={menuOpen ? "Tutup menu" : "Buka menu"}><Icon name={menuOpen ? "close" : "menu"} size={20} /></button></div>
        </div>
        <div className={`menu-wrap ${menuOpen ? "open" : ""}`}><div className="menu-clip"><nav className="menu-panel">
          <button onClick={() => menuAction("home")}><Icon name="home" />Beranda</button>
          <button onClick={() => menuAction("chats")}><Icon name="chat" />Chat pribadi</button>
          <button onClick={() => menuAction("favorites")}><Icon name="heart" />Chat favorit</button>
          <button onClick={() => menuAction("search")}><Icon name="search" />Cari username</button>
          <button onClick={() => menuAction("groups")}><Icon name="users" />Buat / gabung grup</button>
          <button onClick={() => menuAction("blocks")}><Icon name="ban" />Pengguna diblokir</button>
          <button onClick={() => menuAction("report")}><Icon name="flag" />Laporkan username</button>
          <button onClick={() => menuAction("profile")}><Icon name="user" />Profile settings</button>
          {user.isAdmin && <button onClick={() => menuAction("admin")}><Icon name="dash" />Dashboard admin</button>}
          <button onClick={() => menuAction("about")}><Icon name="info" />Tentang Sharing Media</button>
        </nav></div></div>
      </header>

      <div className="content-wrap">
        {!adminOpen && tab === "home" && <section key="home" className={`page-section home-section slide-${slideDir}`}>
          <div className="page-heading"><div><span className="eyebrow">YOUR SHARED SPACE</span><h1>Hai, <em>{user.username}</em>.</h1><p>Bagikan sesuatu yang menarik hari ini.</p></div><Avatar username={user.username} avatarKey={user.avatarKey} size="lg" /></div>
          <div className="upload-card card-surface">
            <div className="upload-card-top"><div className="upload-icon"><Icon name="upload" size={22} /></div><div><h2>Bagikan media baru</h2><p>Aplikasi, ZIP, dokumen, foto, atau video.</p></div><span className="limit-pill">MAX 90 MB</span></div>
            <form onSubmit={sharePublicFile}>
              <input ref={publicMediaInput} type="file" className="hidden-input" onChange={selectPublicFile} />
              <button type="button" className={`file-picker ${uploadFile ? "has-file" : ""}`} onClick={() => publicMediaInput.current?.click()}>
                <span className="picker-symbol"><Icon name={uploadFile ? "check" : "paperclip"} size={18} /></span>
                <span className="picker-copy"><strong>{uploadFile ? uploadFile.name : "Pilih file untuk dibagikan"}</strong><small>{uploadFile ? formatSize(uploadFile.size) : "Semua format file didukung · Maksimal 90 MB"}</small></span>
                <Icon name="arrow" size={18} />
              </button>
              {uploadFile && <div className="selected-file-row"><span>{fileKind(uploadFile.type, uploadFile.name).toUpperCase()}</span><button type="button" onClick={() => { setUploadFile(null); if (publicMediaInput.current) publicMediaInput.current.value = ""; }}>Hapus</button></div>}
              <input className="caption-input" value={uploadCaption} onChange={(e) => setUploadCaption(e.target.value)} placeholder="Tulis caption singkat (opsional)" maxLength={220} />
              {uploading && <div className="progress-track"><span style={{ width: `${uploadProgress || 30}%` }} /></div>}
              <button className="primary-button full-button" type="submit" disabled={!uploadFile || uploading}>{uploading ? "Mengunggah..." : "Bagikan ke semua"}<Icon name="arrow" size={18} /></button>
            </form>
            <div className="upload-note"><Icon name="shield" size={14} /> File akan muncul di feed dan bisa diunduh pengguna lain.</div>
          </div>
          <div className="section-title-row"><div><span className="eyebrow">COMMUNITY LIBRARY</span><h2>Media terbaru</h2></div><span className="count-label">{media.length} FILE</span></div>
          {media.length === 0 ? <div className="empty-state card-surface"><div className="empty-icon"><Icon name="file" size={22} /></div><h3>Belum ada media dibagikan</h3><p>Jadilah yang pertama mengisi ruang ini dengan sesuatu yang berguna.</p></div> : <div className="media-grid">{media.map((item, i) => {
            const preview = item.contentType.startsWith("image/") || item.contentType.startsWith("video/");
            return <article className="media-card card-surface" key={item.id} style={{ ["--i" as any]: Math.min(i, 12) }}>
              {preview ? <div className="media-cover"><FileVisual item={item} preview /></div> : <div className="media-cover media-cover-file"><FileVisual item={item} /></div>}
              <div className="media-card-body"><div className="media-meta"><Avatar username={item.username} size="sm" /><strong>@{item.username}</strong><time>{formatDate(item.createdAt)}</time></div>
                <h3 title={item.name}>{item.name}</h3>{item.caption && <p className="media-caption">{item.caption}</p>}
                <div className="media-card-bottom"><span>{formatSize(item.size)}</span><a className="icon-action" href={`/api/download?key=${encodeURIComponent(item.key)}`} aria-label={`Unduh ${item.name}`}><Icon name="download" size={17} /></a></div>
              </div>
            </article>;
          })}</div>}
        </section>}

        {adminOpen && user.isAdmin && <AdminDashboard notify={notify} onBack={() => setAdminOpen(false)} />}

        {!adminOpen && tab === "chats" && <section key="chats" className={`page-section chats-section slide-${slideDir} ${showChatOnMobile && activeChat ? "chat-selected" : ""}`}>
          <div className="page-heading compact-heading"><div><span className="eyebrow">DIRECT CONNECTION</span><h1>Ruang <em>chat.</em></h1><p>Ngobrol pribadi, grup, dan kirim file.</p></div><button className="chat-count" onClick={() => setSheet("create-group")} aria-label="Buat atau gabung grup"><Icon name="plus" size={16} /> Grup</button></div>
          <div className="chat-workspace">
            <aside className={`chat-sidebar card-surface ${showChatOnMobile && activeChat ? "mobile-hidden" : ""}`}>
              <form className="user-search" onSubmit={searchUsers}><Icon name="search" size={18} /><input value={searchUsername} onChange={(e) => setSearchUsername(e.target.value)} placeholder="Cari username..." aria-label="Cari username" /><button type="submit" aria-label="Cari"><Icon name="arrow" size={17} /></button></form>
              {searchResults.length > 0 && <div className="search-results"><div className="mini-label">HASIL PENCARIAN</div>{searchResults.map((result) => <button key={result.username} className="search-result" onClick={() => openChatWith(result.username)}><Avatar username={result.username} avatarKey={result.avatarKey} /><span><strong>@{result.username}</strong><small>{result.bio || "Belum ada bio"}</small></span><Icon name="arrow" size={16} /></button>)}</div>}
              <div className="chat-filter-row"><button className={chatFilter === "all" ? "active" : ""} onClick={() => setChatFilter("all")}>Semua</button><button className={chatFilter === "groups" ? "active" : ""} onClick={() => setChatFilter("groups")}><Icon name="users" size={13} /> Grup</button><button className={chatFilter === "favorites" ? "active" : ""} onClick={() => setChatFilter("favorites")}><Icon name="heart" size={13} /> Favorit</button></div>
              <div className="chat-list">{filteredChats.length === 0 ? <div className="chat-empty"><div className="empty-icon"><Icon name={chatFilter === "groups" ? "users" : "chat"} /></div><strong>{chatFilter === "favorites" ? "Belum ada chat favorit" : chatFilter === "groups" ? "Belum ada grup" : "Belum ada percakapan"}</strong><p>{chatFilter === "groups" ? "Buat grup baru atau gabung dengan kode undangan." : "Cari username untuk memulai chat baru."}</p></div> : filteredChats.map((chat, i) => <button style={{ ["--i" as any]: Math.min(i, 10) }} key={`${chat.kind}-${chat.id}`} className={`chat-list-item ${activeChat?.id === chat.id ? "selected" : ""}`} onClick={() => { setActiveChat(chat); setShowChatOnMobile(true); }}><Avatar username={chat.kind === "group" ? chat.name : chat.username} avatarKey={chat.avatarKey} /><span className="chat-list-copy"><strong>{chat.kind === "group" ? <><Icon name="users" size={11} /> {chat.name}</> : `@${chat.username}`}</strong><small>{chat.lastMessage}</small></span><span className="chat-list-side">{chat.favorite && <Icon name="heartFill" size={13} />}<time>{formatDate(chat.lastAt)}</time></span></button>)}</div>
            </aside>
            <section key={`${activeChat?.kind}-${activeChat?.id || "none"}`} className={`chat-panel card-surface ${showChatOnMobile && activeChat ? "mobile-visible" : ""}`}>
              {activeChat ? (() => {
                const isGroup = activeChat.kind === "group";
                const myRole = activeChat.kind === "group" ? activeChat.myRole : "member";
                const locked = activeChat.kind === "dm"
                  ? (activeChat.blockedByMe ? `Kamu memblokir @${activeChat.username}. Buka blokir untuk mengirim pesan.` : "")
                  : (activeChat.onlyAdminsSend && myRole === "member" ? "Hanya admin yang bisa mengirim pesan di grup ini." : "");
                return <>
                  <div className="chat-panel-head"><button className="back-button" onClick={() => setShowChatOnMobile(false)} aria-label="Kembali ke daftar chat"><Icon name="back" /></button>
                    <Avatar username={activeChat.kind === "group" ? activeChat.name : activeChat.username} avatarKey={activeChat.avatarKey} />
                    {activeChat.kind === "group"
                      ? <button className="chat-person as-button" onClick={() => setSheet("group-info")}><strong>{activeChat.name}</strong><small>{activeChat.memberCount} anggota · ketuk untuk info grup</small></button>
                      : <div className="chat-person"><strong>@{activeChat.username}</strong><small>{activeChat.bio || "Pengguna Sharing Media"}</small></div>}
                    <button className={`favorite-button ${activeChat.favorite ? "active" : ""}`} onClick={() => toggleFavorite(activeChat)} aria-label="Toggle favorit"><Icon name={activeChat.favorite ? "heartFill" : "heart"} /></button>
                    <button className="favorite-button" onClick={() => setSheet(isGroup ? "group-info" : "chat-actions")} aria-label={isGroup ? "Info grup" : "Opsi chat"}><Icon name={isGroup ? "info" : "more"} /></button>
                  </div>
                  <div className="message-area">{messages.length === 0 ? <div className="conversation-empty"><div className="empty-icon"><Icon name="send" /></div><strong>Mulai percakapan</strong><p>{isGroup ? "Kirim pesan pertama ke grup ini." : `Kirim pesan atau file pertama ke @${activeChat.kind === "dm" ? activeChat.username : ""}.`}</p></div> : messages.map((message) => {
                    if (message.system) return <div key={message.id} className="system-note"><span>{message.text}</span></div>;
                    const mine = message.sender === user.username;
                    const canDelete = isGroup && !message.deleted && (mine || myRole !== "member");
                    return <div key={message.id} className={`message-row ${mine ? "mine" : "theirs"}`}><div className={`message-bubble ${canDelete ? "deletable" : ""}`}>
                      {isGroup && !mine && <span className="sender-name">@{message.sender}</span>}
                      {message.deleted ? <p className="deleted-text">Pesan ini telah dihapus</p> : <>{message.text && <p>{message.text}</p>}{message.attachment && <div className="message-attachment"><FileVisual item={message.attachment} preview={message.attachment.contentType.startsWith("image/") || message.attachment.contentType.startsWith("video/")} /><div className="attachment-details"><strong>{message.attachment.name}</strong><small>{formatSize(message.attachment.size)}</small></div><a href={`/api/download?key=${encodeURIComponent(message.attachment.key)}`} className="attachment-download" aria-label="Unduh lampiran"><Icon name="download" size={17} /></a></div>}</>}
                      {canDelete && <button className="msg-del" onClick={() => deleteGroupMessage(activeChat.id, message.id)} aria-label="Hapus pesan"><Icon name="trash" size={12} /></button>}
                      <time>{formatDate(message.createdAt)}</time></div></div>;
                  })}<div ref={messageEndRef} /></div>
                  {locked ? <div className="composer-locked"><Icon name={isGroup ? "shield" : "ban"} size={15} />{locked}</div> : <>
                    <form className="message-composer" onSubmit={sendMessage}><input ref={chatFileInput} type="file" className="hidden-input" onChange={(e) => setChatFile(e.target.files?.[0] || null)} /><button type="button" className="attach-button" onClick={() => chatFileInput.current?.click()} aria-label="Lampirkan file"><Icon name="paperclip" /></button><div className="composer-field">{chatFile && <div className="composer-file"><Icon name="file" size={13} />{chatFile.name}<button type="button" onClick={() => { setChatFile(null); if (chatFileInput.current) chatFileInput.current.value = ""; }}>×</button></div>}<input value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="Tulis pesan..." maxLength={2000} /></div><button className="send-button" type="submit" disabled={uploading || (!messageText.trim() && !chatFile)} aria-label="Kirim pesan"><Icon name="send" size={18} /></button></form>
                    <div className="chat-limit-note">Lampiran maksimal 90 MB per file</div></>}
                </>;
              })() : <div className="chat-placeholder"><div className="placeholder-mark"><Icon name="chat" size={28} /></div><span className="eyebrow">YOUR PRIVATE SPACE</span><h2>Pilih percakapan.</h2><p>Pilih chat atau grup di sebelah kiri, atau cari username untuk mulai ngobrol.</p><button className="secondary-button" onClick={() => document.querySelector<HTMLInputElement>(".user-search input")?.focus()}><Icon name="search" size={16} /> Cari pengguna</button></div>}
            </section>
          </div>
        </section>}

        {!adminOpen && tab === "profile" && <section key="profile" className={`page-section profile-section slide-${slideDir}`}>
          <div className="page-heading"><div><span className="eyebrow">PERSONAL SPACE</span><h1>My <em>profile.</em></h1><p>Atur identitas dan informasi akunmu.</p></div><button className="icon-action large-action" onClick={logout} aria-label="Keluar"><Icon name="logout" /></button></div>
          <div className="profile-card card-surface"><div className="profile-cover"><span className="profile-cover-orb" /><span className="eyebrow">SHARING MEDIA MEMBER</span></div><div className="profile-main"><div className="profile-avatar-wrap"><Avatar username={user.username} avatarKey={user.avatarKey} size="lg" /><button className="avatar-edit" onClick={() => avatarInput.current?.click()} aria-label="Ganti foto profil"><Icon name="edit" size={14} /></button><input ref={avatarInput} type="file" accept="image/*" className="hidden-input" onChange={changeAvatar} /></div><div className="profile-name-row"><div><h2>@{user.username}</h2><span className="member-since">Member sejak {new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(new Date(user.createdAt))}</span></div><button className="secondary-button" onClick={() => setProfileEditing((v) => !v)}><Icon name="edit" size={15} /> Edit profil</button></div><p className="profile-bio">{user.bio || "Bio belum diisi. Ceritakan sedikit tentang dirimu."}</p>
              <div className="profile-stats"><div><strong>{media.filter((item) => item.username === user.username).length}</strong><span>Media dibagikan</span></div><div><strong>{chats.length}</strong><span>Percakapan</span></div><div><strong>{chats.filter((chat) => chat.favorite).length}</strong><span>Chat favorit</span></div></div>
            </div>
          </div>
          {profileEditing && <form className="profile-edit-card card-surface" onSubmit={saveProfile}><div className="section-title-row"><div><span className="eyebrow">PROFILE SETTINGS</span><h2>Edit bio</h2></div></div><label className="profile-label">Username<input value={user.username} disabled /></label><label className="profile-label">Bio<textarea value={profileBio} onChange={(e) => setProfileBio(e.target.value)} placeholder="Tulis sesuatu tentang dirimu..." rows={3} maxLength={180} /></label><div className="form-footer"><span>{profileBio.length}/180</span><button className="primary-button" type="submit" disabled={savingProfile}>{savingProfile ? "Menyimpan..." : "Simpan perubahan"}<Icon name="check" size={16} /></button></div></form>}
          <div className="settings-note card-surface"><div className="settings-note-icon"><Icon name="shield" /></div><div><strong>Akun dan file lebih terjaga</strong><p>Login menggunakan username dan password. File yang dikirim lewat chat hanya bisa diakses anggota percakapan.</p></div></div>
          <button className="logout-button" onClick={logout}><Icon name="logout" size={17} /> Keluar dari akun</button>
        </section>}
      </div>

      <nav className="bottom-nav" aria-label="Navigasi utama"><div className="bottom-nav-inner"><span className={`nav-indicator nav-${tab}`} />
        <button className={tab === "home" ? "on" : ""} onClick={() => { setTab("home"); setShowChatOnMobile(false); }}><Icon name="home" size={19} /><span>Home</span></button>
        <button className={tab === "chats" ? "on" : ""} onClick={() => { setTab("chats"); setShowChatOnMobile(false); }}><Icon name="chat" size={19} /><span>Chats</span>{chats.length > 0 && <i className="nav-badge">{chats.length > 9 ? "9+" : chats.length}</i>}</button>
        <button className={tab === "profile" ? "on" : ""} onClick={() => { setTab("profile"); setShowChatOnMobile(false); }}><Icon name="user" size={19} /><span>Profile</span></button>
      </div></nav>
      {sheet === "create-group" && <CreateGroupSheet onClose={() => setSheet(null)} notify={notify} onDone={(id) => { setSheet(null); openGroup(id); }} />}
      {sheet === "group-info" && activeChat?.kind === "group" && <GroupInfoSheet groupId={activeChat.id} me={user.username} notify={notify} onClose={() => setSheet(null)} onChanged={loadChats}
        onLeft={() => { setSheet(null); setActiveChat(null); setShowChatOnMobile(false); loadChats(); }} onOpenDm={(name) => openChatWith(name)} onReport={(name) => { setReportTarget(name); setSheet("report"); }} />}
      {sheet === "blocks" && <BlocksSheet onClose={() => setSheet(null)} notify={notify} onChanged={loadChats} />}
      {sheet === "chat-actions" && activeChat?.kind === "dm" && <ChatActionsSheet username={activeChat.username} blocked={activeChat.blockedByMe} onClose={() => setSheet(null)} onToggleBlock={() => toggleBlock(activeChat)} onReport={() => { setReportTarget(activeChat.username); setSheet("report"); }} />}
      {sheet === "report" && <ReportSheet initialUsername={reportTarget} onClose={() => setSheet(null)} notify={notify} />}
      {toast && <div className="toast"><span />{toast}</div>}
    </main>
  );
}
