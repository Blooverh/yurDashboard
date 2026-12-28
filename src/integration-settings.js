import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configFile = path.resolve(__dirname, '..', 'config', 'integrations.json');
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const STATUSES = new Set(['active', 'planned', 'needs-config']);

function normalizeCustomFields(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const name = typeof entry.name === 'string' ? entry.name.trim() : '';
  if (!name) return null;
  const description = typeof entry.description === 'string' ? entry.description.trim() : '';
  const status =
    typeof entry.status === 'string' && STATUSES.has(entry.status) ? entry.status : 'planned';
  return {
    name: name.slice(0, 80),
    description: description.slice(0, 300),
    status,
  };
}

function loadSettings() {
  let raw;
  try {
    raw = fs.readFileSync(configFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { hidden: [], custom: [] };
    throw error;
  }

  const parsed = JSON.parse(raw);
  const hiddenSource = Array.isArray(parsed?.hidden) ? parsed.hidden : [];
  const hidden = [
    ...new Set(
      hiddenSource.filter((id) => typeof id === 'string' && ID_PATTERN.test(id)),
    ),
  ];

  const customSource = Array.isArray(parsed?.custom) ? parsed.custom : [];
  const seen = new Set();
  const custom = [];
  for (const entry of customSource) {
    const fields = normalizeCustomFields(entry);
    if (!fields) continue;
    const id =
      typeof entry.id === 'string' && ID_PATTERN.test(entry.id)
        ? entry.id
        : `custom-${randomUUID()}`;
    if (seen.has(id)) continue;
    seen.add(id);
    custom.push({ id, ...fields });
  }

  return { hidden, custom };
}

function saveSettings(settings) {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, `${JSON.stringify(settings, null, 2)}\n`);
}

// Reads the local (gitignored) integration list customizations.
// Lives on the 24/7 host, so every device that opens the dashboard sees the same list.
export function readIntegrationSettings() {
  try {
    return loadSettings();
  } catch (error) {
    console.warn(`[integrations] could not read config: ${error.message}`);
    return { hidden: [], custom: [] };
  }
}

export function addCustomIntegration(entry) {
  const fields = normalizeCustomFields(entry);
  if (!fields) {
    const error = new Error('An integration name is required.');
    error.code = 'INVALID_NAME';
    throw error;
  }

  const settings = loadSettings();
  const integration = { id: `custom-${randomUUID()}`, ...fields };
  settings.custom.push(integration);
  saveSettings(settings);
  return { integration, settings };
}

export function removeIntegrationEntry(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    const error = new Error('Invalid integration ID.');
    error.code = 'INVALID_ID';
    throw error;
  }

  const settings = loadSettings();
  const customIndex = settings.custom.findIndex((item) => item.id === id);
  if (customIndex !== -1) {
    const [integration] = settings.custom.splice(customIndex, 1);
    saveSettings(settings);
    return { kind: 'custom', integration, settings };
  }

  if (!settings.hidden.includes(id)) {
    settings.hidden.push(id);
    saveSettings(settings);
  }
  return { kind: 'builtin', id, settings };
}

export function restoreIntegrationEntry(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    const error = new Error('Invalid integration ID.');
    error.code = 'INVALID_ID';
    throw error;
  }

  const settings = loadSettings();
  const index = settings.hidden.indexOf(id);
  if (index === -1) {
    const error = new Error('That integration is not hidden.');
    error.code = 'NOT_FOUND';
    throw error;
  }
  settings.hidden.splice(index, 1);
  saveSettings(settings);
  return { id, settings };
}
