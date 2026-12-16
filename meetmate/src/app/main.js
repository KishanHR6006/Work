import { validatePack, buildIndex, search } from '../lib/kb.js';
import { isQuestion, extractCitations } from '../lib/questions.js';
import { MODELS, buildPrompt, makeClient, streamAnswer, friendlyError } from '../lib/claude.js';
import { Transcriber } from '../lib/transcribe.js';
import { getSettings, saveSettings, kvGet, kvSet, saveSession, listSessions, deleteSession } from '../lib/store.js';
import { isExtension, getMicStream, getMeetingTabStream, keepAwake } from '../lib/platform.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bc = new BroadcastChannel('meetmate');

const canCaptureTab = isExtension || !!navigator.mediaDevices?.getDisplayMedia;
const S = {
  settings: getSettings(),
  pack: null, notes: [], idx: buildIndex([]),
  mode: canCaptureTab ? 'tab' : 'mic',
  live: false, transcribers: [], session: null, meeting: null,
  current: null, // {q, text, sources, pinned}
  abort: null, lastAsked: '', timer: null,
};

/* ---------------- knowledge ---------------- */
function allFacts() { return [...(S.pack?.facts || []), ...S.notes]; }
function reindex() { S.idx = buildIndex(allFacts()); }

async function loadKnowledge() {
  S.pack = (await kvGet('pack')) || null;
  S.notes = (await kvGet('notes')) || [];
  reindex();
  renderKnowledge();
  renderPrep();
}

async function importPack(file) {
  try {
    const p = validatePack(JSON.parse(await file.text()));
    await kvSet('pack', p);
    S.pack = p; reindex(); renderKnowledge(); renderPrep();
    toast(`Imported ${p.facts.length} facts.`);
  } catch (e) { alert(`Could not import: ${e.message}`); }
}

function chip(src) {
  const cls = src?.type === 'email' ? 'mail' : src?.type === 'doc' ? 'doc' : 'note';
  const label = esc(src?.title || 'Source');
  return src?.url ? `<a class="chip ${cls}" href="${esc(src.url)}" target="_blank" rel="noopener">${label}</a>` : `<span class="chip ${cls}">${label}</span>`;
}

function renderKnowledge() {
  const p = S.pack;
  $('#stFacts').textContent = allFacts().length;
  $('#stEmails').textContent = p?.stats?.emails ?? 0;
  $('#stDocs').textContent = p?.stats?.docs ?? 0;
  if (p) {
    const d = p.generated ? new Date(p.generated) : null;
    const days = d ? Math.floor((Date.now() - d) / 864e5) : null;
    $('#packPill').className = `pill ${days != null && days > 14 ? 'grey' : 'ok'}`;
    $('#packPill').textContent = days == null ? 'Loaded' : days > 14 ? `${days} days old` : 'Up to date';
    $('#packInfo').textContent = `Built by Claude${p.account ? ` from ${p.account}` : ''}${d ? ` · ${d.toLocaleDateString()}` : ''}. Ask Claude to "refresh my MeetMate pack" for new material.`;
  }
  renderFacts();
}

function renderFacts() {
  const q = $('#factSearch').value.trim();
  const list = q ? search(S.idx, q, 40) : allFacts().slice(0, 60);
  $('#factCount').textContent = q ? `${list.length} matches` : `${allFacts().length} total`;
  $('#facts').innerHTML = list.length ? list.map((f) => `
    <div class="fact">${f.source?.type === 'note' ? `<span class="x" data-del="${esc(f.id)}">✕</span>` : ''}
      ${f.topic ? `<span class="tag">${esc(f.topic)}</span>` : ''}${esc(f.text)}
      <div class="s">${chip(f.source)}</div></div>`).join('')
    : `<div class="empty">${q ? 'No matching facts.' : 'No facts yet.'}</div>`;
}

async function saveNote() {
  const topic = $('#noteTopic').value.trim() || 'My notes';
  const lines = $('#noteText').value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return;
  const now = Date.now();
  lines.forEach((text, i) => S.notes.push({ id: `n${now}-${i}`, topic, text, source: { type: 'note', title: `My note: ${topic}` } }));
  await kvSet('notes', S.notes);
  $('#noteText').value = ''; $('#noteForm').classList.add('hidden');
  reindex(); renderKnowledge();
}

/* ---------------- prep ---------------- */
function upcomingMeetings() {
  const ms = (S.pack?.meetings || []).map((m) => ({ ...m, _t: m.start ? new Date(m.start).getTime() : 0 }));
  const from = new Date(); from.setHours(0, 0, 0, 0);
  const soon = ms.filter((m) => m._t >= from.getTime()).sort((a, b) => a._t - b._t);
  return soon.length ? soon : ms.sort((a, b) => b._t - a._t).slice(0, 10);
}

function renderPrep() {
  const ms = upcomingMeetings();
  $('#meetings').innerHTML = ms.length ? ms.map((m, i) => {
    const d = m._t ? new Date(m._t) : null;
    const when = d ? `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}<br>${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
    return `<div class="meet ${S.meeting?.title === m.title ? 'on' : ''}" data-i="${i}"><div class="time">${when}</div><div><div class="t">${esc(m.title)}</div><div class="m">${esc([m.mode, (m.attendees || []).join(', ')].filter(Boolean).join(' · '))}</div></div></div>`;
  }).join('') : '<div class="empty">No meetings in your pack. Claude adds briefs for upcoming meetings when it builds the pack.</div>';
  $$('#meetings .meet').forEach((el) => el.onclick = () => showBrief(ms[+el.dataset.i]));
}

function showBrief(m) {
  const b = $('#brief');
  b.classList.remove('hidden');
  b.innerHTML = `<div class="h">Brief · ${esc(m.title)}</div>
    <div style="font-size:12.8px;margin-bottom:8px;white-space:pre-wrap">${esc(m.brief || '')}</div>
    ${m.likely_questions?.length ? `<div class="h" style="margin-top:6px">Likely questions</div><ul class="lq" style="padding-left:18px;margin:0 0 8px">${m.likely_questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
    <div class="src">${(m.sources || []).map(chip).join('')}</div>
    <div class="btn pri" id="startMeeting" style="margin-top:4px">▶ Start this meeting</div>`;
  $('#startMeeting').onclick = () => {
    S.meeting = m;
    setMode(/onsite/i.test(m.mode || '') ? 'mic' : S.mode);
    showView('live'); renderMeetingBanner(); renderPrep();
    if (!S.live) start();
  };
}

function renderMeetingBanner() {
  const el = $('#meetingBanner');
  el.classList.toggle('hidden', !S.meeting);
  if (S.meeting) el.innerHTML = `📅 <b>${esc(S.meeting.title)}</b> <span style="color:var(--muted)">(brief is used for answers)</span> <a href="#" id="clearMeeting" style="float:right">clear</a>`;
  $('#clearMeeting')?.addEventListener('click', (e) => { e.preventDefault(); S.meeting = null; renderMeetingBanner(); renderPrep(); });
}

/* ---------------- live ---------------- */
function setMode(m) {
  if (S.live) return;
  if (m === 'tab' && !canCaptureTab) m = 'mic';
  S.mode = m;
  $$('#mode div').forEach((d) => d.classList.toggle('on', d.dataset.m === m));
}

function setupHint() {
  const s = S.settings, miss = [];
  if (!s.deepgramKey) miss.push('Deepgram key');
  if (!s.claudeKey) miss.push('Claude key');
  const el = $('#setupHint');
  const noPack = !allFacts().length;
  el.classList.toggle('hidden', !miss.length && !noPack);
  el.innerHTML = [miss.length ? `Add your ${miss.join(' and ')} in ⚙ Settings.` : '', noPack ? 'Import your MoveInSync pack in Knowledge so answers use your material.' : ''].filter(Boolean).join('<br>');
}

function renderTranscript(interim) {
  const lines = S.session?.lines.slice(-30) || [];
  const html = lines.map((l, i) => {
    const me = l.speaker === 'You';
    const faint = i < lines.length - 3 ? ' class="faint"' : '';
    const q = l.isQ ? `<span class="q">${esc(l.text)}</span>` : esc(l.text);
    return `<p${faint}><b class="${me ? 'me' : 'them'}">${esc(l.speaker)}:</b> ${q}</p>`;
  }).join('') + (interim ? `<p class="interim">${esc(interim)}</p>` : '');
  $('#tr').innerHTML = html || '<div class="empty">Listening…</div>';
  const card = $('#trCard'); card.scrollTop = card.scrollHeight;
}

function onLine(line) {
  if (!S.session) return;
  const prev = S.session.lines.at(-1);
  line.isQ = isQuestion(line.text);
  S.session.lines.push(line);
  renderTranscript();
  const mine = line.speaker === 'You';
  if (S.settings.autoSuggest && line.isQ && !(mine && S.settings.onlyOthers)) {
    answer(line.text, { context: prev?.text });
  }
}

function renderAnswer(streaming) {
  const a = S.current; const card = $('#ans');
  if (!a) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  card.classList.toggle('thinking', !!streaming);
  $('#ansQ').textContent = `Q: ${a.q}`;
  const lines = a.text.split('\n').map((l) => l.trim()).filter(Boolean);
  const bullets = lines.filter((l) => /^[-•*]\s/.test(l));
  $('#ansBody').innerHTML = bullets.length >= lines.length - 1 && bullets.length
    ? `<ul>${lines.map((l) => `<li>${esc(l.replace(/^[-•*]\s*/, ''))}</li>`).join('')}</ul>`
    : esc(a.text);
  $('#ansSrc').innerHTML = (a.sources || []).map(chip).join('');
  $('[data-a="pin"]').style.background = a.pinned ? 'var(--brand-soft)' : '';
  bc.postMessage({ type: 'answer', answer: a, streaming: !!streaming });
}

function renderEarlier() {
  const qa = S.session?.qa || [];
  const prev = qa.filter((x) => x !== S.current).slice().reverse();
  $('#earlierCard').classList.toggle('hidden', !prev.length);
  $('#earlier').innerHTML = prev.map((x, i) => `<div class="prev" data-i="${i}"><div class="qq">${x.pinned ? '📌 ' : ''}${esc(x.q)}</div>${esc(x.text.replace(/^[-•*]\s*/gm, '').split('\n')[0])}</div>`).join('');
  $$('#earlier .prev').forEach((el) => el.onclick = () => { S.current = prev[+el.dataset.i]; renderAnswer(); renderEarlier(); });
}

function showErr(msg) {
  const el = $('#liveErr');
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

async function answer(q, { context, style } = {}) {
  const s = S.settings;
  if (!s.claudeKey) { showErr('Add your Claude key in ⚙ Settings to get answers.'); return; }
  if (!style && q === S.lastAsked) return; // same line repeated
  S.lastAsked = q;
  S.abort?.abort();
  const ctrl = new AbortController(); S.abort = ctrl;

  const query = `${q} ${context || ''} ${S.meeting?.title || ''}`;
  const snippets = search(S.idx, query, 6);
  const recent = (S.session?.lines || []).slice(-10).map((l) => `${l.speaker}: ${l.text}`).join('\n') || `Them: ${q}`;
  const prompt = buildPrompt({ question: q, recent, snippets, meeting: S.meeting, style: style || s.style });
  const prevCurrent = S.current;
  const item = { q, text: '', sources: [], t: Date.now() };
  S.current = item; showErr('');
  renderAnswer(true);
  try {
    const raw = await streamAnswer(makeClient(s.claudeKey), {
      model: s.model, prompt, signal: ctrl.signal,
      onText: (t) => {
        if ('NO_ANSWER'.startsWith(t.trim())) return;
        const c = extractCitations(t, snippets);
        item.text = c.text; item.sources = c.sources; renderAnswer(true);
      },
    });
    if (ctrl.signal.aborted) return;
    if (raw === 'NO_ANSWER') { S.current = prevCurrent; renderAnswer(); return; }
    const c = extractCitations(raw, snippets);
    item.text = c.text; item.sources = c.sources;
    if (S.session) { S.session.qa.push(item); persistSession(); }
    renderAnswer(); renderEarlier();
  } catch (e) {
    if (ctrl.signal.aborted || e.name === 'AbortError') return;
    S.current = prevCurrent; renderAnswer();
    showErr(friendlyError(e));
  }
}

function tick() {
  const sec = Math.floor((Date.now() - S.session.start) / 1000);
  $('#status').textContent = `LIVE ${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

async function start() {
  const s = S.settings;
  setupHint();
  if (!s.deepgramKey) { showView('settings'); $('#s-deepgramKey').focus(); return; }
  if (!localStorage.getItem('mm.ackPrivacy')) {
    if (!confirm('MeetMate sends call audio to Deepgram and the text to Claude.\nOnly continue if your company and client rules allow it.')) return;
    localStorage.setItem('mm.ackPrivacy', '1');
  }
  showErr('');
  const btn = $('#startBtn'); btn.classList.add('dis'); btn.textContent = 'Starting…';
  const workletUrl = new URL('pcm-worklet.js', location.href).href;
  const common = { key: s.deepgramKey, language: s.language, workletUrl, onLine, onInterim: (_, t) => renderTranscript(t), onStatus: showErr };
  try {
    S.session = { id: `s${Date.now()}`, start: Date.now(), mode: S.mode, title: S.meeting?.title || '', lines: [], qa: [] };
    S.current = null; S.lastAsked = ''; renderAnswer(); renderEarlier();
    if (S.mode === 'tab') {
      const { stream, label, needsPlayback } = await getMeetingTabStream();
      if (!S.session.title) S.session.title = label;
      $('#srcLabel').textContent = label;
      const t = new Transcriber({ ...common, label: 'Them', diarize: false, playback: needsPlayback });
      await t.start(stream); S.transcribers.push(t);
      if (s.includeMyMic) {
        try {
          const me = new Transcriber({ ...common, label: 'You', diarize: false });
          await me.start(await getMicStream()); S.transcribers.push(me);
        } catch (e) { showErr(`Your mic is off: ${e.message}`); }
      }
    } else {
      const stream = await getMicStream();
      if (!S.session.title) S.session.title = `Onsite meeting ${new Date().toLocaleDateString()}`;
      $('#srcLabel').textContent = 'Mic';
      const t = new Transcriber({ ...common, label: null, diarize: true });
      await t.start(stream); S.transcribers.push(t);
    }
    S.live = true;
    if (s.keepAwake) keepAwake(true);
    $('#status').className = 'pill live';
    S.timer = setInterval(tick, 1000); tick();
    renderTranscript();
  } catch (e) {
    stopTranscribers(); S.session = null;
    showErr(e.message || String(e));
  } finally {
    btn.classList.remove('dis'); renderFoot();
  }
}

function stopTranscribers() { S.transcribers.forEach((t) => t.stop()); S.transcribers = []; }

let saveT;
function persistSession() { clearTimeout(saveT); saveT = setTimeout(() => S.session && saveSession({ ...S.session }), 800); }

async function stop() {
  stopTranscribers(); S.abort?.abort();
  clearInterval(S.timer); keepAwake(false);
  if (S.session) { S.session.end = Date.now(); if (S.session.lines.length) await saveSession({ ...S.session }); }
  S.live = false;
  $('#status').className = 'pill grey'; $('#status').textContent = 'Idle';
  renderFoot(); renderHistory();
}

function renderFoot() {
  const b = $('#startBtn');
  b.className = `btn big ${S.live ? 'stop' : 'pri'}`;
  b.textContent = S.live ? '■ Stop' : '▶ Start';
}

/* ---------------- pop-out ---------------- */
async function popOut() {
  const url = 'popout.html';
  if ('documentPictureInPicture' in window) {
    try {
      const w = await documentPictureInPicture.requestWindow({ width: 340, height: 300 });
      const f = w.document.createElement('iframe');
      f.src = new URL(url, location.href).href;
      f.style.cssText = 'border:0;width:100%;height:100%;position:fixed;inset:0';
      w.document.body.style.margin = '0';
      w.document.body.append(f);
      return;
    } catch (e) { console.warn('PiP failed', e); }
  }
  if (isExtension) chrome.windows.create({ url: chrome.runtime.getURL(`app/${url}`), type: 'popup', width: 360, height: 340 });
  else window.open(url, 'meetmate-pop', 'width=360,height=340');
}
bc.onmessage = (e) => { if (e.data?.type === 'hello' && S.current) bc.postMessage({ type: 'answer', answer: S.current }); };

/* ---------------- history ---------------- */
async function renderHistory() {
  const ss = await listSessions();
  $('#sessions').innerHTML = ss.length ? ss.map((s, i) => {
    const d = new Date(s.start), mins = Math.max(1, Math.round(((s.end || s.start) - s.start) / 60000));
    return `<div class="sess" data-i="${i}"><div class="t">${esc(s.title || 'Meeting')}</div><div class="m">${d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${mins} min · ${s.qa.length} answers · ${s.mode === 'mic' ? 'Onsite' : 'Online'}</div></div>`;
  }).join('') : '<div class="empty">No past calls yet.</div>';
  $$('#sessions .sess').forEach((el) => el.onclick = () => showSession(ss[+el.dataset.i]));
}

function sessionText(s) {
  return `${s.title}\n${new Date(s.start).toLocaleString()}\n\nTRANSCRIPT\n${s.lines.map((l) => `${l.speaker}: ${l.text}`).join('\n')}\n\nSUGGESTED ANSWERS\n${s.qa.map((x) => `Q: ${x.q}\n${x.text}\n`).join('\n')}`;
}

function showSession(s) {
  const el = $('#sessDetail'); el.classList.remove('hidden');
  el.innerHTML = `<div class="h">${esc(s.title)} · Q&amp;A</div>
    ${s.qa.map((x) => `<div class="prev"><div class="qq">${esc(x.q)}</div><div style="white-space:pre-wrap">${esc(x.text)}</div></div>`).join('') || '<div class="empty">No answers in this call.</div>'}
    <div class="acts" style="margin-top:8px"><div class="btn" style="flex:1" id="hCopy">Copy transcript</div><div class="btn" style="flex:1" id="hExport">Export .txt</div><div class="btn" id="hDel">🗑</div></div>`;
  $('#hCopy').onclick = () => { navigator.clipboard.writeText(sessionText(s)); toast('Copied'); };
  $('#hExport').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([sessionText(s)], { type: 'text/plain' }));
    a.download = `${(s.title || 'meeting').replace(/[^\w-]+/g, '_')}.txt`; a.click();
  };
  $('#hDel').onclick = async () => { if (confirm('Delete this call?')) { await deleteSession(s.id); el.classList.add('hidden'); renderHistory(); } };
}

/* ---------------- settings ---------------- */
function renderSettings() {
  const s = S.settings;
  $('#s-claudeKey').value = s.claudeKey; $('#s-deepgramKey').value = s.deepgramKey;
  $('#s-model').innerHTML = Object.entries(MODELS).map(([id, n]) => `<option value="${id}">${n}</option>`).join('');
  $('#s-model').value = s.model; $('#s-language').value = s.language;
  $$('#s-style div').forEach((d) => d.classList.toggle('on', d.dataset.v === s.style));
  $$('.toggle[data-k]').forEach((t) => t.classList.toggle('off', !s[t.dataset.k]));
}
function updateSetting(k, v) { S.settings[k] = v; saveSettings(S.settings); renderSettings(); setupHint(); }

/* ---------------- shell ---------------- */
function showView(v) {
  $$('#tabs div').forEach((d) => d.classList.toggle('on', d.dataset.v === v));
  $$('.view').forEach((el) => el.classList.toggle('on', el.id === `v-${v}`));
  $('#foot').classList.toggle('hidden', v !== 'live');
  if (v === 'history') renderHistory();
}

function toast(msg) {
  const t = document.createElement('div');
  t.textContent = msg;
  t.style.cssText = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);background:#111827;color:#fff;padding:7px 12px;border-radius:8px;font-size:13px;z-index:9';
  document.body.append(t); setTimeout(() => t.remove(), 1600);
}

function wire() {
  $$('#tabs div').forEach((d) => d.onclick = () => showView(d.dataset.v));
  $$('#mode div').forEach((d) => d.onclick = () => setMode(d.dataset.m));
  if (!canCaptureTab) $('#mode [data-m="tab"]').classList.add('dis');
  $('#startBtn').onclick = () => (S.live ? stop() : start());
  $('#popBtn').onclick = popOut;
  $('#askBtn').onclick = () => { const q = prompt('Type a question to answer:'); if (q?.trim()) answer(q.trim(), { style: S.settings.style }); };
  $('#ansActs').onclick = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; const cur = S.current;
    if (!a || !cur) return;
    if (a === 'copy') { navigator.clipboard.writeText(cur.text); toast('Copied'); }
    if (a === 'shorter') answer(cur.q, { style: 'line' });
    if (a === 'detail') answer(cur.q, { style: 'detailed' });
    if (a === 'pin') { cur.pinned = !cur.pinned; renderAnswer(); persistSession(); }
  };
  $('#packFile').onchange = (e) => e.target.files[0] && importPack(e.target.files[0]);
  $('#addNoteBtn').onclick = () => $('#noteForm').classList.toggle('hidden');
  $('#noteCancel').onclick = () => $('#noteForm').classList.add('hidden');
  $('#noteSave').onclick = saveNote;
  $('#factSearch').oninput = renderFacts;
  $('#facts').onclick = async (e) => {
    const id = e.target.dataset.del; if (!id) return;
    S.notes = S.notes.filter((n) => n.id !== id); await kvSet('notes', S.notes); reindex(); renderKnowledge();
  };
  for (const k of ['claudeKey', 'deepgramKey']) $(`#s-${k}`).onchange = (e) => updateSetting(k, e.target.value.trim());
  $('#s-model').onchange = (e) => updateSetting('model', e.target.value);
  $('#s-language').onchange = (e) => updateSetting('language', e.target.value);
  $$('#s-style div').forEach((d) => d.onclick = () => updateSetting('style', d.dataset.v));
  $$('.toggle[data-k]').forEach((t) => t.onclick = () => updateSetting(t.dataset.k, !S.settings[t.dataset.k]));
  $('#testKeys').onclick = async () => {
    const out = $('#testOut'); out.textContent = 'Testing…';
    try {
      await makeClient(S.settings.claudeKey).messages.create({ model: S.settings.model, max_tokens: 16, messages: [{ role: 'user', content: 'Say OK' }] });
      out.textContent = '✓ Works'; out.style.color = 'var(--ok)';
    } catch (e) { out.textContent = friendlyError(e); out.style.color = '#b91c1c'; }
  };
}

wire(); renderSettings(); setMode(S.mode); renderFoot(); showView('live');
loadKnowledge().then(setupHint);

if (!isExtension && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

// Test hook (used by automated checks only).
window.__mm = { S, onLine, answer, start, stop, importPackText: async (t) => importPack({ text: async () => t }) };
