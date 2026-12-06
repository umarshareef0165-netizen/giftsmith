// GiftSmith server — runs on Netlify Server (netlify/server/index.js).
// The whole gift-concierge backend lives here: the four agents (Profiler, Curator,
// Budget, Wishlist) run server-side on every request. The frontend is a static
// site in public/; Netlify serves static files first and routes everything else
// (including /api/*) to this server. No SPA catch-all redirect is used, on purpose.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOG, INTERESTS, RELATIONSHIPS, AGE_BANDS, VIBES, OCCASIONS } from "./catalog.js";
import { LABELS, EXAMPLES, normaliseProfile, getQuestions, runPlan } from "./agents.js";

const app = express();
app.use(express.json({ limit: "64kb" }));

// Serve the frontend as well when the files sit next to the server (local dev
// and direct `node` runs). In production the CDN serves public/ first, so this
// is only a fallback and never shadows the static files.
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
if (fs.existsSync(publicDir)) app.use(express.static(publicDir));

app.get("/api/health", (req, res) => {
  res.json({ ok: true, app: "giftsmith", primitive: "netlify-server", catalog: CATALOG.length, time: new Date().toISOString() });
});

app.get("/api/meta", (req, res) => {
  res.json({ labels: LABELS, interests: INTERESTS, relationships: RELATIONSHIPS, ageBands: AGE_BANDS, vibes: VIBES, occasions: OCCASIONS });
});

app.get("/api/catalog", (req, res) => {
  res.json({ count: CATALOG.length, gifts: CATALOG });
});

app.get("/api/examples", (req, res) => {
  res.json({ examples: EXAMPLES });
});

app.post("/api/questions", (req, res) => {
  const { profile, errors } = normaliseProfile(req.body?.profile || {});
  if (errors.length) return res.status(400).json({ ok: false, errors });
  res.json({ ok: true, questions: getQuestions(profile) });
});

app.post("/api/plan", (req, res) => {
  const result = runPlan(req.body || {});
  if (result.errors) return res.status(400).json({ ok: false, errors: result.errors });
  res.json({ ok: true, ...result });
});

app.get("/api/wishlist/:code", (req, res) => {
  try {
    const payload = JSON.parse(Buffer.from(req.params.code, "base64url").toString("utf8"));
    if (!payload || !Array.isArray(payload.items)) throw new Error("bad payload");
    const byId = new Map(CATALOG.map((g) => [g.id, g]));
    const items = payload.items.map((id) => byId.get(id)).filter(Boolean);
    if (!items.length) return res.status(404).json({ ok: false, errors: ["Wishlist is empty or expired."] });
    res.json({
      ok: true,
      recipient: typeof payload.n === "string" ? payload.n : "Someone special",
      occasion: typeof payload.o === "string" ? payload.o : "christmas",
      budget: Number(payload.b) || 0,
      total: items.reduce((s, g) => s + g.price, 0),
      items: items.map((g) => ({ ...g, searchUrl: `https://www.google.com/search?q=${encodeURIComponent(g.name + " gift buy")}` })),
    });
  } catch {
    res.status(400).json({ ok: false, errors: ["That wishlist link could not be read."] });
  }
});

app.use("/api", (req, res) => res.status(404).json({ ok: false, errors: ["Unknown API route."] }));

// Anything else that reaches the server (no static file matched) is a 404.
// The server owns its own 404s by design.
app.use((req, res) => res.status(404).type("text").send("Not found — GiftSmith lives at /"));

const PORT = process.env.PORT ? Number(process.env.PORT) : 8888;
app.listen(PORT, () => {
  console.log(`GiftSmith server listening on port ${PORT} (Netlify Server)`);
});

export default app;
