// Writes the service worker at the end of a build, with the list of every file the build made.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export function writeServiceWorker(folder) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== 'sw.js' && !entry.name.startsWith('LICENSE'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((file) => [
      // Hosts serve index.html as the folder itself, some only that way.
      relative(folder, file).replaceAll('\\', '/').replace(/^index\.html$/, ''),
      createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16),
    ]);
  const worker = readFileSync(join(import.meta.dirname, 'worker.js'), 'utf8');
  writeFileSync(join(folder, 'sw.js'), worker.replace('__FILES__', () => JSON.stringify(files)));
  return files.length;
}

/** @returns {import('vite').Plugin} */
export function serviceWorker() {
  let folder;
  return {
    name: 'studybuddy-service-worker',
    apply: 'build',
    configResolved(config) { folder = resolve(config.root, config.build.outDir); },
    closeBundle() { writeServiceWorker(folder); },
  };
}
