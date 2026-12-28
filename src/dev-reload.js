import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { broadcast } from './live.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');

// Watch public/ and tell open pages to reload when static assets change.
export function startDevReload() {
  let timer = null;
  let lastFile = '';

  try {
    const watcher = fs.watch(publicDir, { recursive: true }, (eventType, filename) => {
      lastFile = filename ?? '';
      clearTimeout(timer);
      timer = setTimeout(() => {
        broadcast('reload', { file: lastFile, at: new Date().toISOString() });
        console.log(`[dev] reload → public/${lastFile}`);
      }, 80);
    });

    watcher.on('error', (error) => {
      console.warn(`[dev] hot reload watcher error: ${error.message}`);
    });
    console.log('[dev] hot reload watching public/');
  } catch (error) {
    console.warn(`[dev] hot reload disabled: ${error.message}`);
  }
}
