// "Correct vs you said": a word-by-word comparison of what you were meant to say with what
// the mic heard, plus a list of your mistakes as corrections (❌ you said → ✅ correct).
// Also an offline check for common Indian-English grammar patterns. Works online and offline.
import { norm, wordsOf, near, STOP, sentences } from "./text.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SMALL = new Set("a an the of to and in is it for on at as by or be are was am i so that this with my me we our".split(" "));
const FILLER = /^(um+|uh+|erm|hmm+|like|basically|actually)$/;
// "like" is only a filler when it is not a verb ("I like", "would like").
const isFiller = (w, prev = "") => FILLER.test(w) && !(w === "like" && /^(i|you|we|they|would|really|dont|don't|also|to|will|do|did|didnt)$/.test(prev));
const MAXW = 1200; // longest text compared word by word
const short = (ws, n = 14) => ws.length > n ? ws.slice(0, n).join(" ") + " …" : ws.join(" ");
const hear = t => `<button type="button" class="btn ghost hear" data-say="${esc(t)}" aria-label="Hear: ${esc(t)}">🔊</button>`;

/* ---------- word-by-word alignment ---------- */
// Each step is one of: ok (same word), near (almost: probably said a little differently),
// sub (said a different word), miss (left out), extra (said, but not in the text).
export function diffWords(target, spoken) {
  const tt = String(target).split(/\s+/).filter(t => norm(t)).slice(0, MAXW), a = tt.map(norm);
  const st = String(spoken).split(/\s+/).filter(t => norm(t)).slice(0, MAXW), b = st.map(norm);
  const A = a.length, B = b.length, W = B + 1, D = new Float64Array((A + 1) * W);
  const cost = (i, j) => { const n = near(a[i], b[j]); return n === 2 ? 0 : n === 1 ? 0.4 : 1; };
  for (let i = A; i >= 0; i--) for (let j = B; j >= 0; j--) {
    if (i === A && j === B) continue;
    let v = Infinity;
    if (i < A && j < B) v = D[(i + 1) * W + j + 1] + cost(i, j);
    if (i < A) v = Math.min(v, D[(i + 1) * W + j] + 1);
    if (j < B) v = Math.min(v, D[i * W + j + 1] + 1);
    D[i * W + j] = v;
  }
  const ops = []; let i = 0, j = 0;
  const same = (x, y) => Math.abs(x - y) < 1e-6;
  while (i < A || j < B) {
    if (i < A && j < B && same(D[i * W + j], D[(i + 1) * W + j + 1] + cost(i, j))) {
      const n = near(a[i], b[j]);
      ops.push({ type: n === 2 ? "ok" : n === 1 ? "near" : "sub", t: tt[i], w: a[i], s: st[j], sw: b[j] }); i++; j++;
    } else if (i < A && same(D[i * W + j], D[(i + 1) * W + j] + 1)) { ops.push({ type: "miss", t: tt[i], w: a[i] }); i++; }
    else { ops.push({ type: "extra", s: st[j], sw: b[j] }); j++; }
  }
  return ops;
}

// Groups the differences between two correct words into corrections.
function corrections(ops) {
  const out = []; let cur = [];
  const flush = () => {
    if (!cur.length) return;
    const said = cur.filter(o => o.s).map(o => o.s), right = cur.filter(o => o.t).map(o => o.t);
    const types = new Set(cur.map(o => o.type));
    let kind;
    if (types.size === 1 && types.has("near")) kind = "near";
    else if (types.size === 1 && types.has("miss")) kind = cur.every(o => SMALL.has(o.w)) ? "small" : "miss";
    else if (types.size === 1 && types.has("extra")) kind = cur.every(o => FILLER.test(o.sw)) ? "filler" : "extra";
    else kind = "wrong";
    out.push({ kind, said, right });
    cur = [];
  };
  ops.forEach(o => { if (o.type === "ok") flush(); else if (o.type === "near") { flush(); cur.push(o); flush(); } else cur.push(o); });
  flush();
  return out;
}

const KIND = {
  wrong: ["Wrong word", "v-bad"], miss: ["Missed", "v-bad"], extra: ["Extra words", "v-warn"],
  near: ["Not clear", "v-warn"], small: ["Small word skipped", "v-warn"], filler: ["Filler", "v-warn"],
  grammar: ["Grammar", "v-bad"], point: ["Missed point", "v-bad"], repeat: ["Repeated", "v-warn"]
};
function fixRow({ kind, said, right, why }) {
  const [label, cls] = KIND[kind];
  const s = Array.isArray(said) ? short(said) : said, r = (Array.isArray(right) ? short(right) : right || "").replace(/\bi\b/g, "I");
  return `<div class="fix cfx"><span class="verdict ${cls}" style="justify-self:start">${label}</span>
    <div class="small"><span class="muted">You said:</span> ${s ? `<span class="x">${esc(s)}</span>` : `<i class="muted">(nothing)</i>`}</div>
    <div class="small row" style="gap:6px;flex-wrap:nowrap"><span><span class="muted">Correct:</span> ${r ? `<span class="y">${esc(r)}</span>` : `<i class="muted">(leave it out)</i>`}</span>${r ? hear(r) : ""}</div>
    ${why ? `<span class="small muted">${esc(why)}</span>` : ""}</div>`;
}
function mistakeList(rows, title = "Your mistakes") {
  if (!rows.length) return `<h3>${title}</h3><p class="small" style="color:var(--good);font-weight:600">No mistakes found. Well done!</p>`;
  const counts = {};
  rows.forEach(r => counts[r.kind] = (counts[r.kind] || 0) + 1);
  const order = ["wrong", "miss", "point", "grammar", "near", "extra", "repeat", "filler", "small"];
  const chips = order.filter(k => counts[k]).map(k => `<span class="verdict ${KIND[k][1]}">${counts[k]} × ${KIND[k][0].toLowerCase()}</span>`).join(" ");
  const sorted = [...rows].sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
  const top = sorted.slice(0, 10), rest = sorted.slice(10);
  return `<h3>${title} (${rows.length})</h3><div class="row" style="gap:6px">${chips}</div>
    <div class="list">${top.map(fixRow).join("")}</div>
    ${rest.length ? `<details><summary class="small" style="cursor:pointer;font-weight:600">Show ${rest.length} more</summary><div class="list" style="margin-top:8px">${rest.map(fixRow).join("")}</div></details>` : ""}`;
}

/* ---------- grammar patterns (offline) ---------- */
const ING = w => /ee$/.test(w) ? w + "ing" : /[^aeiou]e$/.test(w) ? w.slice(0, -1) + "ing" : w + "ing";
const DO = { do: "make", does: "makes", did: "made", doing: "making", done: "made" };
const STATE = { knowing: "know", understanding: "understand", liking: "like", wanting: "want", needing: "need", belonging: "belong" };
const COMPANY = "infosys|tcs|wipro|accenture|cognizant|google|amazon|microsoft|deloitte|capgemini|hcl|ibm|tech mahindra|the company|a company|an mnc|a startup";
const NUM = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty";
const RULES = [
  [/\b(i am|i'm|im|we are|they are) having (\w+)/g, m => `${/^(we|they)/.test(m[1]) ? m[1].split(" ")[0] : "I"} have ${m[2]}`, "“Have” meaning “own” is not used in the -ing form."],
  [/\b(i am|i'm|im) (knowing|understanding|liking|wanting|needing|belonging)\b/g, m => `I ${STATE[m[2]]}`, `“Know, understand, like, want, need” are not used in the -ing form.`],
  [/(^|\b(?:hi|hello|morning|afternoon|evening|sir|madam|mam)\s)myself (?:is )?([a-z]+)/g, m => `${m[1]}I'm ${m[2][0].toUpperCase()}${m[2].slice(1)}`, "“Myself” can't start a sentence. Say “I'm …” or “My name is …”."],
  [/\bpass(?:ed)? out (?:from|of|in)\b/g, () => "graduated from", "Abroad, “passed out” means fainted. Say “graduated”."],
  [/\bcompleted my graduation\b/g, () => "graduated", "Simpler and more natural: “I graduated in …”."],
  [/\b(discuss(?:ed|ing)?) about\b/g, m => m[1], "“Discuss” takes no “about”."],
  [/\brevert back\b/g, () => "get back", "“Revert” already means go back. Say “get back to you” or “reply”."],
  [/\breturn back\b/g, () => "return", "“Return” already means go back."],
  [/\brepeat again\b/g, () => "repeat", "“Repeat” already means say again."],
  [/\bcope up with\b/g, () => "cope with", "It's “cope with”, without “up”."],
  [/\binterested to (\w+)/g, m => `interested in ${ING(m[1])}`, "Use “interested in” + -ing."],
  [/\bgood name\b/g, () => "name", "“Good name” is not used outside India."],
  [/\bmy native(?: place)? is\b/g, () => "my hometown is", "“Native” needs a noun; “hometown” is clearer."],
  [new RegExp(`\\b(${NUM}) (years?|months?) experience\\b`, "g"), m => `${m[1]} ${m[2]} of experience`, "Say “years of experience”."],
  [new RegExp(`\\bsince (${NUM}) (years?|months?)\\b`, "g"), m => `for ${m[1]} ${m[2]}`, "Use “for” with a length of time, “since” with a start point (since 2022)."],
  [/\bmore (better|worse|easier|faster|bigger|smaller|stronger)\b/g, m => m[1], "“$1” already compares; drop “more”."],
  [/\bexplain me\b/g, () => "explain to me", "Say “explain to me” or “explain it to me”."],
  [/\b(do|does|did|doing|done) (a |many |some )?mistakes?\b/g, m => `${DO[m[1]]} ${m[2] || "a "}mistake${/many|some/.test(m[2] || "") ? "s" : ""}`, "In English you “make” a mistake."],
  [/\bone of (my|the|our|his|her|their) (friend|colleague|project|teacher|reason|strength|weakness|hobby|goal|skill|achievement|client|team member)\b/g, m => `one of ${m[1]} ${m[2]}s`, "“One of my …” takes a plural noun."],
  [/\baccording to me\b/g, () => "in my opinion", "“According to me” sounds odd; say “in my opinion” or “I think”."],
  [/\b(he|she|it) (?:don't|dont)\b/g, m => `${m[1]} doesn't`, "Use “doesn't” with he, she, it."],
  [/\b(he|she) have\b/g, m => `${m[1]} has`, "Use “has” with he and she."],
  [/\b(we|they|you) was\b/g, m => `${m[1]} were`, "Use “were” with we, they, you."],
  [/\bdo the needful\b/g, () => "do what is needed", "“Do the needful” is not used outside India."],
  [/\bprepone(d)?\b/g, m => m[1] ? "brought forward" : "bring forward", "“Prepone” is not used outside India."],
  [/\bi have (done|completed|finished|joined)( \w+){0,5} in (?:19|20)\d\d\b/g, m => m[0].replace(/^i have done/, "I did").replace(/^i have /, "I "), "With a past year, use the simple past."],
  [new RegExp(`\\b(work|worked|working|internship|intern|job) in (${COMPANY})\\b`, "g"), m => `${m[1]} at ${m[2]}`, "Use “at” for a company."]
];
export function grammarIssues(text) {
  const s = wordsOf(text).join(" "), out = [], seen = new Set();
  RULES.forEach(([re, fix, why]) => {
    re.lastIndex = 0; let m;
    while ((m = re.exec(s))) {
      const said = m[0].trim(), right = fix(m).trim().replace(/\bi\b/g, "I");
      const key = said + "→" + right;
      if (said !== right.toLowerCase() && !seen.has(key)) { seen.add(key); out.push({ kind: "grammar", said, right, why: why.replace("$1", m[1] || "") }); }
      if (m[0] === "") re.lastIndex++;
    }
  });
  return out;
}
function repeatRows(text) {
  const w = wordsOf(text), out = [];
  for (let i = 1; i < w.length; i++) if (w[i] === w[i - 1] && w[i].length < 8) out.push({ kind: "repeat", said: w[i] + " " + w[i], right: w[i], why: "Say it once, even if you need a short pause first." });
  return out.slice(0, 5);
}

/* ---------- read-aloud: given text vs what you said ---------- */
// opts.correctLine=false hides the coloured "Correct" line (when the text box itself is already coloured).
export function compareHTML(target, spoken, { correctLine = true } = {}) {
  const ops = diffWords(target, spoken);
  const tLine = ops.filter(o => o.t).map(o => o.type === "ok" ? `<span class="w ok">${esc(o.t)}</span>`
    : o.type === "near" ? `<span class="w near">${esc(o.t)}</span>`
    : SMALL.has(o.w) ? `<span class="w skip">${esc(o.t)}</span>`
    : `<button type="button" class="w miss" data-w="${esc(o.w)}">${esc(o.t)}</button>`).join(" ");
  const sLine = ops.filter(o => o.s).map(o => o.type === "ok" ? `<span class="w ok">${esc(o.s)}</span>`
    : o.type === "near" ? `<span class="w near">${esc(o.s)}</span>`
    : o.type === "sub" ? `<span class="w bad">${esc(o.s)}</span>`
    : FILLER.test(o.sw) ? `<mark class="fl">${esc(o.s)}</mark>` : `<span class="w extra">${esc(o.s)}</span>`).join(" ");
  const rows = corrections(ops).concat(grammarIssues(spoken));
  return `<div class="cmp stack" style="gap:10px">
    <h3>Correct vs you said</h3>
    ${correctLine ? `<div class="cmp-row"><span class="lbl">Correct</span><div class="words">${tLine}</div></div>` : ""}
    <div class="cmp-row"><span class="lbl">You said</span><div class="words">${sLine || `<i class="muted">(nothing)</i>`}</div></div>
    <p class="small muted">Green = right, amber = almost, red = wrong or missed (tap a red word to hear it), crossed out = extra word, grey = small word skipped.</p>
    ${mistakeList(rows)}</div>`;
}

/* ---------- own words: model answer vs your answer ---------- */
const stem = w => w.length > 4 ? w.replace(/(ingly|edly|ations?|ing|ness|ment|ly|ed|es|s)$/, "") : w;
const isKey = w => w.length >= 3 && !STOP.has(w);
// c is PDF.checkAnswer(model, spoken). opts.points=false leaves out "missed point" rows (when shown elsewhere).
export function answerCompareHTML(model, spoken, c, { points = true, label = "Model answer" } = {}) {
  const missed = new Set(c ? c.missedWords : []), close = new Set(c ? c.closeWords : []);
  const modelStems = new Set(wordsOf(model).filter(isKey).map(stem));
  const mLine = String(model).split(/\s+/).filter(Boolean).map(t => {
    const w = norm(t);
    if (!w || !isKey(w)) return esc(t);
    return missed.has(w) ? `<button type="button" class="w miss" data-w="${esc(w)}">${esc(t)}</button>` : close.has(w) ? `<span class="w near">${esc(t)}</span>` : `<span class="w ok">${esc(t)}</span>`;
  }).join(" ");
  const st = String(spoken).split(/\s+/).filter(t => norm(t));
  const gram = grammarIssues(spoken), gramWords = new Set(gram.flatMap(g => g.said.split(" ")));
  const sLine = st.map((t, i) => {
    const w = norm(t), prev = i ? norm(st[i - 1]) : "";
    if (isFiller(w, prev) || (/^(that|this)$/.test(prev) && w === "one")) return `<mark class="fl">${esc(t)}</mark>`;
    if (w === prev && w.length < 8) return `<span class="w extra">${esc(t)}</span>`;
    if (gramWords.has(w) && !isKey(w)) return `<span class="w bad">${esc(t)}</span>`;
    return isKey(w) && modelStems.has(stem(w)) ? `<span class="w ok">${esc(t)}</span>` : esc(t);
  }).join(" ");
  const rows = [
    ...(points && c ? c.points.filter(p => p.pct < 0.5).map(p => ({ kind: "point", said: "", right: p.text, why: p.missed.length ? "Key words missing: " + p.missed.slice(0, 6).join(", ") : "" })) : []),
    ...gram, ...repeatRows(spoken)
  ];
  const fillers = st.map(norm).filter((w, i, a) => isFiller(w, a[i - 1]));
  if (fillers.length) rows.push({ kind: "filler", said: [...new Set(fillers)].join(", ") + ` (${fillers.length}×)`, right: "", why: "Pause silently for a second instead." });
  return `<div class="cmp stack" style="gap:10px">
    <h3>${model ? esc(label) + " vs your answer" : "What you said"}</h3>
    ${model ? `<div class="cmp-row"><span class="lbl">${esc(label)}</span><div class="words">${mLine}</div></div>` : ""}
    <div class="cmp-row"><span class="lbl">You said</span><div class="words">${sLine || `<i class="muted">(nothing)</i>`}</div></div>
    <p class="small muted">${model ? "In the model answer: green = key word you used, amber = almost, red = key word you missed (tap to hear). " : ""}In your answer: ${model ? "green = matches the model answer, " : ""}red = grammar mistake, amber = filler, crossed out = repeated word.</p>
    ${mistakeList(rows)}</div>`;
}

// For answers with no given text (free talk, interview answers): grammar, fillers, repeats.
export function mistakesHTML(spoken) { return answerCompareHTML("", spoken, null, { label: "Your answer" }); }

// Short list for chat bubbles: only grammar corrections.
export function grammarMini(spoken) {
  const g = grammarIssues(spoken);
  return g.length ? `<div class="list" style="margin-top:6px">${g.slice(0, 3).map(fixRow).join("")}</div>` : "";
}

// Tap 🔊 on a correction to hear it.
export function wireCompare(root, say) { root.querySelectorAll("[data-say]").forEach(b => b.onclick = () => say(b.dataset.say, 0.8)); }
