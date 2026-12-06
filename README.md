# KanvasForge

**Self-hosted AI UI/UX Design Platform** — Generate, iterate, and ship production-ready web interfaces powered by LLM agents.

## Overview

KanvasForge adalah platform desain UI/UX berbasis AI yang memungkinkan user membuat landing page, dashboard, dan prototype web hanya dengan deskripsi natural language. Backend mengatur orkestrasi multi-agent (Architect, Designer, Patcher, Compiler) yang terhubung ke OpenAI-compatible router (9Router atau provider lain).

**Current Version:** v1.1.0 (redesign glass morphism, dark mode, native canvas scroll)

**Live Deployment:**
- **Host:** STB B (192.168.100.24, ARM64, Docker)
- **Port:** 3000
- **GitHub:** https://github.com/Arieumarella/UIUX-aigenerator
- **Domain (future):** via Cloudflare Tunnel

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Client (React 19 + Vite + TanStack Query + Zustand)       │
│  - Dashboard: project list, glass UI, dark mode toggle     │
│  - Workspace: live canvas iframe, element tree, chat        │
│  - Settings: router config, theme, password change          │
└─────────────────┬───────────────────────────────────────────┘
                  │ HTTP/REST
┌─────────────────▼───────────────────────────────────────────┐
│  Server (Hono + better-sqlite3 + bcrypt)                    │
│  - Auth: bcrypt login/register, session management          │
│  - Projects: CRUD, workspace state, screen management       │
│  - AI Router: multi-agent orchestration                     │
│    • Architect → PRD generation                             │
│    • Designer → HTML/CSS generation per screen              │
│    • Patcher → element-level targeted edits                 │
│    • Compiler → merge partial HTML into full page           │
│  - Settings: router config, model roles, test endpoint      │
└─────────────────┬───────────────────────────────────────────┘
                  │ OpenAI-compatible API
┌─────────────────▼───────────────────────────────────────────┐
│  9Router (atau OpenAI/xAI/Groq/Anthropic via adapter)       │
│  - Endpoint: https://9router.q-devstb.my.id/v1              │
│  - Model: combo-coding-pertama-gan (semua role)             │
└─────────────────────────────────────────────────────────────┘
```

## Tech Stack

### Client
- **React 19** + **TypeScript**
- **Vite 7** (build tool)
- **TailwindCSS 4** (styling, dark mode)
- **TanStack Query v5** (server state)
- **Zustand** (client state: theme, canvas zoom/pan)
- **Lucide React** (icons)
- **React Router v7** (routing)

### Server
- **Hono** (Edge runtime-compatible framework)
- **better-sqlite3** (database: users, projects, screens)
- **bcrypt** (password hashing)
- **TypeScript**

### Deployment
- **Docker Compose** (multi-stage build)
- **Node 20 Alpine** (ARM64 compatible)
- **Rsync** (dist sync from STB A → STB B)
- **mem_limit: 512m** (lightweight zero-build design)

## Project Structure

```
kanvasforge/
├── client/              # React frontend
│   ├── src/
│   │   ├── components/  # Reusable UI: CanvasBoard, ElementTree, PrdWizard
│   │   ├── pages/       # Dashboard, WorkspacePage, SettingsPage, AuthPage
│   │   ├── lib/         # API client, store (Zustand), utils
│   │   ├── styles.css   # TailwindCSS + dark mode vars + glass morphism
│   │   └── main.tsx     # Entry point, dark mode init
│   ├── package.json
│   └── vite.config.ts
├── server/              # Hono backend
│   ├── routes/          # auth.ts, projects.ts, settings.ts, ai.ts
│   ├── services/        # aiService.ts (agent orchestration), settingsService.ts
│   ├── db/              # database.ts (SQLite schema)
│   └── index.ts         # Server entry
├── shared/              # Shared TypeScript types
│   └── types.ts
├── docker-compose.yml   # Production deployment config
├── Dockerfile           # Multi-stage: deps → build → runtime
└── README.md            # This file
```

## Features (Current)

### ✅ Implemented
- **Auth:** bcrypt login/register, session-based, password change endpoint
- **Dashboard:** Project grid, glass morphism cards, empty state CTA
- **Dark Mode:** Global toggle (localStorage persist), smooth transition
- **PRD Wizard:** 4-step flow (setup → questionnaire → review → auto-generate)
- **Canvas:** Live iframe srcdoc preview, native scroll (trackpad 2-finger), Ctrl+scroll zoom
- **Element Tree:** Hierarchical view, click to highlight on canvas
- **Chat Panel:** Instruction input → Designer agent response
- **Settings:** Router config (baseUrl, apiKey, 5 model roles, maxTokens, temperature), test connection

### 🚧 Needs Redesign (User Feedback)
- **Workspace layout** — current design "jelek banget" (user), needs total rework
- **Glass morphism refinement** — backdrop blur, iOS-style panels
- **Responsive breakpoints** — mobile layout optimization

### 📋 Planned (Roadmap)
- **Export:** Download HTML/CSS bundle, zip project
- **Templates:** Pre-made landing page, dashboard, portfolio starters
- **Version history:** Git-like snapshots per screen edit
- **Collaboration:** Share project via public link
- **Deployment:** One-click publish to Netlify/Vercel

## Setup & Deployment

### Development (STB A)

```bash
# Clone & install
cd /root/agent-bridge
git clone https://github.com/Arieumarella/UIUX-aigenerator.git kanvasforge
cd kanvasforge
npm install

# Build client
npm run build:client

# Run server locally (dev)
npm run dev:server  # Port 3001
```

### Production (STB B via Docker)

```bash
# From STB A: build & sync
cd /root/agent-bridge/kanvasforge
npm run build:client
rsync -az --delete dist dist-server stb-b:/opt/kanvasforge/

# On STB B: build & deploy
ssh stb-b
cd /opt/kanvasforge
docker compose build app
docker compose up -d --force-recreate app

# Verify
curl localhost:3000/api/health
docker stats kanvasforge-app-1 --no-stream
```

## Configuration

### Router Settings (via UI `/settings`)

| Field | Example | Description |
|-------|---------|-------------|
| **Base URL** | `https://9router.q-devstb.my.id/v1` | OpenAI-compatible endpoint |
| **API Key** | `sk-dc9f...e316` | Backend-stored, masked in UI |
| **Architect Model** | `combo-coding-pertama-gan` | PRD generation |
| **Designer Model** | `combo-coding-pertama-gan` | UI generation |
| **Patcher Model** | `combo-coding-pertama-gan` | Element edits |
| **Compiler Model** | `combo-coding-pertama-gan` | Merge partials |
| **Fallback Model** | `combo-coding-pertama-gan` | Retry on failure |
| **Max Tokens** | `8192` | Per-request limit |
| **Temperature** | `0.4` | Creativity (0-2) |

### Environment Variables

```bash
# .env (server)
DATABASE_PATH=./data.sqlite
SESSION_SECRET=random-secret-here
PORT=3000
```

### Database Schema

```sql
-- users (id, username, passwordHash, createdAt)
-- projects (id, name, description, userId, createdAt, updatedAt)
-- screens (id, projectId, slug, label, htmlContent, tokens, createdAt)
```

## API Endpoints

### Auth
- `POST /api/auth/register` — { username, password }
- `POST /api/auth/login` — { username, password }
- `POST /api/auth/logout`
- `GET /api/auth/status` — { user: { username } }
- `POST /api/auth/change-password` — { currentPassword, newPassword }

### Projects
- `GET /api/projects` — list user projects
- `POST /api/projects` — { name, description }
- `GET /api/projects/:id`
- `DELETE /api/projects/:id`

### Screens
- `GET /api/projects/:projectId/screens`
- `POST /api/projects/:projectId/screens` — { slug, label, htmlContent?, tokens? }
- `PATCH /api/screens/:id` — { label?, htmlContent?, tokens? }

### AI
- `POST /api/ai/generate_prd` — { projectId, description, ...wizardAnswers }
- `POST /api/ai/generate_screen` — { projectId, instruction, plan: { slug, label } }
- `POST /api/ai/patch_element` — { screenId, elementUid, instruction }

### Settings
- `GET /api/settings/router` — router config (apiKey masked)
- `PUT /api/settings/router` — save config
- `POST /api/settings/router/test` — test connection

## Credentials & Secrets

**⚠️ JANGAN commit ke GitHub (sudah di .gitignore):**
- `.env` files
- `data.sqlite` (user data, password hashes)
- API keys di kode (hanya placeholder `sk-...` boleh)

**GitHub Token (auto-push):**
- Stored securely in Hermes memory
- User: Arieumarella
- Scope: `repo`, no expiration
- Usage: Hermes agent auto-push new projects

**9Router API Key:**
- Key: `sk-dc9f...e316` (stored in `/api/settings/router`, backend-only)
- Endpoint: `https://9router.q-devstb.my.id/v1`
- Model: `combo-coding-pertama-gan` (all roles)

**Default User (dev):**
- Username: `arie`
- Password: bcrypt hashed in DB (ask maintainer)

## Known Issues

1. **Canvas scroll:** Implemented native scroll (overflow-auto), but old pan/drag code removed — test on trackpad
2. **Dark mode flash:** `useEffect` in `main.tsx` might flash light theme on cold start — consider SSR or inline script
3. **Bundle size:** 385 KB JS (gzip 118 KB) — consider code-splitting for Workspace page
4. **Memory limit:** 512m container mem_limit OK for idle (40 MB), but heavy projects may spike
5. **Responsive:** Dashboard glass cards not optimized for mobile (<640px)

## Development Notes

### Build Process
1. **STB A:** `npm run build:client` (Vite) → `dist/` folder (SPA)
2. **Rsync:** `dist/` + `dist-server/` → STB B `/opt/kanvasforge/`
3. **Docker build:** Multi-stage (npm ci → tsc server → copy dist → node dist-server/index.js)
4. **Force recreate:** `docker compose up -d --force-recreate` (avoid stale containers)

### Hot Paths (Performance)
- **Canvas render:** `srcdoc` iframe re-mount on every HTML change (intentional, ensures clean state)
- **Element tree:** Recursive render, max depth ~10 (typical landing page)
- **AI calls:** 5-30s latency (depends on 9Router provider)

### Styling Conventions
- **Glass morphism:** `backdrop-filter: blur(20px)`, `rgba(255,255,255,0.75)`, `border: 1px solid rgba(255,255,255,0.3)`
- **Dark mode:** Tailwind `dark:` variant, CSS vars `--color-surface-50` → `--color-surface-100` (inverted)
- **Animations:** `kf-fade-in` keyframe (translateY 8px, 250ms ease-out)
- **Components:** `kf-panel`, `kf-btn-primary`, `kf-input` utility classes

## Next Steps (For Antygravity)

1. **Workspace redesign:** Total layout overhaul, glass sidebar, compact header, better canvas controls
2. **Responsive mobile:** Dashboard cards stack 1-col, navbar hamburger menu
3. **Export feature:** Zip download (HTML + assets)
4. **Template library:** Pre-made designs (landing, dashboard, portfolio)
5. **Performance:** Code-split Workspace, lazy load PrdWizard
6. **Testing:** Playwright E2E (auth flow, project CRUD, canvas render)

## Resources

- **GitHub:** https://github.com/Arieumarella/UIUX-aigenerator
- **9Router Docs:** (internal, ask user)
- **Hono Docs:** https://hono.dev/
- **TailwindCSS 4:** https://tailwindcss.com/docs
- **React Router v7:** https://reactrouter.com/

---

**Dibuat:** 2026-12-06  
**Last Updated:** 2026-12-06  
**Maintainer:** Arie Umarella  
**AI Agent:** Hermes (Kiro) → handoff to Antygravity
