// Runs every test: `npm test`, or `npm test -- backup` for the files whose name has "backup".
// Starts its own Vite server and a headless Chrome or Edge with an empty, temporary profile,
// so nothing here can reach the real library. No outside address can be reached either.
// STUDYBUDDY_TEST_JOBS=1 runs one file at a time, for a busy PC.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const root = join(import.meta.dirname, '..');
const wanted = process.argv.slice(2);
const files = readdirSync(import.meta.dirname)
  .filter((name) => name.endsWith('.test.mjs') && (!wanted.length || wanted.some((word) => name.includes(word))))
  .map((name) => join(import.meta.dirname, name));
if (files.length === 0) {
  console.error('No test file matches', wanted.join(' '));
  process.exit(1);
}

const browserPath = [
  process.env.STUDYBUDDY_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((path) => path && existsSync(path));
if (!browserPath) {
  console.error('No Chrome or Edge found. Set STUDYBUDDY_BROWSER to its path.');
  process.exit(1);
}

const profile = mkdtempSync(join(tmpdir(), 'studybuddy-test-'));
let server;
let browser;
let exitCode = 1;

async function devtoolsAddress() {
  const file = join(profile, 'DevToolsActivePort');
  for (let waited = 0; waited < 60_000; waited += 100) {
    if (existsSync(file)) {
      const [port, path] = readFileSync(file, 'utf8').trim().split('\n');
      if (path) return `ws://127.0.0.1:${port}${path}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The browser did not start.');
}

try {
  server = await createServer({
    root,
    logLevel: 'error',
    cacheDir: join(root, 'node_modules/.vite-test'),
    server: { host: 'localhost', port: 5391, strictPort: false, hmr: false, watch: null, forwardConsole: false },
  });
  browser = spawn(browserPath, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', 'about:blank',
  ], { stdio: 'ignore' });
  const [address] = await Promise.all([devtoolsAddress(), server.listen()]);
  const env = {
    ...process.env,
    NODE_NO_WARNINGS: '1',
    STUDYBUDDY_TEST_URL: server.resolvedUrls.local[0],
    STUDYBUDDY_TEST_BROWSER: address,
  };
  const tests = spawn(process.execPath, ['--test', `--test-concurrency=${process.env.STUDYBUDDY_TEST_JOBS ?? 4}`, '--test-timeout=120000', ...files], { stdio: 'inherit', env });
  exitCode = await new Promise((resolve) => tests.on('exit', (code) => resolve(code ?? 1)));
} catch (error) {
  console.error(error);
} finally {
  if (browser && browser.exitCode === null) {
    const closed = new Promise((resolve) => browser.on('exit', resolve));
    browser.kill();
    await closed;
  }
  await server?.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch {
    console.warn('Could not remove the temporary profile', profile);
  }
}
process.exit(exitCode);
