// End-to-end check with a fake microphone, mocked Deepgram and mocked Claude.
// 1) Web app: import pack → Start (mic) → transcript → question → streamed answer with source → History.
// 2) Extension: loads in Chrome and its side panel page renders.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url).pathname;
const web = join(root, 'dist/web');
const shots = join(root, 'dist/e2e');
mkdirSync(shots, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = join(web, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/')) p += 'index.html';
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

function sse(text) {
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  return ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) +
    text.match(/.{1,12}/gs).map((t) => ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: t } })).join('') +
    ev('content_block_stop', { index: 0 }) +
    ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 20 } }) +
    ev('message_stop', {});
}

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 400, height: 820 }, permissions: ['microphone'] });

let audioBytes = 0, dgProtocols = '';
await ctx.routeWebSocket(/api\.deepgram\.com/, (ws) => {
  dgProtocols = ws.url();
  let sent = false;
  ws.onMessage((m) => {
    if (typeof m !== 'string') audioBytes += m.length;
    if (!sent && audioBytes > 0) {
      sent = true;
      const res = (t, words) => JSON.stringify({ type: 'Results', is_final: true, channel: { alternatives: [{ transcript: t, words }] } });
      ws.send(res('We run 40 routes across two sites.', [{ speaker: 0 }]));
      setTimeout(() => ws.send(res('How does the SOS escalation work for women on night drops?', [{ speaker: 1 }])), 300);
    }
  });
});

let claudeBody;
await ctx.route('https://api.anthropic.com/**', async (route) => {
  claudeBody = JSON.parse(route.request().postData());
  await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' },
    body: sse('- SOS alerts the command centre and transport desk together [1].\n- The GPS trail is logged for audit [1].') });
});

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base);
await page.evaluate(() => {
  localStorage.setItem('mm.settings', JSON.stringify({ claudeKey: 'sk-ant-test', deepgramKey: 'dg-test' }));
  localStorage.setItem('mm.ackPrivacy', '1');
});
await page.reload();
await page.evaluate((t) => window.__mm.importPackText(t), readFileSync(join(root, 'samples/sample-pack.json'), 'utf8'));

await page.click('#mode [data-m="mic"]');
await page.click('#startBtn');
await page.waitForSelector('#status.live', { timeout: 10000 });
await page.waitForFunction(() => document.querySelector('#ansBody')?.textContent.includes('GPS trail'), null, { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('#ans').classList.contains('thinking'));

const tr = await page.textContent('#tr');
assert.match(tr, /Speaker 2:.*SOS escalation/, 'transcript shows diarized question');
assert.ok(audioBytes > 1000, 'audio was streamed to Deepgram');
assert.match(await page.textContent('#ansSrc'), /Sample – SOS SOP/, 'answer cites the pack source');
assert.doesNotMatch(await page.textContent('#ansBody'), /\[1\]/, 'citation markers removed');
assert.equal(claudeBody.model, 'claude-opus-5-5');
assert.equal(claudeBody.fallbacks, 'default');
assert.equal(claudeBody.output_config.effort, 'low');
assert.match(claudeBody.messages[0].content, /SAMPLE: SOS in the employee app/, 'pack snippet sent as context');
await page.screenshot({ path: join(shots, 'web-live.png') });

await page.click('#startBtn'); // stop
await page.click('#tabs [data-v="history"]');
await page.waitForSelector('#sessions .sess');
assert.match(await page.textContent('#sessions'), /1 answers · Onsite/);
await page.screenshot({ path: join(shots, 'web-history.png') });
await page.click('#tabs [data-v="knowledge"]');
await page.screenshot({ path: join(shots, 'web-knowledge.png') });
assert.deepEqual(errors, [], 'no page errors');
await browser.close();
console.log('✓ web app flow passed', { audioBytes });

// ---- extension loads ----
const ext = join(root, 'dist/extension');
const pctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'mm-')), {
  channel: 'chromium', headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
let [sw] = pctx.serviceWorkers();
sw ||= await pctx.waitForEvent('serviceworker', { timeout: 10000 });
const id = new URL(sw.url()).host;
const ep = await pctx.newPage();
const extErrors = [];
ep.on('pageerror', (e) => extErrors.push(e.message));
await ep.setViewportSize({ width: 380, height: 760 });
await ep.goto(`chrome-extension://${id}/app/index.html`);
await ep.waitForSelector('#startBtn');
assert.equal(await ep.evaluate(() => typeof chrome.tabCapture?.getMediaStreamId), 'function', 'tabCapture available');
await ep.screenshot({ path: join(shots, 'extension-panel.png') });
assert.deepEqual(extErrors, []);
await pctx.close();
server.close();
console.log('✓ extension loads, id', id);
