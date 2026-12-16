const bc = new BroadcastChannel('meetmate');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
bc.onmessage = (e) => {
  if (e.data?.type !== 'answer' || !e.data.answer) return;
  const a = e.data.answer;
  document.getElementById('q').textContent = `Q: ${a.q}`;
  const lines = a.text.split('\n').map((l) => l.trim()).filter(Boolean);
  document.getElementById('body').innerHTML = lines.every((l) => /^[-•*]\s/.test(l)) && lines.length
    ? `<ul>${lines.map((l) => `<li>${esc(l.replace(/^[-•*]\s*/, ''))}</li>`).join('')}</ul>` : esc(a.text);
  document.getElementById('src').innerHTML = (a.sources || []).map((s) => `<span class="chip ${s.type === 'email' ? 'mail' : s.type === 'doc' ? 'doc' : 'note'}">${esc(s.title)}</span>`).join('');
};
bc.postMessage({ type: 'hello' });
