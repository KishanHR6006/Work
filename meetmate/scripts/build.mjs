// Builds dist/extension (Chrome side panel) and dist/web (phone / desktop web app) from src/.
import { build } from 'esbuild';
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const src = `${root}src`, dist = `${root}dist`;
rmSync(dist, { recursive: true, force: true });

const STATIC = ['index.html', 'app.css', 'pcm-worklet.js', 'popout.html', 'popout.js', 'grant-mic.html', 'grant-mic.js'];

async function out(dir, web) {
  mkdirSync(dir, { recursive: true });
  for (const f of STATIC) cpSync(`${src}/app/${f}`, `${dir}/${f}`);
  await build({ entryPoints: [`${src}/app/main.js`], bundle: true, format: 'esm', target: 'chrome110', minify: true, outfile: `${dir}/main.js`, logLevel: 'warning' });
  if (web) {
    const html = readFileSync(`${dir}/index.html`, 'utf8').replace('<!--WEB_HEAD-->',
      '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icons/192.png">\n<meta name="apple-mobile-web-app-capable" content="yes">');
    writeFileSync(`${dir}/index.html`, html);
  }
}

await out(`${dist}/extension/app`, false);
cpSync(`${src}/extension`, `${dist}/extension`, { recursive: true });
cpSync(`${src}/icons`, `${dist}/extension/icons`, { recursive: true });

await out(`${dist}/web`, true);
cpSync(`${src}/web`, `${dist}/web`, { recursive: true });
cpSync(`${src}/icons`, `${dist}/web/icons`, { recursive: true });
console.log('Built dist/extension and dist/web');
