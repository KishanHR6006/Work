// Knowledge pack: validation + a small BM25 keyword index (no dependencies).

export function validatePack(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.facts)) {
    throw new Error('Not a MeetMate pack: missing "facts" list.');
  }
  p.facts.forEach((f, i) => {
    if (!f || typeof f.text !== 'string' || !f.text.trim()) {
      throw new Error(`Fact #${i + 1} has no "text".`);
    }
    f.id = f.id || `f${i + 1}`;
    f.topic = f.topic || '';
    f.source = f.source || { type: 'note', title: 'Unknown' };
  });
  p.meetings = Array.isArray(p.meetings) ? p.meetings : [];
  p.version = p.version || 1;
  return p;
}

const STOP = new Set(('a an the and or but if of to in on at for with by from as is are was were be been ' +
  'do does did can could would will should shall may might have has had it its this that these those ' +
  'you your we our they their i me my he she him her them what how why when where which who whom ' +
  'there here so than then also just not no yes please tell about any some all more most very ' +
  'ka ki ke kya hai ho hain se ko me mein aap hum').split(' '));

export function tokenize(s) {
  return (s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function buildIndex(facts) {
  const docs = facts.map((f) => {
    const toks = tokenize(`${f.topic} ${f.text} ${f.source?.title || ''}`);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    return { fact: f, tf, len: toks.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avg = docs.reduce((a, d) => a + d.len, 0) / (docs.length || 1);
  return { docs, df, avg, n: docs.length };
}

export function search(idx, query, k = 6) {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !idx.n) return [];
  const K1 = 1.4, B = 0.75;
  const scored = [];
  for (const d of idx.docs) {
    let s = 0;
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = idx.df.get(t);
      const idf = Math.log(1 + (idx.n - n + 0.5) / (n + 0.5));
      s += idf * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / idx.avg));
    }
    if (s > 0) scored.push({ s, f: d.fact });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.f);
}
