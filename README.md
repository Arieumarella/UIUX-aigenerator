# Kodingin

<p align="left"><img src="client/public/logo-mark-192.png" alt="Kodingin" width="96" /></p>

**Self-hosted AI UI/UX & Full-Stack Application Builder** — Desain antarmuka interaktif, kelola design tokens, dan bangun source code aplikasi full-stack multi-bahasa langsung dari browser, ringan untuk dijalankan di STB ARM64 (`mem_limit: 512m`).

---

## Ringkasan Fitur Utama

### 1. Mode Project Fleksibel (`uiux` & `fullstack`)
Saat membuat project baru (atau mengubahnya nanti melalui **Pengaturan Project & PRD**), user dapat memilih:
- **UI/UX Prototype (`uiux`)**: Fokus pada PRD Wizard, Design Tokens, multi-screen Kanvas HTML/Tailwind/React/Vue/Svelte, Element Tree, Chat Patching, Version Snapshots, Prototype ZIP export, dan Public Share Link + PIN.
- **Full-Stack Application Builder (`fullstack`)**: Memilih stack secara terpisah dan spesifik di tiap layer tanpa terkunci paket bundel kaku:
  - **Frontend / UI**: React 19 + Vite, Next.js App Router, Vue 3, SvelteKit, Angular, Astro, SolidJS, HTMX, Blade/Livewire, Inertia.js, atau Vanilla HTML + Tailwind/Bootstrap.
  - **Backend / API**: Node/Hono, Express, Fastify, NestJS, Laravel, CodeIgniter 4/3, Go (Fiber/Gin), Rust (Axum), Python (FastAPI/Django), Spring Boot, .NET, Rails, Supabase Edge/RPC, dll.
  - **Database & Auth**: PostgreSQL, MySQL, MariaDB, SQLite, MongoDB, Redis, Supabase, Prisma/Drizzle/Eloquent/GORM/SQLx + JWT/Session/OAuth/RBAC.

### 2. Studio Aplikasi Full-Stack & Live Website Preview
- **Analisis & Sinkronisasi Spec**: Ekstrak entitas database, REST endpoints, dan halaman dari desain Kanvas/PRD (`extract_app_spec`), lalu sinkronkan halaman spec langsung ke daftar screen Kanvas (`Sinkronkan ke Kanvas`).
- **Pipeline 4 Tahap Modular (`db` → `api` → `client` → `infra`)**: Setiap tahap bisa dijalankan penuh atau dibangun ulang per tahap (`rebuild-step`) tanpa mengulang seluruh build.
- **File Explorer + Editor Inline**: Tinjau, cari, edit langsung file hasil generate sebelum mengunduh arsip ZIP (`PUT /api/app/:projectId/files`).
- **Live Website Preview (`Preview Website`)**: Render langsung tampilan frontend aplikasi apapun stack pilihannya di iframe `srcdoc` ber-sandbox (`sandbox="allow-scripts"`) lengkap dengan navigasi antar halaman, toggle Desktop/Tablet/Mobile, sumber `Otomatis / Kode Build / Desain Kanvas`, serta Dark/Light preview — tanpa perlu `npm install` atau build lokal di STB.

### 3. Design Skills Engine (61 Built-in Skills + Stack-Aware Routing)
- Setiap prompt AI otomatis disuntik dengan skill relevan berdasarkan `taskScopes` (`generate`, `patch`, `autofix`, `compile`, `spec`, `db`, `api`, `client`, `infra`) dan `contextTags` (`always` + tag stack seperti `stack:react`, `stack:laravel`, `stack:go`, `stack:rust`, `stack:postgres`, dll.).
- Mencakup paket universal Anti-Slop, UI/UX Craft, Accessibility, Core Web Vitals, Architecture/Security, Frontend Design Taste (`61-design-taste-frontend`), serta panduan spesifik tiap framework frontend/backend/database.
- Mendukung import file `.md` (`SKILL.md`) beserta frontmatter YAML dari upload/paste atau URL GitHub, toggle global di Settings, maupun toggle per project di drawer PRD & Skills.

### 4. Keamanan & Optimasi STB (512MB RAM)
- Autentikasi password dengan **`node:crypto` `scrypt`**, cookie HTTP-only ter-sign HMAC, serta invalidasi seluruh sesi aktif saat password diubah atau di-reset admin.
- API key AI Router disimpan terenkripsi (`AES-256-GCM`) dan di-mask di UI.
- Pin Share Link dilindungi rate limiter per IP + token.
- Zero local build pada hasil aplikasi user (server hanya memvalidasi manifest/file dan membungkus ZIP).
- Maintenance SQLite otomatis saat startup & manual di **Settings → Backup & Restore**: pembersihan AI job lama (`>30 hari`) dengan tetap menjaga build aplikasi terakhir tiap project, pembersihan sesi kedaluwarsa, hapus cache ZIP sementara, `wal_checkpoint(TRUNCATE)`, serta `VACUUM`.

### 5. Otomasi AI Lanjutan
- **Auto-Generate Semua Screen**: cukup buat screen pertama di PRD Wizard — sisa screen dari sitemap langsung dirancang paralel oleh batch runner.
- **Re-Theme AI Semua Screen**: ubah design tokens lalu jalankan re-theme AI untuk menerapkan ulang warna/font/layout ke HTML asli seluruh screen (dengan sanitasi output).
- **Perbaiki Warning Build dengan AI**: setelah App Build selesai, warning validasi statis bisa diperbaiki otomatis oleh AI (hanya mem-patch file yang sudah ada, lalu divalidasi ulang).

---

## Arsitektur

```
┌──────────────────────────────────────────────────────────────────┐
│ Client (React 19 + Vite 7 + TailwindCSS v4 + TanStack Query v5)  │
│ - ProjectsPage, WorkspacePage, ShareViewPage, SettingsPage       │
│ - AppBuildModal (Stack & Spec | Build & File | Live Preview)     │
└───────────────────────────────┬──────────────────────────────────┘
                                │ HTTP REST + Session Cookie
┌───────────────────────────────▼──────────────────────────────────┐
│ Server (Hono + Node 20 + better-sqlite3 WAL + Drizzle ORM)       │
│ - Auth (scrypt + RBAC admin/editor/viewer)                       │
│ - Projects, Screens, Snapshots, Comments, Components, Assets     │
│ - AI Job Runner (SSE stream + OpenAI-compatible 9Router client)  │
│ - Full-Stack App Builder (4-step pipeline + spec normalizer)     │
│ - Skills Engine (61 built-in skills + stack/fastMode routing)    │
│ - Backup ZIP & SQLite STB Maintenance                            │
└───────────────────────────────┬──────────────────────────────────┘
                                │ OpenAI-compatible API
┌───────────────────────────────▼──────────────────────────────────┐
│ AI Router (9Router / OpenAI / Groq / Anthropic / Gemini adapter) │
└──────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 7, TailwindCSS 4, TanStack Query v5, Zustand v5, React Router v7, Lucide React
- **Backend**: Hono, `@hono/node-server`, TypeScript (`tsx`), Drizzle ORM, `better-sqlite3` (WAL mode), `node-html-parser`, `archiver`, `adm-zip`
- **Deployment Target**: Docker / Node 20+ (ARM64 STB friendly, `mem_limit: 512m`)

---

## Pengembangan & Build

```bash
# Install dependensi
npm install

# Jalankan dev server (Hono backend + Vite frontend)
npm run dev:server
npm run dev:client

# Typecheck & production build (client dist/ + server dist-server/)
npm run build

# Jalankan production server
npm start
```

### Variabel Environment Utama

| Variabel | Default | Keterangan |
|----------|---------|------------|
| `PORT` | `3000` | Port HTTP server |
| `KF_DATA_DIR` | `/data` | Direktori data utama (`kanvasforge.db`, `uploads/`, `exports/`) |
| `KF_DB_PATH` | `<KF_DATA_DIR>/kanvasforge.db` | Lokasi file SQLite |
| `KF_UPLOADS_DIR` | `<KF_DATA_DIR>/uploads` | Penyimpanan aset project |
| `KF_EXPORT_DIR` | `<KF_DATA_DIR>/exports` | Cache file ZIP export sementara |
| `KF_DIST_DIR` | `<cwd>/dist` | Hasil build static frontend Vite |
| `KF_SESSION_SECRET` / `SESSION_SECRET` | Auto-persisted random secret | Secret penandatangan cookie & enkripsi API key router |

---

## Ringkasan API Endpoints

- **Auth (`/api/auth`)**: `GET /status`, `POST /register`, `POST /login`, `POST /logout`, `POST /change-password`
- **Users (`/api/users`)**: `GET /`, `POST /` (admin), `PUT /:id/role`, `PUT /:id/reset-password`, `DELETE /:id`
- **Projects & Screens (`/api/projects`)**: CRUD project (`projectType`, `platform`, `targetStack`, `appStackPreset`, `appConfigJson`), duplicate, DNA re-extract, export HTML/prototype ZIP, CRUD screen, snapshots, restore, comments, component library
- **AI Jobs (`/api/ai`)**: `POST /start`, `GET /jobs/:id`, `GET /jobs/:id/stream` (SSE), `POST /jobs/:id/cancel`, `POST /export-zip`
- **App Builder (`/api/app`)**: `GET /presets`, `GET /:projectId`, `GET /:projectId/files`, `PUT /:projectId/spec`, `POST /:projectId/build`, `POST /:projectId/rebuild-step`, `PUT /:projectId/files`, `POST /:projectId/sync-screens`, `POST /:projectId/cancel`
- **Skills (`/api/skills`)**: `GET /`, `POST /`, `POST /import`, `PUT /:id`, `PUT /:id/toggle`, `DELETE /:id`
- **Assets & Share**: `/api/assets/:projectId/...`, `/api/share/:projectId`, `/api/share/view/:token`
- **Settings (`/api/settings`)**: `router` config/models/test, `pricing`, `usage`, `maintenance`, `maintenance/prune`, `mcp-token`
- **MCP Server (`/mcp`)**: JSON-RPC 2.0 Streamable HTTP endpoint (plus CLI stdio via `server/mcp/stdio.ts`)
- **Backup (`/api/share/admin/backup`)**: `GET /export` (ZIP dump + assets), `POST /restore`

---

## Integrasi MCP Server (Hermes Agent)

Kodingin menyediakan **MCP Server lengkap (`Kodingin-mcp`)** agar Hermes Agent dapat mengoperasikan seluruh alur aplikasi dari memilih mode (`uiux`/`fullstack`) dan stack per layer, kuesioner & PRD Wizard, mendesain screen Kanvas, hingga Full-Stack App Builder 4 tahap dan Share Link. Semua hasil langsung tersimpan di Kodingin dan bisa dibuka di browser.

1. Buka **Settings → Keamanan & MCP** (login Admin), lalu klik **Buat Token MCP** (atau atur env `KF_MCP_TOKEN`).
2. Daftarkan server ke konfigurasi MCP Hermes Agent menggunakan salah satu transport berikut:

**Opsi A · Remote HTTP MCP (direkomendasikan — berjalan langsung di server utama tanpa proses tambahan di STB):**
```json
{
  "mcpServers": {
    "Kodingin": {
      "url": "http://192.168.100.24:3000/mcp",
      "headers": {
        "Authorization": "Bearer kf_mcp_..."
      }
    }
  }
}
```

**Opsi B · Local Stdio MCP:**
```json
{
  "mcpServers": {
    "Kodingin": {
      "command": "node",
      "args": ["dist-server/server/mcp/stdio.js"],
      "env": {
        "KF_URL": "http://127.0.0.1:3000",
        "KF_MCP_TOKEN": "kf_mcp_..."
      }
    }
  }
}
```

Atur `KF_MCP_DIRECT=1` bila menjalankan stdio tanpa server HTTP terpisah. Tersedia juga MCP Prompts (`kodingin-uiux-workflow`, `kodingin-fullstack-workflow`) dan Resources (`kodingin://catalogs`, `kodingin://projects/...`).

---

## Verifikasi & Pengujian

```bash
# 1. Build TypeScript (client + server)
npm run build

# 2. Unit checks normalisasi AppSpec & conflict validator
npm run check:appspec

# 3. Unit checks routing 61 skills (universal + per-stack + fastMode)
npm run check:skills

# 4. Core safety & maintenance checks (dom/path/session/auth/prune)
npm run check:core

# 5. MCP Server handshake, auth, catalog & workflow checks
npm run check:mcp

# 6. Fullstack E2E smoke test (isolated temp DB & ports)
npm run e2e:app
```
