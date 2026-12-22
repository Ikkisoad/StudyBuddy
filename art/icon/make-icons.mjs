// Draws the app's icons (the library's 学 mark) with an installed Chrome or Edge:
//   node art/icon/make-icons.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = [
  process.env.STUDYBUDDY_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((path) => path && existsSync(path));
const work = mkdtempSync(join(tmpdir(), 'studybuddy-icons-'));
const out = join(import.meta.dirname, '../../public/icons');

// Phones cut a maskable icon to their own shape, so its mark stays well inside.
const icons = [
  { name: 'icon-192', size: 192, corner: 22, mark: 56 },
  { name: 'icon-512', size: 512, corner: 22, mark: 56 },
  { name: 'icon-maskable-512', size: 512, corner: 0, mark: 46 },
  { name: 'apple-touch-icon', size: 180, corner: 0, mark: 54 },
];
for (const { name, size, corner, mark } of icons) {
  const page = join(work, `${name}.html`);
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent;overflow:hidden}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block">
<rect width="100" height="100" rx="${corner}" fill="#facc15"/>
<text x="50" y="57" lang="ja" dominant-baseline="middle" text-anchor="middle" fill="#0a0a0a" font-family="'Noto Serif JP','Yu Mincho',serif" font-weight="700" font-size="${mark}">学</text></svg>`);
  spawnSync(browser, [
    '--headless=new', '--hide-scrollbars', '--default-background-color=00000000', `--user-data-dir=${join(work, 'profile')}`,
    `--window-size=${size},${size}`, `--screenshot=${join(out, `${name}.png`)}`, `file:///${page.replaceAll('\\', '/')}`,
  ], { stdio: 'ignore' });
}
rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
