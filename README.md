<p align="center">
  <img src="public/favicon.svg" alt="YurDashboard logo" width="120" height="120">
</p>

<h1 align="center">YurDashboard</h1>

<p align="center">
  <strong>Your Personal Developer Dashboard</strong><br>
  A local-first, always-on personal dashboard for your network, repos, AI tools, and more — powered by your own API keys.
</p>

<p align="center">
  <a href="https://github.com/Blooverh/yurDashboard/stargazers"><img src="https://img.shields.io/github/stars/Blooverh/yurDashboard?style=for-the-badge&logo=github&logoColor=white&label=Stars&labelColor=0b0f14&color=4fd1c5" alt="GitHub stars"></a>
  <a href="https://github.com/Blooverh/yurDashboard/forks"><img src="https://img.shields.io/github/forks/Blooverh/yurDashboard?style=for-the-badge&logo=github&logoColor=white&label=Forks&labelColor=0b0f14&color=6366f1" alt="GitHub forks"></a>
  <a href="https://github.com/Blooverh/yurDashboard/issues"><img src="https://img.shields.io/github/issues/Blooverh/yurDashboard?style=for-the-badge&logo=github&logoColor=white&label=Issues&labelColor=0b0f14&color=f6ad55" alt="GitHub issues"></a>
  <a href="https://github.com/Blooverh/yurDashboard/commits/main"><img src="https://img.shields.io/github/last-commit/Blooverh/yurDashboard?style=for-the-badge&logo=git&logoColor=white&label=Last%20commit&labelColor=0b0f14&color=4fd1c5" alt="Last commit"></a>
  <a href="https://github.com/Blooverh/yurDashboard/graphs/contributors"><img src="https://img.shields.io/github/contributors/Blooverh/yurDashboard?style=for-the-badge&logo=github&logoColor=white&label=Contributors&labelColor=0b0f14&color=6366f1" alt="GitHub contributors"></a>
</p>

---

## What is YurDashboard?

YurDashboard is a personal dashboard that runs on your own computer and lives in your browser as a start page or new-tab page. Each widget tracks a different slice of your developer life — your Tailscale network, GitHub repositories, OpenCode agents/usage/MCP/skills, temporary AI chats, world clocks, and your own tailnet links.

It's built to run as a **single always-on instance on a 24/7 host**. Locally it listens on `127.0.0.1`; through **Tailscale Serve** the same instance is privately reachable from your other devices over your tailnet. Everyone brings their own API keys, and no secrets or personal data live in the repository.

## Features

| Widget | What it does | Needs |
| --- | --- | --- |
| **Tailscale Network** | Interactive SVG graph of your tailnet devices (online/offline), device rename, compact mobile layout | `TAILSCALE_API_KEY` |
| **Tailnet URLs** | Quick links to projects/services served over tailnet URLs, add/remove via the UI | — |
| **OpenCode Agents** | Registered OpenCode agents with auto-detected or manually assigned projects, filterable by project | Local OpenCode service |
| **OpenCode Info** | OpenCode Go usage limits (rolling 5-hour, weekly, monthly), local MCP server statuses, and skills | `OPENCODE_API_KEY` + local OpenCode service |
| **Chat** | Temporary OpenCode Go chat with a side conversation list, Go model picker, and streamed replies | `OPENCODE_API_KEY` |
| **GitHub Repos** | Tracked repository cards with stars, forks, issues, latest release, and recent commits; add/remove/reorder | `GITHUB_API_KEY` |
| **Clocks** | Topbar world clocks with searchable timezones | — |
| **Quick Links** | Header shortcut links with auto-fetched site icons; add/remove from the header | — |

**Dashboard extras**

- **Temporary by default where it matters** — chat conversations exist only in browser memory; nothing is written to disk or localStorage.
- **Drag-and-drop widget ordering** — reorder panels (mouse or keyboard); order is saved per browser.
- **Themes** — six built-in palettes (`midnight`, `violet`, `ocean`, `emerald`, `sunset`, `rose`) plus custom colors.
- **Responsive** — same tiles on desktop, stacked full-width tiles on small screens; touch-friendly controls.
- **Live updates** — Server-Sent Events power dev hot-reload; API data polls at sensible intervals and pauses when the tab is hidden.

## Tech stack

- **Backend:** Node.js (ES modules) + [Express 5](https://expressjs.com/)
- **Frontend:** Vanilla HTML, CSS, and JavaScript — no framework, no build step, no bundler
- **Live updates:** Server-Sent Events (`/api/events`)
- **Development:** `node --watch` restarts the server; a file watcher on `public/` broadcasts reload events to open pages
- **External APIs:** Tailscale API, OpenCode Console/Go APIs, a locally running OpenCode service, GitHub REST API

## Getting started

### Prerequisites

- Node.js **22 or newer** and npm
- Optional: an OpenCode installation with its local background service running (for OpenCode Agents and OpenCode Info)
- Optional: Tailscale (for the Tailscale widget and private remote access)

### Install & run

```bash
git clone https://github.com/Blooverh/yurDashboard.git
cd yurDashboard
npm install
cp .env.example .env
# edit .env and fill in the keys for the integrations you want
npm run dev
```

Open <http://127.0.0.1:6996>. For a non-watching run use `npm start`.

No keys? The dashboard still runs — widgets that need a missing key show a helpful hint inside their panel.

### Environment variables

Copy `.env.example` to `.env` (`.env` is gitignored — never commit it).

| Variable | Required | Purpose |
| --- | --- | --- |
| `HOST` | No | Bind address; defaults to `127.0.0.1` |
| `PORT` | No | Server port; defaults to `6996` |
| `TAILSCALE_API_KEY` | For Tailscale widget | Tailscale API access token (admin console → Settings → Keys) |
| `OPENCODE_API_KEY` | For OpenCode Info usage, Go chat, Chatbot | OpenCode Console API key (`oc_sk_...`) with `models:read` (and request access for chat) |
| `GITHUB_API_KEY` | For GitHub Repos / Projects | GitHub personal access token; needs repo read access for private repositories |

### Host-side config (gitignored, shared across your devices)

Per-user lists live on the host and are managed from the dashboard UI. Templates with the expected shape are tracked in `config/`:

| File | Managed by | Shape |
| --- | --- | --- |
| `config/tailnet-links.json` | Tailnet URLs widget | `[{ "name", "url", "description"? }]` |
| `config/github-repos.json` | GitHub Repos widget | `["owner/repo", ...]` |
| `config/opencode-agent-projects.json` | OpenCode Agents widget | `{ "agent-id": "Project name" }` |
| `config/quick-links.json` | Quick Links in the header | `[{ "name"?, "url" }]` |

Copies to point to: `config/*.example.json`.

### Browser-local settings (localStorage)

Per-browser, per-device preferences:

| Key | Stores |
| --- | --- |
| `yurdashy.widgetOrder` | Dragged widget order |
| `yurdashy.palette` | Chosen color palette / custom colors |
| `yurdashy.timezones` | Clock timezones |

Chat conversations are **not** stored anywhere persistent — see [Privacy](#privacy--security).

## Running on a 24/7 host with Tailscale

YurDashboard is designed to live on one machine that stays on:

1. Run the server on the host (for example with a process manager so it starts at boot). It binds only to `127.0.0.1:6996` by default.
2. Optionally put it behind **Tailscale Serve** so its tailnet HTTPS URL proxies to `http://127.0.0.1:6996`. Keep it tailnet-private — do **not** use Tailscale Funnel or expose the port to the public internet.
3. Open the dashboard at `http://127.0.0.1:6996` on the host, or at the Tailscale URL from other devices. Both serve the same instance, config, and data.
4. For **OpenCode Agents** and **OpenCode Info** (MCP/skills), the local OpenCode background service must be running on the host; it is discovered via `~/.local/state/opencode/service.json` (or `$XDG_STATE_HOME/opencode/service.json`).

## Project structure

```text
server.js                       Express entry point (binds HOST:PORT)
src/
  app.js                        Express app, static public/ serving, API routing
  routes/api.js                 All /api endpoints
  live.js                       SSE hub
  dev-reload.js                 public/ watcher → reload events
  tailnet-links.js              Tailnet URL list config read/write
  github-repos.js               Tracked GitHub repo list config read/write
  quick-links.js                Header quick links config read/write
  quick-link-icon.js            Quick link favicon discovery/cache
  integrations/
    tailscale.js                Tailscale devices + rename
    github.js                   GitHub repo metadata/commits
    opencode.js                 OpenCode Console workspace/models info
    opencode-local.js           Local OpenCode service helper
    opencode-agents.js          Registered agents + project overrides
    opencode-info.js            MCP servers + skills
    opencode-usage.js           Go usage limits (rolling 5h / weekly / monthly)
    opencode-chat.js            Go chat model list + streaming chat proxy
public/
  index.html                    Dashboard shell
  favicon.svg                   YD logo
  css/styles.css                Themes, layout, responsive styles
  js/
    app.js                      Widget initialization & SSE status
    dom.js, live.js             Small shared helpers
    palette.js                  Theme picker
    widget-order.js             Drag/keyboard widget reordering
    widgets/                    One module per widget (clocks, quick-links, tailscale,
                                tailnet-links, opencode-agents, opencode-info, chat, github,
                                server-status)
config/                         Tracked *.example.json templates
```

## API overview

All endpoints are JSON except the SSE stream and chat stream.

- `GET /api/health` — server status
- `GET /api/events` — SSE stream for live updates/reloads
- `GET /api/tailnet-links`, `POST /api/tailnet-links`
- `GET /api/quick-links`, `POST /api/quick-links`, `DELETE /api/quick-links`, `GET /api/quick-links/icon?url=…`
- `GET /api/github-repos`, `POST /api/github-repos`, `PUT /api/github-repos/order`, `DELETE /api/github-repos/:owner/:name`, `GET /api/integrations/github`
- `GET /api/integrations/tailscale`, `POST /api/integrations/tailscale/devices/:deviceId/name`
- `GET /api/integrations/opencode` — Console workspace/models
- `GET /api/integrations/opencode/usage` — Go usage limits
- `GET /api/integrations/opencode/local` — local MCP servers + skills
- `GET /api/integrations/opencode/chat/models` — Go chat model list
- `POST /api/integrations/opencode/chat` — streamed chat completion proxy
- `GET /api/integrations/opencode/agents`, `POST /api/integrations/opencode/agents/:agentId/project`

Upstream errors map to `503` (not configured / local service unavailable), `502`/`504` (upstream error/unreachable), `400`/`404` (invalid request/unknown resource), and `429` where applicable.

## Development notes

- **No build step.** Edit files under `public/` and refresh; in dev the server broadcasts reload events over SSE so open pages refresh automatically.
- `npm run dev` restarts on backend changes via `node --watch`; `npm start` runs without watching.
- Widgets live in `public/js/widgets/<name>.js` and export an `init<Widget>()` function registered in `public/js/app.js`. New widgets are panels with a unique `data-widget` key so drag-reorder and layout work automatically.
- Check changes at mobile, tablet, and desktop widths. Widgets are `560 × 620` tiles that stack full-width below `1220px`; internal content scrolls inside the tile.

## Privacy & security

- API keys live only in `.env` on the host and are never sent to the browser; `.env`, `.opencode/`, and user config files in `config/` are gitignored.
- Personal lists (tailnet links, tracked repos, agent projects) stay local on the 24/7 host and are shared only with devices that can reach it.
- **Chat** conversations are held only in page memory. Reloading or closing the tab clears them, and **Clear / Delete** removes them immediately. Nothing is written to `localStorage`, `sessionStorage`, a database, or logs by YurDashboard. The OpenCode Go inference API is stateless for YurDashboard, though the upstream provider may retain request logs according to its own model policies.
- Tailscale Serve should stay tailnet-private; don't expose the dashboard with Tailscale Funnel.

## Roadmap

- [x] Clocks with editable timezones
- [x] Tailscale network graph + device rename
- [x] Tailnet URLs widget
- [x] OpenCode Info: Go usage limits, MCP servers, skills
- [x] OpenCode Agents with project detection/assignment + filter
- [x] GitHub Repos tracker
- [x] Temporary OpenCode Go Chat
- [ ] Handpicked tech news
- [ ] AI-generated tech articles
- [ ] Expanded Projects showcase with website links and public GitHub repo links
- [ ] Future integrations added iteratively

## Contributing

Issues, ideas, and pull requests are welcome. If you add an integration, keep it modular in `src/integrations/` and its widget in `public/js/widgets/`, never commit secrets, and test at phone, tablet, and desktop widths.

## License

No license has been added yet.
