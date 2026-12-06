// GiftSmith agents — a deterministic multi-agent engine.
// Four agents collaborate on every gift plan, and each one shows its reasoning:
//   1. Profiler Agent — reads the brief, spots gaps, asks 3 smart follow-up questions.
//   2. Curator Agent  — scores all 72 gifts against the signals and picks the top 6.
//   3. Budget Agent   — builds a recommended set that fits the budget, with the maths shown.
//   4. Wishlist Agent — assembles the shareable wishlist and its link.
// No LLM key, no waiting, no invented products: the agents score a hand-curated
// catalog and show exactly why each gift was picked. That is stated honestly on the site.

import { CATALOG } from "./catalog.js";

export const LABELS = {
  interests: { coffee: "coffee", cooking: "cooking", tech: "tech & gadgets", gaming: "gaming", books: "books", music: "music", fitness: "fitness", outdoors: "the outdoors", art: "art & crafts", gardening: "gardening", travel: "travel", selfcare: "self-care", movies: "movies", pets: "pets", fashion: "fashion", home: "home & cosy things" },
  rel: { dad: "Dad", mum: "Mum", partner: "Partner", friend: "Friend", sibling: "Sibling", colleague: "Colleague", kid: "Child / teen", grandparent: "Grandparent" },
  age: { teen: "under 18", "20s": "in their 20s", "30s": "in their 30s", "40s": "in their 40s", "50plus": "50 or older" },
  vibe: { practical: "practical", sentimental: "sentimental", fun: "fun", luxury: "luxury" },
  occasion: { christmas: "Christmas", birthday: "a birthday", anniversary: "an anniversary", housewarming: "a housewarming", graduation: "a graduation", thankyou: "a thank-you" },
  kind: { tech: "tech", food: "food or drink", book: "books", wearable: "clothes", fragile: "fragile things", experience: "experiences", home: "homeware", other: "other" },
};

// ---------------------------------------------------------------------------
// Normalisation / validation
// ---------------------------------------------------------------------------
const KNOWN = {
  interests: new Set(Object.keys(LABELS.interests)),
  rel: new Set(Object.keys(LABELS.rel)),
  age: new Set(Object.keys(LABELS.age)),
  vibe: new Set(Object.keys(LABELS.vibe)),
  occasion: new Set(Object.keys(LABELS.occasion)),
};

export function normaliseProfile(input = {}) {
  const errors = [];
  const budget = Number(input.budget);
  if (!Number.isFinite(budget)) errors.push("Budget is required.");
  else if (budget < 10) errors.push("Budget must be at least $10.");
  else if (budget > 500) errors.push("Budget must be $500 or less.");

  const profile = {
    name: typeof input.name === "string" ? input.name.trim().slice(0, 40) : "",
    relationship: KNOWN.rel.has(input.relationship) ? input.relationship : "",
    age: KNOWN.age.has(input.age) ? input.age : "",
    occasion: KNOWN.occasion.has(input.occasion) ? input.occasion : "christmas",
    interests: Array.isArray(input.interests) ? [...new Set(input.interests.filter((i) => KNOWN.interests.has(i)))] : [],
    budget: Number.isFinite(budget) ? Math.round(budget) : 0,
    vibe: KNOWN.vibe.has(input.vibe) ? input.vibe : "practical",
    hardToBuyFor: input.hardToBuyFor === true,
    note: typeof input.note === "string" ? input.note.trim().slice(0, 200) : "",
  };
  return { profile, errors };
}

// ---------------------------------------------------------------------------
// Profiler Agent — adaptive follow-up questions
// ---------------------------------------------------------------------------
const INTEREST_WORDS = {
  coffee: ["coffee", "espresso", "latte", "café", "cafe", "barista"],
  cooking: ["cook", "bake", "baking", "food", "chef", "kitchen", "recipe"],
  tech: ["tech", "gadget", "computer", "phone", "laptop", "coding", "code"],
  gaming: ["game", "gaming", "xbox", "playstation", "nintendo", "chess"],
  books: ["book", "read", "novel", "poetry"],
  music: ["music", "guitar", "piano", "vinyl", "concert", "sing"],
  fitness: ["gym", "run", "yoga", "sport", "fitness", "workout", "swim"],
  outdoors: ["hike", "hiking", "camp", "fish", "garden", "walk", "nature", "trail"],
  art: ["art", "paint", "draw", "craft", "photo", "camera"],
  gardening: ["garden", "plant", "flower"],
  travel: ["travel", "trip", "fly", "holiday", "beach"],
  selfcare: ["spa", "relax", "bath", "sleep", "massage", "yoga"],
  movies: ["film", "movie", "cinema", "tv", "series", "netflix"],
  pets: ["dog", "cat", "pet"],
  fashion: ["fashion", "clothes", "style", "makeup"],
  home: ["home", "house", "decor", "candle", "cosy", "cozy"],
};

function scanInterests(text) {
  const lower = ` ${String(text || "").toLowerCase()} `;
  const found = [];
  for (const [interest, words] of Object.entries(INTEREST_WORDS)) {
    if (words.some((w) => lower.includes(w))) found.push(interest);
  }
  return found;
}

const QUESTION_BANK = [
  {
    id: "q_free_time",
    text: "What do they spend their free time on?",
    options: ["Reading", "Cooking", "The outdoors", "Gaming", "Music", "Fitness", "Travel", "Making things"],
    applies: (p) => p.interests.length === 0,
    apply(answer, sig) {
      const picked = scanInterests(answer);
      if (picked.length) picked.forEach((i) => sig.interests.add(i));
      else sig.interests.add("books");
      sig.trace.push(`Free-time answer added interest signals: ${[...sig.interests].map((i) => LABELS.interests[i]).join(", ")}.`);
    },
  },
  {
    id: "q_strategy_big",
    text: "One big splurge, or several great gifts?",
    options: ["One big gift", "A few great gifts", "A mix of both"],
    applies: (p) => p.budget >= 150,
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      sig.strategy = a.includes("big") ? "splurge" : a.includes("few") ? "spread" : "mix";
      sig.trace.push(`Budget strategy set to "${sig.strategy}" from the splurge question.`);
    },
  },
  {
    id: "q_strategy_small",
    text: "One thoughtful gift, or a few small surprises?",
    options: ["One thoughtful gift", "A few small ones"],
    applies: (p) => p.budget < 30,
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      sig.strategy = a.includes("few") || a.includes("small") ? "spread" : "splurge";
      sig.trace.push(`Budget strategy set to "${sig.strategy}" from the small-budget question.`);
    },
  },
  {
    id: "q_hard",
    text: "What's something they've mentioned wanting lately?",
    options: ["Something practical", "Something fun", "An experience", "Honestly, no clue"],
    applies: (p) => p.hardToBuyFor,
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      if (a.includes("experience")) sig.boostExperience = true;
      if (a.includes("fun")) sig.boostUnique = true;
      if (a.includes("no clue")) sig.boostUnique = true;
      sig.trace.push(`Hard-to-buy-for answer noted — leaning on unusual and experience gifts.`);
    },
  },
  {
    id: "q_memory",
    text: "Is there a shared memory we can build the gift around?",
    options: ["A trip together", "A childhood memory", "An inside joke", "Just something heartfelt"],
    applies: (p) => p.vibe === "sentimental",
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      if (a.includes("trip")) sig.boostExperience = true;
      if (a.includes("joke")) sig.boostUnique = true;
      sig.trace.push(`Sentimental angle recorded — favouring gifts with a story behind them.`);
    },
  },
  {
    id: "q_avoid",
    text: "Anything they definitely DON'T want?",
    options: ["No tech", "No clothes", "No food or drink", "No books", "Nothing — all good"],
    applies: () => true,
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      const map = { tech: "tech", clothes: "wearable", "food or drink": "food", books: "book" };
      for (const [word, kind] of Object.entries(map)) {
        if (a.includes(word)) {
          sig.avoid.add(kind);
          sig.trace.push(`Avoiding ${LABELS.kind[kind]} — ruled out by the "don't want" answer.`);
        }
      }
    },
  },
  {
    id: "q_adventure",
    text: "How adventurous should we be?",
    options: ["Safe classics", "A little surprising", "Go wild"],
    applies: () => true,
    apply(answer, sig) {
      const a = String(answer).toLowerCase();
      sig.adventure = a.includes("wild") ? "wild" : a.includes("surprising") ? "some" : "safe";
      sig.trace.push(`Adventurousness set to "${sig.adventure}".`);
    },
  },
];

export function getQuestions(profile) {
  const picked = [];
  for (const q of QUESTION_BANK) {
    if (picked.length >= 3) break;
    if (q.applies(profile)) picked.push({ id: q.id, text: q.text, options: q.options });
  }
  return picked;
}

// ---------------------------------------------------------------------------
// Curator Agent — score the whole catalog
// ---------------------------------------------------------------------------
function scoreGift(gift, sig) {
  let score = 0;
  const reasons = [];

  const matched = gift.interests.filter((i) => sig.interests.has(i));
  if (matched.length) {
    score += Math.min(matched.length, 3) * 3;
    reasons.push(
      `Matches their love of ${LABELS.interests[matched[0]]}${matched[1] ? ` and ${LABELS.interests[matched[1]]}` : ""}`
    );
  }
  if (sig.relationship && gift.rel.includes(sig.relationship)) {
    score += 2;
    reasons.push(`A classic pick for ${LABELS.rel[sig.relationship]}`);
  }
  if (sig.age) {
    if (gift.age.includes(sig.age)) {
      score += 2;
      reasons.push(`Suits someone ${LABELS.age[sig.age]}`);
    }
  } else {
    score += 1;
  }
  if (gift.vibe.includes(sig.vibe)) {
    score += 2;
    reasons.push(`Fits the ${LABELS.vibe[sig.vibe]} vibe you picked`);
  }
  if (gift.occasion.includes(sig.occasion)) {
    score += 1;
    reasons.push(`Great for ${LABELS.occasion[sig.occasion]}`);
  }
  if (gift.price <= sig.budget) {
    const ratio = gift.price / sig.budget;
    if (sig.strategy === "splurge") score += ratio >= 0.4 ? 3 : 1;
    else if (sig.strategy === "spread") score += ratio <= 0.35 ? 3 : 1;
    else score += ratio >= 0.15 && ratio <= 0.7 ? 2 : 1;
  } else {
    score -= 6;
  }
  if (sig.hardToBuyFor) score += gift.unique * 2;
  if (sig.boostUnique) score += gift.unique * 2;
  if (sig.adventure === "safe" && gift.unique === 0) score += 2;
  if (sig.adventure === "wild") score += gift.unique * 2;
  if (sig.boostExperience && gift.kind === "experience") score += 3;
  if (sig.avoid.has(gift.kind)) score -= 10;

  return { score, reasons: reasons.slice(0, 2) };
}

export function curate(profile, answers = []) {
  const sig = {
    interests: new Set(profile.interests),
    relationship: profile.relationship,
    age: profile.age,
    occasion: profile.occasion,
    budget: profile.budget,
    vibe: profile.vibe,
    hardToBuyFor: profile.hardToBuyFor,
    strategy: profile.budget >= 150 ? "splurge" : profile.budget < 30 ? "spread" : "mix",
    avoid: new Set(),
    adventure: "some",
    boostUnique: false,
    boostExperience: false,
    trace: [],
  };
  // Free-text note adds interest signals.
  if (profile.note) {
    const found = scanInterests(profile.note);
    found.forEach((i) => sig.interests.add(i));
    if (found.length) sig.trace.push(`Your note mentioned ${found.map((i) => LABELS.interests[i]).join(", ")} — added to the signals.`);
  }
  // Answers feed the signals.
  for (const a of answers) {
    const q = QUESTION_BANK.find((qq) => qq.id === a.questionId);
    if (q && typeof a.answer === "string" && a.answer.trim()) q.apply(a.answer, sig);
  }

  const scored = CATALOG.map((gift) => {
    const { score, reasons } = scoreGift(gift, sig);
    return { ...gift, score, reasons, overBudget: gift.price > profile.budget };
  });
  scored.sort((a, b) => b.score - a.score || a.price - b.price);
  const maxScore = Math.max(1, scored[0].score);

  // Pick top 6 with a diversity cap (max 2 per category), then guarantee
  // at least 3 in-budget gifts so the Budget Agent has something to work with.
  const picked = [];
  const perCategory = {};
  for (const g of scored) {
    if (picked.length >= 6) break;
    if ((perCategory[g.category] || 0) >= 2) continue;
    picked.push(g);
    perCategory[g.category] = (perCategory[g.category] || 0) + 1;
  }
  let inBudgetCount = picked.filter((g) => !g.overBudget).length;
  for (const g of scored) {
    if (inBudgetCount >= 3 || picked.length >= 6) break;
    if (g.overBudget || picked.some((p) => p.id === g.id)) continue;
    const worstOver = [...picked].map((p, i) => ({ p, i })).filter(({ p }) => p.overBudget).sort((a, b) => a.p.score - b.p.score)[0];
    if (worstOver) {
      picked[worstOver.i] = g;
      inBudgetCount++;
    }
  }
  picked.sort((a, b) => b.score - a.score);

  const gifts = picked.map((g) => ({
    ...g,
    match: Math.max(72, Math.min(99, 82 + Math.round((17 * g.score) / maxScore))),
    searchUrl: `https://www.google.com/search?q=${encodeURIComponent(g.name + " gift buy")}`,
  }));

  const trace = [
    `Read ${sig.interests.size} interest signal${sig.interests.size === 1 ? "" : "s"}${sig.relationship ? `, ${LABELS.rel[sig.relationship]}` : ""}${sig.age ? `, ${LABELS.age[sig.age]}` : ""}, ${LABELS.occasion[sig.occasion]}, $${sig.budget} budget.`,
    ...sig.trace,
    `Scored all ${CATALOG.length} gifts against those signals and ranked them.`,
    `Top pick scored ${scored[0].score} — "${scored[0].name}" at $${scored[0].price}.`,
    gifts.some((g) => g.overBudget)
      ? `${gifts.filter((g) => g.overBudget).length} pick${gifts.filter((g) => g.overBudget).length === 1 ? " is" : "s are"} over budget — kept as clearly-labelled stretch options, never in the recommended set.`
      : `All 6 picks fit inside the $${sig.budget} budget.`,
  ];

  return { gifts, trace };
}

// ---------------------------------------------------------------------------
// Budget Agent — build the recommended set
// ---------------------------------------------------------------------------
export function planBudget(profile, gifts) {
  const trace = [];
  const inBudget = gifts.filter((g) => !g.overBudget);
  const recommended = [];
  let plannedSpend = 0;
  const cap = Math.round(profile.budget * 0.9);

  for (const g of inBudget) {
    if (recommended.length >= 3) break;
    if (recommended.length > 0 && plannedSpend + g.price > cap) continue;
    recommended.push(g.id);
    plannedSpend += g.price;
  }
  const hero = inBudget[0];
  trace.push(
    hero
      ? `Hero gift: "${hero.name}" at $${hero.price} — the best match inside the budget.`
      : `No gift fits the $${profile.budget} budget — the plan shows the closest stretch picks instead.`
  );
  if (recommended.length > 1) trace.push(`Added ${recommended.length - 1} supporting gift${recommended.length - 1 === 1 ? "" : "s"} to round out the plan.`);
  const remaining = profile.budget - plannedSpend;
  trace.push(
    remaining > 0
      ? `Planned spend $${plannedSpend} of $${profile.budget} — $${remaining} left over. Keep it, or add a small extra.`
      : `Planned spend $${plannedSpend} of $${profile.budget} — right on the money.`
  );

  return {
    recommended,
    plannedSpend,
    remaining,
    pctUsed: profile.budget ? Math.round((100 * plannedSpend) / profile.budget) : 0,
    splurgeShare: plannedSpend && hero ? Math.round((100 * hero.price) / plannedSpend) : 0,
    trace,
  };
}

// ---------------------------------------------------------------------------
// Wishlist Agent — assemble the shareable wishlist
// ---------------------------------------------------------------------------
export function buildWishlist(profile, gifts, budget) {
  const items = gifts.filter((g) => budget.recommended.includes(g.id));
  const alternates = gifts.filter((g) => !budget.recommended.includes(g.id));
  const payload = { n: profile.name || "Someone special", o: profile.occasion, b: profile.budget, items: items.map((g) => g.id) };
  const shareCode = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return {
    recipient: profile.name || "Someone special",
    occasion: profile.occasion,
    items,
    alternates,
    total: items.reduce((s, g) => s + g.price, 0),
    shareCode,
    trace: [
      `Assembled a ${items.length}-gift plan with ${alternates.length} alternates.`,
      "Share link ready — the wishlist travels in the link itself, no account needed.",
    ],
  };
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------
export function runPlan(input) {
  const { profile, errors } = normaliseProfile(input.profile || {});
  if (errors.length) return { errors };
  const answers = Array.isArray(input.answers) ? input.answers : [];

  const profilerTrace = [
    `Brief received: ${profile.relationship ? LABELS.rel[profile.relationship] : "a recipient"}${profile.age ? `, ${LABELS.age[profile.age]}` : ""}, ${LABELS.occasion[profile.occasion]}, $${profile.budget} budget, ${LABELS.vibe[profile.vibe]} vibe.`,
    profile.interests.length
      ? `Interests on file: ${profile.interests.map((i) => LABELS.interests[i]).join(", ")}.`
      : `No interests listed — asked about free time to fill the gap.`,
    profile.hardToBuyFor ? `Flagged as hard to buy for — the Curator will favour unusual picks.` : `No hard-to-buy-for flag.`,
    `${answers.length} follow-up answer${answers.length === 1 ? "" : "s"} folded into the signals.`,
  ];

  const { gifts, trace: curatorTrace } = curate(profile, answers);
  const budget = planBudget(profile, gifts);
  const wishlist = buildWishlist(profile, gifts, budget);

  return {
    profile,
    gifts,
    budget,
    wishlist,
    traces: {
      profiler: profilerTrace,
      curator: curatorTrace,
      budget: budget.trace,
      wishlist: wishlist.trace,
    },
  };
}

// ---------------------------------------------------------------------------
// Preset personas (one-click demos for the judges)
// ---------------------------------------------------------------------------
export const EXAMPLES = [
  { label: "Dad who has everything", profile: { name: "Dad", relationship: "dad", age: "50plus", occasion: "christmas", interests: ["coffee", "books", "outdoors"], budget: 75, vibe: "practical", hardToBuyFor: true, note: "" } },
  { label: "Best friend, coffee lover", profile: { name: "Maya", relationship: "friend", age: "20s", occasion: "birthday", interests: ["coffee", "music"], budget: 40, vibe: "fun", hardToBuyFor: false, note: "" } },
  { label: "Teen gamer", profile: { name: "Alex", relationship: "kid", age: "teen", occasion: "christmas", interests: ["gaming", "tech"], budget: 100, vibe: "fun", hardToBuyFor: false, note: "" } },
  { label: "New mum, needs a break", profile: { name: "Sara", relationship: "mum", age: "30s", occasion: "birthday", interests: ["selfcare", "books"], budget: 60, vibe: "sentimental", hardToBuyFor: false, note: "She loves quiet mornings" } },
];
