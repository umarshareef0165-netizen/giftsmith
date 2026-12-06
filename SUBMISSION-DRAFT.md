# Netlify Unwrapped — Submission Pack (DO NOT SUBMIT without the user's separate final GO)

## Submitter
- **Name:** Umar Shareef
- **Email:** umarshareef0165@gmail.com

## App
- **App name:** GiftSmith
- **One-line description:** A four-agent AI gift concierge — describe who you're buying for and the Profiler, Curator, Budget and Wishlist agents build a complete, budgeted, shareable gift plan.
- **Theme:** Gifting (Track 1)
- **Primitive:** Netlify Server
- **How the app uses the primitive:** The entire backend runs on Netlify Server — a long-running Node.js server (`netlify/server/`) that powers all four agents. Every plan, every adaptive question and every wishlist is computed server-side on `/api/*`; the frontend is a static shell in `public/`. The server is the core of the app, not a decoration.
- **Live Netlify URL:** PENDING DEPLOY — blocked on the user's Netlify sign-in (no Netlify account or CLI auth on file; see blocker below).
- **Netlify team slug:** TBD — only known after he creates/signs in to Netlify.
- **Code link (optional):** https://github.com/umarshareef0165-netizen/giftsmith (to be created; see blocker note)

## Submission form (netlify.com/unwrapped/submit)
| Field | Value |
|---|---|
| Name | Umar Shareef |
| Email | umarshareef0165@gmail.com |
| App name + one-line description | GiftSmith — A four-agent AI gift concierge that turns "I don't know what to buy them" into a complete, budgeted, shareable gift plan. |
| Live Netlify URL | (pending deploy) |
| Netlify team | (TBD after sign-in) |
| Theme | Gifting |
| Primitive used | Netlify Server |
| How the app uses it | All four agents (Profiler, Curator, Budget, Wishlist) run server-side on Netlify Server; every plan/question/wishlist is computed on /api/* and the static frontend is served from public/. |

## Verification status (all verified locally, Dec 6)
- ✅ 16/16 integration tests pass (`npm test`) — real server spawned, every endpoint exercised: health, meta, catalog (72 gifts, all fields), examples (4 personas), questions (incl. no-interests path), plan (ranked 6 gifts, ≥3 in-budget, budget maths, all 4 traces, wishlist share code), $10 and $500 budget edges, answer-sensitivity (avoid-tech), 400s on invalid input, wishlist round-trip, static frontend, JSON 404.
- ✅ `netlify dev` verified: server detected and running under the dev server; /api/health, /api/plan, static index/app.js/styles.css all serve correctly through port 8899.
- ⏳ Production deploy + live URL: NOT DONE — needs his Netlify sign-in.
- ⏳ GitHub repo `giftsmith`: NOT YET CREATED (attempt in progress; if the helper fails, note it and move on).

## Blocker — HIS step only
**Netlify account + deploy auth.** There is no Netlify account known for him and no CLI auth on this machine. To deploy he must:
1. Create/sign in to a Netlify account (free plan) — at https://app.netlify.com/signup (or sign in with GitHub/Google).
2. Tell me when it's done (or sign in via `netlify login` himself) — then I deploy with `netlify deploy --prod` and verify the live URL.

Do NOT ask him for any password or token in chat.

## Rules checklist (verified against the official rules page, Dec 6)
- ✅ Theme: gifting (Track 1)
- ✅ Primitive: Netlify Server, used as a core feature
- ✅ App is NEW (created Dec 6, 2026 — after Dec 1)
- ✅ Solo entry, 18+
- ✅ Free plan only — $0 spent, no paid plan, no paid credits
- ✅ Pakistan NOT on the exclusion list (verified from rules §2)
- ✅ App will be deployed on Netlify, publicly accessible and free through Dec 31, 2026
- ✅ One app per theme (this is the only Track 1 entry)
- ⏳ Submission: NOT filed — needs his final GO after the live app is shown

## Deadline
- Track 1 submissions close **Tue Dec 8, 12:59 PM PKT (Mon Dec 7, 11:59 PM PT)**.
- Track 2 (work tools / year in review) closes Tue Dec 15, 12:59 PM PKT — fallback only.
