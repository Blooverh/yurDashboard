import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configFile = path.resolve(__dirname, '..', 'config', 'tailnet-links.json');

function normalizeLink(entry) {
  if (!entry || typeof entry !== 'object') return null;

  const name = typeof entry.name === 'string' ? entry.name.trim() : '';
  const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
  if (!name || !rawUrl) return null;

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const description =
    typeof entry.description === 'string' && entry.description.trim()
      ? entry.description.trim()
      : null;

  return { name, url: url.href, description };
}

function loadLinks() {
  let raw;
  try {
    raw = fs.readFileSync(configFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const parsed = JSON.parse(raw);
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.links) ? parsed.links : [];
  return entries.map(normalizeLink).filter(Boolean);
}

// Reads the local (gitignored) list of tailnet-served projects and services.
// Lives on the 24/7 host, so every device that opens the dashboard sees the same list.
export function readTailnetLinks() {
  try {
    return loadLinks();
  } catch (error) {
    console.warn(`[tailnet-links] could not read config: ${error.message}`);
    return [];
  }
}

export function addTailnetLink(entry) {
  const link = normalizeLink(entry);
  if (!link) {
    const error = new Error('A name and a valid http(s) URL are required.');
    error.code = 'INVALID_LINK';
    throw error;
  }

  // Strict load: refuse rather than overwrite a config file we could not parse.
  const existing = loadLinks();
  if (existing.some((item) => item.url === link.url)) {
    const error = new Error('That URL is already in the list.');
    error.code = 'DUPLICATE_URL';
    throw error;
  }

  const links = [...existing, link];
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, `${JSON.stringify(links, null, 2)}\n`);
  return { link, links };
}
