import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configFile = path.resolve(__dirname, '..', 'config', 'quick-links.json');

function normalizeQuickLink(entry) {
  if (!entry || typeof entry !== 'object') return null;

  const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
  if (!rawUrl) return null;

  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const rawName = typeof entry.name === 'string' ? entry.name.trim() : '';
  const name = (rawName || url.hostname.replace(/^www\./i, '')).slice(0, 80);
  return { name, url: url.href };
}

function loadQuickLinks() {
  let raw;
  try {
    raw = fs.readFileSync(configFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const parsed = JSON.parse(raw);
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.links) ? parsed.links : [];
  const seen = new Set();
  const links = [];
  for (const entry of entries) {
    const link = normalizeQuickLink(entry);
    if (!link || seen.has(link.url)) continue;
    seen.add(link.url);
    links.push(link);
  }
  return links;
}

function saveQuickLinks(links) {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, `${JSON.stringify(links, null, 2)}\n`);
}

// Reads the local (gitignored) list of quick links.
// Lives on the 24/7 host, so every device that opens the dashboard sees the same links.
export function readQuickLinks() {
  try {
    return loadQuickLinks();
  } catch (error) {
    console.warn(`[quick-links] could not read config: ${error.message}`);
    return [];
  }
}

export function addQuickLink(entry) {
  const link = normalizeQuickLink(entry);
  if (!link) {
    const error = new Error('A valid http(s) URL is required.');
    error.code = 'INVALID_LINK';
    throw error;
  }

  const existing = loadQuickLinks();
  if (existing.some((item) => item.url === link.url)) {
    const error = new Error('That link is already in the list.');
    error.code = 'DUPLICATE_URL';
    throw error;
  }

  const links = [...existing, link];
  saveQuickLinks(links);
  return { link, links };
}

export function removeQuickLink(entry) {
  const normalized = normalizeQuickLink({ url: entry });
  if (!normalized) {
    const error = new Error('Invalid link URL.');
    error.code = 'INVALID_LINK';
    throw error;
  }

  const existing = loadQuickLinks();
  const index = existing.findIndex((item) => item.url === normalized.url);
  if (index === -1) {
    const error = new Error('That link is not in the list.');
    error.code = 'NOT_FOUND';
    throw error;
  }

  const [link] = existing.splice(index, 1);
  saveQuickLinks(existing);
  return { link, links: existing };
}
