# xyroozy AMFind — Design Specification

## Tujuan

Dokumen ini adalah **source of truth visual** untuk mereplikasi website `xyroozy AMFind` seakar-akarnya.

Prioritas:
`existing visual > existing dimensions > existing animation > new feature`

Jangan redesign. Jangan mengubah ukuran, warna, radius, spacing, navigasi, atau motion tanpa kebutuhan teknis yang jelas.

---

## 1. Visual Identity

Style:
- dark minimalist utility
- premium SaaS / editorial utility
- compact mobile-first layout
- dark surfaces dengan off-white typography
- accent hijau hanya untuk status/success
- rounded cards besar
- soft shadow + inset shadow
- translucent sticky header dengan blur
- floating bottom navigation
- micro-interactions yang halus
- easing utama: `cubic-bezier(.16,1,.3,1)`

Tidak boleh menjadi:
- neon
- colorful gradient
- dashboard lebar
- glassmorphism berlebihan
- flat/plain UI
- sidebar desktop

---

## 2. Exact Color System

```css
:root {
  --base: #0B0B0C;
  --s: #161618;
  --s2: #1E1E21;
  --s3: #28282C;
  --stroke: #2A2A2E;

  --paper: #F5F5F4;
  --mute: #9B9BA1;
  --mute2: #6E6E74;

  --ok: #3ECF8E;
  --bad: #F0654E;

  --d3:
    0 18px 45px rgba(0,0,0,.30),
    0 4px 12px rgba(0,0,0,.18);

  --d3s:
    0 8px 20px rgba(0,0,0,.22),
    0 2px 6px rgba(0,0,0,.16);

  --in:
    inset 0 2px 4px rgba(0,0,0,.35),
    0 1px 0 rgba(255,255,255,.04);

  color-scheme: dark;
}
```

| Token | Value | Fungsi |
|---|---|---|
| `--base` | `#0B0B0C` | background utama |
| `--s` | `#161618` | card/panel |
| `--s2` | `#1E1E21` | secondary surface/button |
| `--s3` | `#28282C` | active/pressed |
| `--stroke` | `#2A2A2E` | border |
| `--paper` | `#F5F5F4` | primary text/primary button |
| `--mute` | `#9B9BA1` | secondary text |
| `--mute2` | `#6E6E74` | inactive navigation |
| `--ok` | `#3ECF8E` | success/progress/live |
| `--bad` | `#F0654E` | error |

**Warna ini wajib dipertahankan.**

---

## 3. Typography

```css
body {
  font: 400 14px/1.6 Inter, system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.d {
  font-family: 'Space Grotesk', sans-serif;
}

.m {
  font-family: 'JetBrains Mono', monospace;
}
```

Penggunaan:
- `Inter`: body/description/metadata.
- `Space Grotesk`: logo, heading, button, menu title.
- `JetBrains Mono`: URL/input/technical metadata.

---

## 4. Background

```css
body {
  background:
    var(--base)
    radial-gradient(
      ellipse 120% 60% at 50% -10%,
      rgba(245,245,244,.05),
      transparent 60%
    ) no-repeat;

  color: var(--paper);
  min-height: 100vh;
}
```

Gradient hanya highlight putih tipis dari bagian atas. Tidak ada colorful gradient.

---

## 5. Global Dimensions

Main content:

```css
max-width: 768px;
margin: 0 auto;
```

Card:

```css
.card {
  background: var(--s);
  border-radius: 28px;
  padding: 24px;
  box-shadow: var(--d3);
  border: 1px solid rgba(255,255,255,.07);
}
```

Icon box:

```css
.ic {
  width: 48px;
  height: 48px;
  border-radius: 16px;
  background: var(--s2);
  display: grid;
  place-items: center;
  flex: none;
}
```

Thumbnail:

```css
.th {
  width: 84px;
  height: 84px;
  border-radius: 16px;
  background: var(--s2) center/cover;
}
```

Jangan mengubah ukuran-ukuran ini secara bebas.

---

## 6. Header

```css
header {
  position: sticky;
  top: 0;
  z-index: 30;
  background: rgba(11,11,12,.9);
  backdrop-filter: blur(12px);
}
```

Logo:

```css
.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  background: none;
  border: 0;
  color: var(--paper);
  font: 600 18px 'Space Grotesk';
  letter-spacing: -.01em;
}
```

Logo/icon box:

```css
.sq {
  width: 40px;
  height: 40px;
  border-radius: 16px;
  background: var(--s2);
  display: grid;
  place-items: center;
  box-shadow: var(--d3s);
  color: var(--paper);
}
```

Header harus tetap compact, sticky, dark, dan blur.

---

## 7. Hamburger + Top Menu

Hamburger:

```css
#mb {
  transition: background .25s, transform .15s;
}

#mb:active {
  transform: scale(.94);
}

#mb.open {
  background: var(--s3);
}
```

Garis icon menggunakan:
- width `18px`
- height `2px`
- rounded
- transition sekitar `.4s cubic-bezier(.16,1,.3,1)`

### Dropdown

Jangan menggunakan `display:none` untuk membuka menu. Gunakan grid-row animation:

```css
.mw {
  position: absolute;
  top: 100%;
  left: 50%;
  width: 100%;
  max-width: 768px;
  transform: translateX(-50%);
  padding: 0 20px;

  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;

  transition:
    grid-template-rows .5s cubic-bezier(.16,1,.3,1),
    opacity .3s ease,
    visibility 0s linear .5s;
}

.mw.open {
  grid-template-rows: 1fr;
  opacity: 1;
  visibility: visible;

  transition:
    grid-template-rows .5s cubic-bezier(.16,1,.3,1),
    opacity .3s ease,
    visibility 0s;
}
```

Panel:

```css
.mw nav {
  margin-bottom: 14px;
  background: var(--s);
  border-radius: 20px;
  padding: 8px;
  box-shadow: var(--d3s);
  border: 1px solid rgba(255,255,255,.06);
  display: flex;
  flex-direction: column;
  gap: 4px;
  transform: translateY(-10px);
  transition: transform .5s cubic-bezier(.16,1,.3,1);
}

.mw.open nav {
  transform: none;
}
```

Item:

```css
.mw a {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: 14px;
  color: var(--paper);
  text-decoration: none;
  opacity: 0;
  transform: translateY(-6px);

  transition:
    opacity .3s,
    transform .4s cubic-bezier(.16,1,.3,1),
    background .2s;
}

.mw.open a {
  opacity: 1;
  transform: none;
}
```

Stagger:

```css
.mw.open a:nth-of-type(1) { transition-delay: .06s; }
.mw.open a:nth-of-type(2) { transition-delay: .12s; }
.mw.open a:nth-of-type(3) { transition-delay: .18s; }
```

Pressed:

```css
.mw a:active {
  background: var(--s3);
}
```

---

## 8. Search / Input

```css
.field {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
  background: var(--base);
  border-radius: 18px;
  padding: 10px;
  box-shadow: var(--in);
  border: 1px solid #232326;
}

.field input {
  flex: 1;
  min-width: 0;
  background: none;
  border: 0;
  outline: 0;
  color: var(--paper);
  font: 500 14px 'JetBrains Mono', monospace;
  padding: 12px 8px;
}
```

---

## 9. Primary Button

```css
.go {
  width: 100%;
  margin-top: 14px;
  height: 50px;
  border: 0;
  border-radius: 99px;
  background: var(--paper);
  color: var(--base);
  font: 600 15px 'Space Grotesk';
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: var(--d3s);
  cursor: pointer;
  transition: transform .15s;
}
```

Global component motion:

```css
.go,
.ib,
.btn,
.chip,
.sq,
.logo {
  transition:
    transform .3s cubic-bezier(.16,1,.3,1),
    background-color .4s,
    color .4s,
    box-shadow .25s,
    opacity .3s;
}
```

Pressed state:

```css
transform: scale(.96);
```

---

## 10. Loading / Feedback Animations

Spinner:

```css
.sp {
  width: 16px;
  height: 16px;
  border: 2px solid #0b0b0c44;
  border-top-color: var(--base);
  border-radius: 50%;
  animation: r .8s linear infinite;
}

@keyframes r {
  to { transform: rotate(360deg); }
}
```

Pulse:

```css
@keyframes pd {
  50% {
    opacity: .35;
    transform: scale(.85);
  }
}

.live {
  animation: pd 1.8s ease-in-out infinite;
}
```

Scan:

```css
@keyframes scan {
  0%,100% {
    transform: translate(-2px,-1px) rotate(-10deg);
  }

  50% {
    transform: translate(2px,1px) rotate(10deg);
  }
}
```

Input shake:

```css
@keyframes sh {
  20%,60% { transform: translateX(-6px); }
  40%,80% { transform: translateX(6px); }
}

.field.sh {
  animation: sh .4s;
}
```

---

## 11. Cards / Results

Result card:

```css
.card {
  background: var(--s);
  border-radius: 28px;
  padding: 24px;
  box-shadow: var(--d3);
  border: 1px solid rgba(255,255,255,.07);
}
```

Stat:

```css
.stat {
  background: var(--base);
  border-radius: 16px;
  padding: 12px 14px;
  box-shadow: var(--in);
  border: 1px solid #232326;
  min-width: 0;
}
```

Badge:

```css
.badge {
  min-width: 20px;
  height: 20px;
  border-radius: 99px;
  background: var(--s2);
  display: inline-grid;
  place-items: center;
  padding: 0 6px;
  font-size: 11px;
  font-weight: 500;
}
```

---

## 12. Video Preview

```css
.frame {
  aspect-ratio: var(--ar, 9/16);
  max-height: 520px;
  width: 100%;
  border-radius: 20px;
  overflow: hidden;
  background: #000 center/cover;
  box-shadow: var(--d3s);
  border: 1px solid var(--stroke);
}
```

```css
.pv {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  background: #000;
}
```

Control:

```css
.pbtn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 0;
  background: rgba(11,11,12,.6);
  backdrop-filter: blur(8px);
  color: var(--paper);
  display: grid;
  place-items: center;
}
```

Progress:

```css
.pbar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: rgba(255,255,255,.15);
}

.pbar b {
  display: block;
  height: 100%;
  width: 0;
  background: var(--ok);
}
```

---

## 13. Pills / Chips

```css
.pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--s2);
  border-radius: 99px;
  padding: 6px 14px;
  font-size: 12px;
  color: var(--mute);
  box-shadow: var(--d3s);
}
```

```css
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--s2);
  color: var(--mute);
  border-radius: 99px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
}

.chip.hi {
  background: var(--paper);
  color: var(--base);
}
```

---

## 14. Bottom Navigation — WAJIB IDENTIK

Ini adalah bagian yang **tidak boleh dirombak**.

Posisi:

```css
.bn {
  position: sticky;
  bottom: 0;
  z-index: 20;
  padding:
    8px
    16px
    calc(16px + env(safe-area-inset-bottom,0));
}
```

Container:

```css
.bn div {
  max-width: 768px;
  margin: 0 auto;
  display: flex;

  background: rgba(22,22,24,.95);

  border-radius: 26px;
  padding: 8px;

  box-shadow: var(--d3s);

  border: 1px solid rgba(255,255,255,.06);

  backdrop-filter: blur(12px);
}
```

Item:

```css
.bn a {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 0;
  border-radius: 14px;
  color: var(--mute2);
  text-decoration: none;
  font-size: 11px;
  font-weight: 500;
  transition: .2s;
}
```

### Sliding indicator

Jangan menggunakan background langsung pada active link.

```css
.bn div {
  position: relative;
}

.bn a {
  position: relative;
  z-index: 1;
}

.bn a.on {
  background: none;
}

.ind {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 8px;

  width: calc((100% - 16px) / 3);

  background: var(--s2);

  border-radius: 14px;

  box-shadow: var(--d3s);

  transition:
    transform .5s cubic-bezier(.16,1,.3,1);
}
```

Jumlah item bottom navigation: **3**.

Indicator:
- width = 1/3 area
- bergerak horizontal
- tidak instant
- tetap berada di dalam container

Icon:

```css
.bn a svg {
  transition:
    transform .45s cubic-bezier(.16,1,.3,1);
}

.bn a.on svg {
  transform:
    translateY(-2px)
    scale(1.12);
}
```

Struktur:

```text
[ Home ] [ Finder ] [ Info ]
```

Jangan mengubah menjadi sidebar.

---

## 15. Toast

```css
.t {
  max-width: 380px;
  width: 100%;

  background: var(--s2);
  border-radius: 16px;
  padding: 12px 16px;

  box-shadow: var(--d3);

  border: 1px solid rgba(255,255,255,.08);

  display: flex;
  gap: 10px;
  align-items: center;

  animation:
    up .45s cubic-bezier(.16,1,.3,1);

  font-weight: 500;
}

.t i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ok);
}

.t.e i {
  background: var(--bad);
}
```

```css
@keyframes up {
  from {
    transform: translateY(16px);
    opacity: 0;
  }

  to {
    transform: none;
    opacity: 1;
  }
}
```

---

## 16. Intro / Fullscreen Animation

Overlay:

```css
#ig {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;

  background: var(--base);

  transition:
    background .3s ease,
    opacity .2s ease .55s;
}

#ig.out {
  background: transparent;
  opacity: 0;
  pointer-events: none;
}
```

Intro panel:

```css
.igb {
  position: relative;

  width: 64px;
  height: 64px;

  border-radius: 32px;

  background: var(--s);

  border: 1px solid rgba(255,255,255,.08);

  box-shadow: var(--d3);

  overflow: hidden;

  transition:
    width .75s cubic-bezier(.16,1,.3,1),
    height .6s cubic-bezier(.16,1,.3,1),
    border-radius .75s cubic-bezier(.16,1,.3,1),
    transform .4s cubic-bezier(.4,0,.2,1),
    opacity .3s;
}
```

Spinner:

```css
.igl i {
  width: 24px;
  height: 24px;
  border: 2.5px solid var(--s3);
  border-top-color: var(--ok);
  border-radius: 50%;
  animation: r .8s linear infinite;
}
```

---

## 17. Interaction / Tap Behavior

Semua clickable element:
- tidak boleh memunculkan blue tap overlay
- memiliki pressed feedback
- menggunakan transform kecil
- tidak boleh menggeser layout
- tidak boleh menyebabkan text overlap

Global:

```css
*,
*::before,
*::after {
  -webkit-tap-highlight-color: transparent;
}
```

Pressed:

```css
transform: scale(.96);
```

---

## 18. Motion Timing

### Micro
`0.15s – 0.3s`

Untuk:
- button press
- icon response
- background

### Normal
`0.3s – 0.5s`

Untuk:
- menu item
- icon movement
- toast
- active state

### Major
`0.5s – 0.75s`

Untuk:
- hamburger menu
- bottom-nav indicator
- intro panel

Easing utama:

```css
cubic-bezier(.16,1,.3,1)
```

---

## 19. Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: .01ms !important;
    transition-duration: .01ms !important;
  }

  html {
    scroll-behavior: auto;
  }
}
```

---

## 20. Responsive Rules

### Mobile
- bottom navigation tetap floating
- safe-area tetap digunakan
- content tidak mentok layar
- card tetap rounded
- input tidak overflow
- dropdown menu tetap berada di viewport
- text tidak tertutup icon
- tombol tetap touch-friendly

### Desktop
Tetap compact:

```css
max-width: 768px;
```

Jangan mengubah menjadi dashboard full-width.

---

## 21. Menu Content Rules

Top menu tetap sederhana.

Boleh:
- Tentang
- menu internal yang memang sudah ada

Jangan mengembalikan:
- WhatsApp channel
- Join channel
- QRIS
- Donasi

---

## 22. Hard Rules

Jangan:
- mengganti warna utama
- mengganti font
- mengganti radius
- mengubah ukuran bottom nav
- mengubah posisi bottom nav
- mengganti floating nav menjadi sidebar
- menghilangkan sliding indicator
- membuat menu instant
- membuat card flat
- membuat background putih
- menambahkan colorful gradient
- menambahkan neon
- memperbesar semua icon
- mengubah layout hanya karena pindah hosting
- menambahkan blue tap highlight

Jika fitur baru membutuhkan komponen, **reuse style component yang sudah ada**.

---

## 23. Acceptance Checklist

Implementasi baru hanya dianggap cocok jika:

- [ ] background `#0B0B0C`
- [ ] card `#161618`
- [ ] secondary `#1E1E21`
- [ ] active `#28282C`
- [ ] primary text `#F5F5F4`
- [ ] muted text sama
- [ ] green `#3ECF8E`
- [ ] red `#F0654E`
- [ ] card radius 28px
- [ ] bottom nav radius 26px
- [ ] bottom nav 3 item
- [ ] indicator width 1/3
- [ ] indicator slide `.5s cubic-bezier(.16,1,.3,1)`
- [ ] active icon `translateY(-2px) scale(1.12)`
- [ ] header sticky + blur
- [ ] top menu grid-row animation
- [ ] menu item stagger `.06/.12/.18s`
- [ ] button press scale `.96`
- [ ] toast slide-up
- [ ] spinner rotation
- [ ] input shake
- [ ] intro expanding panel
- [ ] max content width 768px
- [ ] safe-area bottom navigation
- [ ] no blue tap highlight
- [ ] no unrequested visual redesign

---

## 24. Final Developer Rule

**Tiru website referensi seakar-akarnya.**

Saat menambah fitur:

1. Reuse CSS variables.
2. Reuse typography.
3. Reuse spacing.
4. Reuse radius.
5. Reuse shadows.
6. Reuse easing.
7. Reuse animation pattern.
8. Reuse bottom navigation.
9. Jangan mengubah dimensi existing.
10. Jangan mengubah posisi existing.
11. Jangan mengganti style lama hanya karena fitur baru.
12. Jika fitur baru bentrok dengan visual lama, **visual lama adalah source of truth**.
