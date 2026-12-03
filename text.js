// Shared text helpers: word normalising and forgiving word matching.

export const norm = w => w.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9']/g, "").replace(/^'+|'+$/g, "");
export const wordsOf = s => String(s || "").split(/\s+/).map(norm).filter(Boolean);
export const sentences = t => (String(t).match(/[^.!?]+[.!?]*/g) || [t]).map(s => s.trim()).filter(Boolean);

const NUMW = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");

export function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// 2 = same word, 1 = close (probably said slightly differently), 0 = different
export function near(a, b) {
  if (a === b) return 2;
  if (NUMW[+a] === b || NUMW[+b] === a) return 2;
  if (a.length >= 4 && b.length >= 3 && lev(a, b) <= (a.length >= 7 ? 2 : 1)) return 1;
  return 0;
}

// Joins two pieces of speech, dropping words that b repeats from the end of a.
// Android's online mic restarts at every pause and sometimes sends the earlier words again,
// which turned "hello hi" into "hello hi hello hi hello hi".
export function mergeOverlap(a, b) {
  a = String(a || "").trim(); b = String(b || "").trim();
  if (!a) return b; if (!b) return a;
  const aw = a.split(/\s+/), bw = b.split(/\s+/), an = aw.map(norm), bn = bw.map(norm);
  const tail = an.slice(-bn.length).join(" ");
  if (tail === bn.join(" ")) return a;                // b is only a replay of what we already have
  for (let k = Math.min(an.length, bn.length); k >= 2; k--) {
    if (an.slice(-k).join(" ") === bn.slice(0, k).join(" ")) return [...aw, ...bw.slice(k)].join(" ");
  }
  return a + " " + b;
}

// Collapses a phrase (1–6 words) said 3 or more times in a row into one, e.g. the offline
// model getting stuck: "thank you thank you thank you" -> "thank you".
export function collapseRepeats(text) {
  let w = String(text || "").trim().split(/\s+/).filter(Boolean);
  for (let n = 6; n >= 1; n--) {
    const out = [];
    for (let i = 0; i < w.length;) {
      const ph = w.slice(i, i + n).map(norm).join(" ");
      let r = 1;
      while (i + (r + 1) * n <= w.length && w.slice(i + r * n, i + (r + 1) * n).map(norm).join(" ") === ph) r++;
      if (r >= 3 && ph) { out.push(...w.slice(i, i + n)); i += r * n; } else { out.push(w[i]); i++; }
    }
    w = out;
  }
  return w.join(" ");
}

export const STOP =new Set(("a an the and or but if of to in on at for with by from as is are was were be been being am i im me my we our you your he she they them their it its this that these those there here have has had do does did will would can could should may might must not no so than then too very just also about into over under again more most some such only own same other both each few all any what which who whom whose when where why how because while during before after up down out off once etc " +
  "ive id ill youre dont doesnt didnt cant wont isnt arent wasnt").split(" "));
