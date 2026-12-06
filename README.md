# GiftSmith — a four-agent AI gift concierge

Built for **Netlify Unwrapped, Track 1: Gifting or holiday games**.

Tell GiftSmith who you're buying for and four agents build you a complete,
budgeted gift plan: the **Profiler** asks 3 smart adaptive questions, the
**Curator** scores a hand-curated catalog of 72 real gifts and picks the top 6
(with a reason for every pick), the **Budget Agent** assembles a recommended
set that fits your budget (hero gift + supporting gifts, maths shown), and the
**Wishlist Agent** produces a shareable wishlist link — no account, no
storage, the wishlist is encoded in the URL hash.

Every gift is a real product with an honest USD price and a "find it online"
search link. The frontend lets you unwrap each gift like a present, toggle
gifts in and out of the wishlist, and watch the budget maths update live.

## The primitive: Netlify Server

The entire backend — all four agents — runs on **Netlify Server**, the
long-running Node.js server in `netlify/server/` (`index.js` + `agents.js` +
`catalog.js`). It is the core of the app, not a decoration: every plan, every
question, every wishlist is computed server-side on `GET/POST /api/*`, and the
frontend is a static shell served from `public/`. Netlify serves static files
first and routes everything else to the server, so the API and the site share
one origin with no extra plumbing.

Why not Agent Runners? Agent Runners is a *development-time* tool — it runs AI
coding agents remotely against your repo to write code. It is not a runtime
primitive for the app itself, and an app whose runtime never uses it would
fail the "meaningfully use the featured primitive" bar. Netlify Server is the
right primitive for this app, and it is available on the free plan during
Early Access.

## Honest engineering note

The agents are a **deterministic engine** — they score the catalog with
weighted, transparent rules and show their reasoning traces. There is no LLM
API key involved, and the site says so plainly in the footer. A deterministic
engine that works instantly and flawlessly beats a "live AI" that needs a key
the user doesn't have.

## Run it locally

```bash
npm install
npm test          # 16 tests: spawns the real server and hits every endpoint
netlify dev       # serves the site + server at http://localhost:8888
```

## Deploy

```bash
netlify deploy --prod
```

Requires a Netlify account + `netlify login` (the deployer's step). Free plan
only; no paid features are used.

## Project layout

- `netlify/server/index.js` — Express app: static frontend + `/api/*` routes
- `netlify/server/catalog.js` — 72 hand-curated gifts + option lists
- `netlify/server/agents.js` — Profiler / Curator / Budget / Wishlist engine
- `public/index.html`, `styles.css`, `app.js` — the single-page frontend
- `tests/api.test.js` — 16 integration tests against the live server
