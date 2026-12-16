// Cheap, instant question detection on final transcript lines.
const STARTERS = /^(what|what's|how|why|when|where|which|who|whom|whose|can|could|would|will|do|does|did|is|are|was|were|should|shall|may|have|has|any|tell me|explain|walk me through|share|give me|help me understand|kya|kaise|kitna|kitne|kitni|kab|kyun|kaun|kahan)\b/i;
const HINDI_Q = /\b(kya|kaise|kitna|kitne|kitni|kab|kyun|kaun|kahan)\b/i;

export function isQuestion(text) {
  const t = (text || '').trim();
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length < 3) return false;
  if (t.endsWith('?')) return true;
  if (STARTERS.test(t)) return true;
  return HINDI_Q.test(t);
}

// Turn "[1][2]" markers into a de-duplicated list of sources.
export function extractCitations(text, snippets) {
  const order = [];
  for (const m of text.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]) - 1;
    if (snippets[n] && !order.includes(n)) order.push(n);
  }
  const clean = text.replace(/\s*\[\d+\]/g, '').replace(/[ \t]+([.,;:])/g, '$1');
  return { text: clean, sources: order.map((n) => snippets[n].source) };
}
