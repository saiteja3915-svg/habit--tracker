# Quiet Steps

A private, supportive, accessible habit tracker designed for staying consistent without pressure.

## Features

- **Private Accounts & Security**: Email/password sign-up, login, logout, expiring single-use password reset links with generic confirmation, rate limiting, server-side ownership enforcement, and password-reauthenticated account deletion powered by `better-auth` + SQLite (`node:sqlite`).
- **One-Tap Daily Check-In & Reflection**: Calm Today view with 3D radial progress ring, earlier-day corrections (future check-ins blocked), optional private daily notes saved independently, and draft retention with retry on failed saves.
- **Supportive Habit Lifecycle**: Create daily or weekday-specific habits with optional personal goals; edit schedules going forward without rewriting past results; pause, resume, archive/restore, or permanently delete with clear confirmation.
- **Accurate Progress & Insights**: Week and Month views separating finished days from Today (`in progress`), preserving streaks over unscheduled days and unfinished `today`, distinguishing unscheduled days from scheduled-open days, and offering non-judgmental goal adjustment suggestions.
- **Accessible & Mobile-First**: Keyboard navigation, visible focus indicators, screen-reader labels, data-table chart fallback, `@media (prefers-reduced-motion: reduce)` support, timezone & week-start settings, opt-in privacy-first reminders, and JSON/CSV export.

## Requirements

- **Node.js 22.5+** (uses built-in `node:sqlite`; tested on Node 25)

## Quick Start

```bash
npm ci
npm run build
node dist/server/index.js
```

Open `http://localhost:3000`.

For local development with hot reload:

```bash
npm run dev
# in another terminal:
npm run dev:client
```

## Tests & Typecheck

```bash
npm run typecheck
npm test
```

## Environment Variables (Production)

- `PORT` (default `3000`)
- `BASE_URL` (e.g. `https://your-domain.com`)
- `BETTER_AUTH_SECRET` (random 32+ char secret)
- `NODE_ENV=production`

> **Note on Hosting**: Quiet Steps includes a Node.js + Express + SQLite backend, so host it on a Node-capable platform with persistent disk storage for `data/app.db` (such as Render, Railway, Fly.io, or a VPS) rather than static-only hosting.
