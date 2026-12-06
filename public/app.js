// GiftSmith frontend — drives the 4-step concierge flow.
// All agent work happens server-side on Netlify Server; this file only
// renders the brief, the questions, the agent theatre and the gift plan.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const FALLBACK_META = {
  labels: {
    interests: { coffee: "coffee", cooking: "cooking", tech: "tech & gadgets", gaming: "gaming", books: "books", music: "music", fitness: "fitness", outdoors: "the outdoors", art: "art & crafts", gardening: "gardening", travel: "travel", selfcare: "self-care", movies: "movies", pets: "pets", fashion: "fashion", home: "home & cosy things" },
    rel: { dad: "Dad", mum: "Mum", partner: "Partner", friend: "Friend", sibling: "Sibling", colleague: "Colleague", kid: "Child / teen", grandparent: "Grandparent" },
    occasion: { christmas: "Christmas", birthday: "a birthday", anniversary: "an anniversary", housewarming: "a housewarming", graduation: "a graduation", thankyou: "a thank-you" },
    vibe: { practical: "practical", sentimental: "sentimental", fun: "fun", luxury: "luxury" },
  },
  interests: ["coffee", "cooking", "tech", "gaming", "books", "music", "fitness", "outdoors", "art", "gardening", "travel", "selfcare", "movies", "pets", "fashion", "home"],
};

let META = FALLBACK_META;
let profile = null;
let plan = null;
let wishlistIds = new Set();

const AGENTS = [
  { key: "profiler", emoji: "🕵️", name: "Profiler Agent", role: "Reads the brief, spots the gaps" },
  { key: "curator", emoji: "🎁", name: "Curator Agent", role: "Scores all 72 gifts, picks the top 6" },
  { key: "budget", emoji: "🧮", name: "Budget Agent", role: "Builds a set that fits the budget" },
  { key: "wishlist", emoji: "🔗", name: "Wishlist Agent", role: "Assembles the shareable wishlist" },
];

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.errors && data.errors.join(" ")) || `Request failed (${res.status})`);
  return data;
}

function show(id) {
  ["step-brief", "step-questions", "step-agents", "step-plan", "wishlist-view"].forEach((s) => {
    document.getElementById(s).hidden = s !== id;
  });
  document.getElementById(id).scrollIntoView({ behavior: "smooth", block: "start" });
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------------------------------------------------------------------------
// Step 1 — the brief
// ---------------------------------------------------------------------------
async function init() {
  try {
    META = await api("/api/meta");
  } catch {
    META = FALLBACK_META;
  }
  const chips = $("#interest-chips");
  META.interests.forEach((key) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.dataset.interest = key;
    b.textContent = META.labels.interests[key] || key;
    b.onclick = () => b.classList.toggle("on");
    chips.appendChild(b);
  });
  $$("#vibe-chips .chip").forEach((b) => {
    if (b.dataset.vibe === "practical") b.classList.add("on");
    b.onclick = () => {
      $$("#vibe-chips .chip").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
    };
  });
  const budget = $("#f-budget");
  const out = $("#budget-out");
  const syncBudget = () => { out.textContent = `$${budget.value}`; };
  budget.addEventListener("input", syncBudget);
  syncBudget();

  try {
    const { examples } = await api("/api/examples");
    const wrap = $("#example-buttons");
    examples.forEach((ex) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = ex.label;
      b.onclick = () => startFromExample(ex.profile);
      wrap.appendChild(b);
    });
  } catch { /* examples are a bonus, not a blocker */ }

  $("#brief-form").addEventListener("submit", (e) => {
    e.preventDefault();
    startFromForm();
  });
  $("#run-agents").addEventListener("click", runAgents);
  $("#unwrap-all").addEventListener("click", () => $$(".gift").forEach((g) => g.classList.add("unwrapped")));
  $("#copy-link").addEventListener("click", copyWishlistLink);
  $("#start-over").addEventListener("click", () => { plan = null; show("step-brief"); });

  // Shared-wishlist view from a link (#w=<code>)
  const hash = location.hash || "";
  if (hash.startsWith("#w=")) {
    const code = hash.slice(3);
    showWishlist(code);
  }
}

function readProfile() {
  return {
    name: $("#f-name").value.trim(),
    relationship: $("#f-rel").value,
    age: $("#f-age").value,
    occasion: $("#f-occasion").value,
    interests: $$("#interest-chips .chip.on").map((b) => b.dataset.interest),
    budget: Number($("#f-budget").value),
    vibe: $("#vibe-chips .chip.on")?.dataset.vibe || "practical",
    hardToBuyFor: $("#f-hard").checked,
    note: $("#f-note").value.trim(),
  };
}

function applyProfileToForm(p) {
  $("#f-name").value = p.name || "";
  $("#f-rel").value = p.relationship || "friend";
  $("#f-age").value = p.age || "";
  $("#f-occasion").value = p.occasion || "christmas";
  $$("#interest-chips .chip").forEach((b) => b.classList.toggle("on", (p.interests || []).includes(b.dataset.interest)));
  $("#f-budget").value = p.budget || 50;
  $("#budget-out").textContent = `$${$("#f-budget").value}`;
  $$("#vibe-chips .chip").forEach((b) => b.classList.toggle("on", b.dataset.vibe === (p.vibe || "practical")));
  $("#f-hard").checked = !!p.hardToBuyFor;
  $("#f-note").value = p.note || "";
}

async function askQuestions(p) {
  profile = p;
  $("#brief-error").hidden = true;
  try {
    const { questions } = await api("/api/questions", { method: "POST", body: JSON.stringify({ profile: p }) });
    renderQuestions(questions);
    show("step-questions");
  } catch (err) {
    const el = $("#brief-error");
    el.textContent = err.message;
    el.hidden = false;
  }
}

function startFromForm() { askQuestions(readProfile()); }
function startFromExample(p) { applyProfileToForm(p); askQuestions({ ...p }); }

// ---------------------------------------------------------------------------
// Step 2 — profiler questions
// ---------------------------------------------------------------------------
function renderQuestions(questions) {
  const list = $("#question-list");
  list.innerHTML = "";
  questions.forEach((q, i) => {
    const card = document.createElement("div");
    card.className = "qcard";
    card.dataset.qid = q.id;
    card.innerHTML = `<h3>${i + 1}. ${esc(q.text)}</h3><div class="chips"></div>
      <input type="text" placeholder="Or type your own answer…" maxlength="120">
      <button type="button" class="qskip">Skip this one</button>`;
    const chips = $(".chips", card);
    q.options.forEach((opt) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = opt;
      b.onclick = () => {
        $$(".chip", chips).forEach((x) => x.classList.remove("on"));
        b.classList.add("on");
        $("input", card).value = "";
      };
      chips.appendChild(b);
    });
    $(".qskip", card).onclick = () => {
      $$(".chip", chips).forEach((x) => x.classList.remove("on"));
      $("input", card).value = "";
      card.style.opacity = "0.45";
    };
    $("input", card).addEventListener("input", () => {
      $$(".chip", chips).forEach((x) => x.classList.remove("on"));
      card.style.opacity = "1";
    });
    list.appendChild(card);
  });
}

function readAnswers() {
  return $$("#question-list .qcard").map((card) => {
    const picked = $(".chip.on", card);
    const typed = $("input", card).value.trim();
    const answer = picked ? picked.textContent : typed;
    return { questionId: card.dataset.qid, answer: answer || "" };
  }).filter((a) => a.answer);
}

// ---------------------------------------------------------------------------
// Step 3 — agents at work
// ---------------------------------------------------------------------------
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function runAgents() {
  const answers = readAnswers();
  show("step-agents");
  const cardsEl = $("#agent-cards");
  cardsEl.innerHTML = "";
  const cards = AGENTS.map((a) => {
    const el = document.createElement("div");
    el.className = "agent";
    el.innerHTML = `<div class="agent-head"><span class="agent-emoji">${a.emoji}</span>
      <div><h3>${a.name}</h3><p>${a.role}</p></div>
      <span class="status">Waiting</span></div><ul class="trace" hidden></ul>`;
    cardsEl.appendChild(el);
    return el;
  });

  let result;
  try {
    result = await api("/api/plan", { method: "POST", body: JSON.stringify({ profile, answers }) });
  } catch (err) {
    $("#agent-status").textContent = `Something went wrong: ${err.message} — please go back and try again.`;
    return;
  }
  plan = result;

  for (let i = 0; i < AGENTS.length; i++) {
    const key = AGENTS[i].key;
    const el = cards[i];
    const status = $("#agent-status");
    status.textContent = `${AGENTS[i].name} is working${"…"}`;
    el.classList.add("active");
    $(".status", el).innerHTML = '<span class="dots">Thinking</span>';
    await sleep(650);
    const trace = result.traces[key] || [];
    const ul = $(".trace", el);
    ul.hidden = false;
    for (const line of trace) {
      const li = document.createElement("li");
      li.textContent = line;
      ul.appendChild(li);
      await sleep(260);
    }
    el.classList.remove("active");
    el.classList.add("done");
    $(".status", el).textContent = "Done ✓";
  }
  $("#agent-status").textContent = "All four agents agree — your gift plan is ready.";
  await sleep(700);
  renderPlan();
  show("step-plan");
}

// ---------------------------------------------------------------------------
// Step 4 — the gift plan
// ---------------------------------------------------------------------------
function renderPlan() {
  const p = plan.profile;
  const name = p.name || "someone special";
  $("#plan-title").textContent = `A gift plan for ${name}`;
  $("#plan-sub").textContent =
    `${META.labels.occasion[p.occasion] || p.occasion} · $${p.budget} budget · ${META.labels.vibe[p.vibe] || p.vibe} vibe` +
    (p.relationship ? ` · ${META.labels.rel[p.relationship] || p.relationship}` : "") +
    (p.hardToBuyFor ? ` · hard to buy for` : "");

  wishlistIds = new Set(plan.budget.recommended);
  renderBudget();
  renderGifts();

  const tl = $("#trace-list");
  tl.innerHTML = "";
  AGENTS.forEach((a) => {
    const h = document.createElement("h4");
    h.textContent = `${a.emoji} ${a.name}`;
    const ul = document.createElement("ul");
    (plan.traces[a.key] || []).forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      ul.appendChild(li);
    });
    tl.append(h, ul);
  });
}

function currentWishlistItems() {
  return plan.gifts.filter((g) => wishlistIds.has(g.id));
}

function renderBudget() {
  const items = currentWishlistItems();
  const spent = items.reduce((s, g) => s + g.price, 0);
  const budget = plan.profile.budget;
  const remaining = budget - spent;
  const pct = Math.min(100, Math.round((100 * spent) / budget));
  const el = $("#budget-panel");
  el.innerHTML = `
    <div class="nums">
      <div><b>$${budget}</b><span>Budget</span></div>
      <div><b>$${spent}</b><span>Planned spend</span></div>
      <div><b>${remaining >= 0 ? "$" + remaining : "−$" + Math.abs(remaining)}</b><span>${remaining >= 0 ? "Left over" : "Over budget"}</span></div>
      <div><b>${items.length} gift${items.length === 1 ? "" : "s"}</b><span>In your wishlist</span></div>
    </div>
    <div class="bar"><div style="width:${pct}%"></div></div>
    <p>${remaining >= 0
      ? (remaining === 0 ? "Right on the money — the plan uses the full budget." : `You're $${remaining} under budget — keep it, or tap a gift to add an extra.`)
      : `You're $${Math.abs(remaining)} over budget — tap a gift to remove it from the wishlist.`}</p>`;
}

function renderGifts() {
  const grid = $("#gift-grid");
  grid.innerHTML = "";
  plan.gifts.forEach((g) => {
    const inPlan = plan.budget.recommended.includes(g.id);
    const inWish = wishlistIds.has(g.id);
    const card = document.createElement("article");
    card.className = `gift wrapped${inWish ? "" : " out"}`;
    card.dataset.id = g.id;
    const tag = g.overBudget
      ? `<span class="tag stretch">Stretch pick — $${g.price - plan.profile.budget} over budget</span>`
      : inPlan
        ? `<span class="tag plan">★ In your plan</span>`
        : `<span class="tag alt">Alternate</span>`;
    card.innerHTML = `
      <button class="wrap-cover" aria-label="Unwrap ${esc(g.name)}"><span class="bow">🎁</span><span>Tap to unwrap</span></button>
      <span class="match">${g.match}% match</span>
      <div class="gift-body">
        <span class="cat">${esc(g.category)}</span>
        <h3>${esc(g.name)}</h3>
        ${tag}
        <div class="price">$${g.price}</div>
        <p class="blurb">${esc(g.blurb)}</p>
        <ul class="reasons">${g.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
        <div class="links">
          <button class="wish-btn${inWish ? " on" : ""}">${inWish ? "✓ In wishlist" : "+ Wishlist"}</button>
          <a href="${esc(g.searchUrl)}" target="_blank" rel="noopener">Find it online ↗</a>
        </div>
      </div>`;
    $(".wrap-cover", card).addEventListener("click", () => card.classList.add("unwrapped"));
    $(".wish-btn", card).addEventListener("click", (e) => {
      e.stopPropagation();
      if (wishlistIds.has(g.id)) wishlistIds.delete(g.id);
      else wishlistIds.add(g.id);
      renderBudget();
      renderGifts();
    });
    grid.appendChild(card);
  });
}

function shareCode() {
  const payload = { n: plan.profile.name || "Someone special", o: plan.profile.occasion, b: plan.profile.budget, items: [...wishlistIds] };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function copyWishlistLink() {
  const url = `${location.origin}${location.pathname}#w=${shareCode()}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  const note = $("#copy-note");
  note.hidden = false;
  setTimeout(() => { note.hidden = true; }, 4000);
}

// ---------------------------------------------------------------------------
// Shared-wishlist view
// ---------------------------------------------------------------------------
async function showWishlist(code) {
  try {
    const data = await api(`/api/wishlist/${encodeURIComponent(code)}`);
    $("#wv-title").textContent = `A gift wishlist for ${data.recipient}`;
    $("#wv-sub").textContent = `${META.labels.occasion[data.occasion] || data.occasion} · Budget $${data.budget}`;
    const ul = $("#wv-list");
    ul.innerHTML = "";
    data.items.forEach((g) => {
      const li = document.createElement("li");
      li.innerHTML = `<span>${esc(g.name)} <span class="muted">— ${esc(g.category)}</span></span><span class="p">$${g.price}</span>`;
      ul.appendChild(li);
    });
    $("#wv-total").textContent = `Total: $${data.total} (budget $${data.budget})`;
    show("wishlist-view");
  } catch (err) {
    alert(`That wishlist link could not be opened: ${err.message}`);
  }
}

init();
