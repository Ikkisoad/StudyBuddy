// The library belongs to one address, so the app must never quietly start on another.
import assert from 'node:assert/strict';
import { createServer as createPlainServer } from 'node:net';
import { join } from 'node:path';
import test from 'node:test';
import { createServer, loadConfigFromFile } from 'vite';

const root = join(import.meta.dirname, '..');

test('the app is set to port 5173 and refuses to move when a port is taken', async (t) => {
  const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development' }, join(root, 'vite.config.ts'));
  assert.equal(config.server.port, 5173);

  const other = createPlainServer();
  await new Promise((resolve) => other.listen(0, 'localhost', resolve));
  t.after(() => other.close());
  const { port } = other.address();
  const vite = await createServer({
    root, logLevel: 'silent', cacheDir: join(root, 'node_modules/.vite-test-port'), optimizeDeps: { noDiscovery: true },
    server: { port, host: 'localhost', hmr: false, watch: null },
  });
  t.after(() => vite.close());
  await assert.rejects(vite.listen(), new RegExp(`${port} is already in use`));
});
