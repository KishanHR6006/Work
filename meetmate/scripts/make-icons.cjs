// One-off: renders the app icon at the sizes Chrome and phones need.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const n of [16, 48, 128, 192, 512]) {
    const r = Math.round(n * 0.22);
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<body style="margin:0"><div style="width:${n}px;height:${n}px;border-radius:${r}px;background:linear-gradient(135deg,#6366f1,#4338ca);color:#fff;display:grid;place-items:center;font:700 ${Math.round(n * 0.55)}px -apple-system,Segoe UI,Roboto,Arial">M</div></body>`);
    await p.screenshot({ path: `src/icons/${n}.png`, omitBackground: true });
  }
  await b.close();
})();
