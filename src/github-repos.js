import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configFile = path.resolve(__dirname, '..', 'config', 'github-repos.json');
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

// Accepts "owner/repo", a GitHub URL, or an object with repo/url. Returns "owner/repo" or null.
function normalizeRepo(entry) {
  const raw = typeof entry === 'string' ? entry : entry?.repo ?? entry?.url;
  if (typeof raw !== 'string') return null;

  let value = raw.trim();
  if (!value) return null;

  const isUrl = /^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(value);
  if (isUrl) {
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length < 2) return null;
      value = `${segments[0]}/${segments[1]}`;
    } catch {
      return null;
    }
  }

  value = value.replace(/\.git$/i, '').replace(/\/+$/, '');
  const parts = value.split('/');
  if (parts.length !== 2) return null;

  const [owner, repo] = parts;
  if (!OWNER_PATTERN.test(owner) || !REPO_PATTERN.test(repo) || repo === '.' || repo === '..') {
    return null;
  }
  return `${owner}/${repo}`;
}

function loadRepos() {
  let raw;
  try {
    raw = fs.readFileSync(configFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const parsed = JSON.parse(raw);
  const entries = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.repos) ? parsed.repos : [];
  const seen = new Set();
  const repos = [];
  for (const entry of entries) {
    const repo = normalizeRepo(entry);
    if (!repo || seen.has(repo.toLowerCase())) continue;
    seen.add(repo.toLowerCase());
    repos.push(repo);
  }
  return repos;
}

function saveRepos(repos) {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, `${JSON.stringify(repos, null, 2)}\n`);
}

// Reads the local (gitignored) list of tracked GitHub repositories.
// Lives on the 24/7 host, so every device that opens the dashboard sees the same list.
export function readGitHubRepos() {
  try {
    return loadRepos();
  } catch (error) {
    console.warn(`[github-repos] could not read config: ${error.message}`);
    return [];
  }
}

export function addGitHubRepo(entry) {
  const repo = normalizeRepo(entry);
  if (!repo) {
    const error = new Error('Enter a repository as owner/repo or a GitHub URL.');
    error.code = 'INVALID_REPO';
    throw error;
  }

  // Strict load: refuse rather than overwrite a config file we could not parse.
  const existing = loadRepos();
  if (existing.some((item) => item.toLowerCase() === repo.toLowerCase())) {
    const error = new Error('That repository is already tracked.');
    error.code = 'DUPLICATE_REPO';
    throw error;
  }

  const repos = [...existing, repo];
  saveRepos(repos);
  return { repo, repos };
}

export function removeGitHubRepo(entry) {
  const repo = normalizeRepo(entry);
  if (!repo) {
    const error = new Error('Invalid repository.');
    error.code = 'INVALID_REPO';
    throw error;
  }

  const existing = loadRepos();
  const index = existing.findIndex((item) => item.toLowerCase() === repo.toLowerCase());
  if (index === -1) {
    const error = new Error('That repository is not tracked.');
    error.code = 'NOT_FOUND';
    throw error;
  }

  const [removed] = existing.splice(index, 1);
  saveRepos(existing);
  return { repo: removed, repos: existing };
}

export function reorderGitHubRepos(entries) {
  const invalidOrder = () => {
    const error = new Error('Repository order must include every tracked repository.');
    error.code = 'INVALID_ORDER';
    return error;
  };

  if (!Array.isArray(entries)) throw invalidOrder();

  const existing = loadRepos();
  const normalized = entries.map(normalizeRepo);
  if (normalized.some((repo) => !repo) || normalized.length !== existing.length) {
    throw invalidOrder();
  }

  const byKey = new Map(existing.map((repo) => [repo.toLowerCase(), repo]));
  const seen = new Set();
  const repos = [];
  for (const repo of normalized) {
    const key = repo.toLowerCase();
    if (seen.has(key) || !byKey.has(key)) throw invalidOrder();
    seen.add(key);
    repos.push(byKey.get(key));
  }

  saveRepos(repos);
  return { repos };
}
