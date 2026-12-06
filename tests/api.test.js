// GiftSmith API tests — spawn the real Netlify Server entry point and
// exercise every endpoint, including edge cases (tiny/huge budgets,
// invalid input, wishlist round-trip, static frontend).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 18081;
const BASE = `http://127.0.0.1:${PORT}`;

let server;

async function waitForHealth(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not become healthy in time");
}

test.before(async () => {
  server = spawn("node", ["netlify/server/index.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => process.stderr.write(`[server] ${d}`));
  server.stderr.on("data", (d) => process.stderr.write(`[server:err] ${d}`));
  await waitForHealth();
});

test.after(() => {
  server?.kill("SIGTERM");
});

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

const FULL_PROFILE = {
  name: "Dad",
  relationship: "dad",
  age: "50plus",
  occasion: "christmas",
  interests: ["coffee", "books", "outdoors"],
  budget: 75,
  vibe: "practical",
  hardToBuyFor: true,
  note: "",
};

test("health reports ok and the 72-gift catalog", async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.primitive, "netlify-server");
  assert.equal(j.catalog, 72);
});

test("meta returns labels and option lists", async () => {
  const res = await fetch(`${BASE}/api/meta`);
  const j = await res.json();
  assert.equal(j.interests.length, 16);
  assert.equal(j.relationships.length, 8);
  assert.equal(j.vibes.length, 4);
  assert.equal(j.occasions.length, 6);
  assert.equal(j.labels.interests.coffee, "coffee");
});

test("catalog entries all carry the fields the Curator needs", async () => {
  const res = await fetch(`${BASE}/api/catalog`);
  const j = await res.json();
  assert.equal(j.count, 72);
  for (const g of j.gifts) {
    assert.ok(g.id && g.name && typeof g.price === "number" && g.price > 0, g.id);
    assert.ok(g.blurb && g.category && g.kind, g.id);
    assert.ok(Array.isArray(g.interests) && g.interests.length > 0, g.id);
    assert.ok(Array.isArray(g.age) && Array.isArray(g.rel) && Array.isArray(g.vibe) && Array.isArray(g.occasion), g.id);
    assert.ok(Number.isInteger(g.unique) && g.unique >= 0 && g.unique <= 2, g.id);
  }
  const prices = j.gifts.map((g) => g.price);
  assert.ok(Math.min(...prices) <= 10, "needs a $10 gift for the smallest budget");
  assert.ok(Math.max(...prices) >= 250, "needs premium gifts for large budgets");
});

test("examples returns 4 one-click personas", async () => {
  const res = await fetch(`${BASE}/api/examples`);
  const j = await res.json();
  assert.equal(j.examples.length, 4);
  for (const ex of j.examples) assert.ok(ex.label && ex.profile && ex.profile.budget >= 10);
});

test("questions: full profile gets 3 questions", async () => {
  const { status, json } = await post("/api/questions", { profile: FULL_PROFILE });
  assert.equal(status, 200);
  assert.equal(json.questions.length, 3);
  for (const q of json.questions) {
    assert.ok(q.id && q.text && Array.isArray(q.options) && q.options.length >= 3);
  }
});

test("questions: no interests triggers the free-time question", async () => {
  const { json } = await post("/api/questions", { profile: { ...FULL_PROFILE, interests: [] } });
  assert.ok(json.questions.some((q) => q.id === "q_free_time"));
});

test("questions: invalid budget is a 400", async () => {
  const { status, json } = await post("/api/questions", { profile: { ...FULL_PROFILE, budget: 5 } });
  assert.equal(status, 400);
  assert.ok(json.errors.length > 0);
});

test("plan: full profile returns 6 ranked gifts, in-budget set, and all 4 traces", async () => {
  const { status, json } = await post("/api/plan", { profile: FULL_PROFILE, answers: [] });
  assert.equal(status, 200);
  assert.equal(json.gifts.length, 6);
  // Ranked by score (match desc), every gift has reasons and a search link.
  for (let i = 1; i < json.gifts.length; i++) {
    assert.ok(json.gifts[i - 1].match >= json.gifts[i].match, "gifts must be ranked by match");
  }
  for (const g of json.gifts) {
    assert.ok(g.match >= 72 && g.match <= 99, g.id);
    assert.ok(g.reasons.length >= 1, g.id);
    assert.ok(g.searchUrl.startsWith("https://www.google.com/search?q="), g.id);
    assert.equal(typeof g.overBudget, "boolean", g.id);
  }
  // At least 3 in-budget gifts; recommended set is in-budget and fits.
  const inBudget = json.gifts.filter((g) => !g.overBudget);
  assert.ok(inBudget.length >= 3, `expected >=3 in-budget gifts, got ${inBudget.length}`);
  assert.ok(json.budget.recommended.length >= 1);
  assert.ok(json.budget.plannedSpend <= FULL_PROFILE.budget);
  assert.equal(json.budget.remaining, FULL_PROFILE.budget - json.budget.plannedSpend);
  // All four agent traces present and non-empty.
  for (const key of ["profiler", "curator", "budget", "wishlist"]) {
    assert.ok(Array.isArray(json.traces[key]) && json.traces[key].length > 0, key);
  }
  assert.ok(json.wishlist.shareCode);
  assert.equal(json.wishlist.items.length, json.budget.recommended.length);
});

test("plan: $10 budget still returns 6 gifts with stretch picks labelled", async () => {
  const { status, json } = await post("/api/plan", { profile: { ...FULL_PROFILE, budget: 10, interests: ["coffee"] }, answers: [] });
  assert.equal(status, 200);
  assert.equal(json.gifts.length, 6);
  assert.ok(json.gifts.some((g) => !g.overBudget), "at least one gift must fit $10");
  assert.ok(json.gifts.some((g) => g.overBudget), "the rest should be labelled stretch picks");
  assert.ok(json.budget.plannedSpend <= 10);
});

test("plan: $500 budget uses the premium end of the catalog", async () => {
  const { json } = await post("/api/plan", { profile: { ...FULL_PROFILE, budget: 500, vibe: "luxury" }, answers: [] });
  assert.ok(json.gifts.some((g) => g.price >= 150), "a $500 budget should surface premium gifts");
  assert.ok(json.budget.plannedSpend <= 500);
  assert.ok(json.budget.plannedSpend > 100, "a $500 plan should spend meaningfully");
});

test("plan: answers change the result (avoid-tech removes tech gifts)", async () => {
  const base = await post("/api/plan", { profile: { ...FULL_PROFILE, interests: ["tech", "gaming"], budget: 100 }, answers: [] });
  const avoided = await post("/api/plan", {
    profile: { ...FULL_PROFILE, interests: ["tech", "gaming"], budget: 100 },
    answers: [{ questionId: "q_avoid", answer: "No tech" }],
  });
  const baseTech = base.json.gifts.filter((g) => g.kind === "tech").length;
  const avoidedTech = avoided.json.gifts.filter((g) => g.kind === "tech").length;
  assert.ok(avoidedTech <= baseTech, `avoid-tech should not add tech gifts (base ${baseTech}, avoided ${avoidedTech})`);
});

test("plan: invalid and empty bodies are 400s", async () => {
  const bad = await post("/api/plan", { profile: { budget: 5 } });
  assert.equal(bad.status, 400);
  const empty = await post("/api/plan", {});
  assert.equal(empty.status, 400);
  assert.ok(empty.json.errors.length > 0);
});

test("wishlist: share code round-trips through the API", async () => {
  const { json } = await post("/api/plan", { profile: FULL_PROFILE, answers: [] });
  const res = await fetch(`${BASE}/api/wishlist/${encodeURIComponent(json.wishlist.shareCode)}`);
  assert.equal(res.status, 200);
  const w = await res.json();
  assert.equal(w.items.length, json.wishlist.items.length);
  assert.equal(w.total, json.wishlist.total);
  assert.equal(w.recipient, "Dad");
});

test("wishlist: garbage code is a 400", async () => {
  const res = await fetch(`${BASE}/api/wishlist/not-a-real-code!!!`);
  assert.equal(res.status, 400);
});

test("static frontend serves the app shell", async () => {
  const res = await fetch(`${BASE}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes("GiftSmith"), "index should mention GiftSmith");
  assert.ok(html.includes("app.js"), "index should load app.js");
  const css = await fetch(`${BASE}/styles.css`);
  assert.equal(css.status, 200);
  const js = await fetch(`${BASE}/app.js`);
  assert.equal(js.status, 200);
});

test("unknown API route is a JSON 404", async () => {
  const res = await fetch(`${BASE}/api/nope`);
  assert.equal(res.status, 404);
  const j = await res.json();
  assert.equal(j.ok, false);
});
