import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOpenCodeService, readOpenCodeServiceState } from './opencode-local.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const overridesFile = path.resolve(
  __dirname,
  '..',
  '..',
  'config',
  'opencode-agent-projects.json',
);
const CACHE_TTL_MS = 15_000;

let cache = { data: null, expiresAt: 0 };

function loadOverrides() {
  let raw;
  try {
    raw = fs.readFileSync(overridesFile, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }

  const parsed = JSON.parse(raw);
  const overrides = {};
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    for (const [agentId, project] of Object.entries(parsed)) {
      if (typeof agentId === 'string' && typeof project === 'string' && project.trim()) {
        overrides[agentId] = project.trim();
      }
    }
  }
  return overrides;
}

function readOverridesSafely() {
  try {
    return loadOverrides();
  } catch (error) {
    console.warn(`[opencode-agents] could not read agent project overrides: ${error.message}`);
    return {};
  }
}

export function setOpenCodeAgentProject(agentId, project) {
  const id = typeof agentId === 'string' ? agentId.trim() : '';
  if (!id || id.length > 200) {
    const error = new Error('A valid agent id is required');
    error.code = 'INVALID_AGENT';
    throw error;
  }

  const name = typeof project === 'string' ? project.trim() : '';
  if (name.length > 120) {
    const error = new Error('Project name is too long');
    error.code = 'INVALID_PROJECT';
    throw error;
  }

  const overrides = loadOverrides();
  if (name) {
    overrides[id] = name;
  } else {
    delete overrides[id];
  }

  fs.mkdirSync(path.dirname(overridesFile), { recursive: true });
  fs.writeFileSync(overridesFile, `${JSON.stringify(overrides, null, 2)}\n`);
  return name || null;
}

async function loadFromService() {
  const state = readOpenCodeServiceState();
  const [rawProjects, baseline] = await Promise.all([
    fetchOpenCodeService(state, '/api/project'),
    fetchOpenCodeService(state, '/api/agent'),
  ]);

  const baselineIds = new Set(
    (Array.isArray(baseline?.data) ? baseline.data : []).map((agent) => agent.id),
  );

  const projects = [];
  const seenPaths = new Set();
  for (const project of Array.isArray(rawProjects) ? rawProjects : []) {
    if (!project || typeof project.canonical !== 'string') continue;
    const canonical = project.canonical;
    if (!canonical || canonical === '/' || seenPaths.has(canonical)) continue;

    const name =
      typeof project.name === 'string' && project.name.trim()
        ? project.name.trim()
        : path.basename(canonical);
    if (!name) continue;

    seenPaths.add(canonical);
    projects.push({
      id: project.id ?? canonical,
      name,
      path: canonical,
    });
  }

  const agentMap = new Map();

  function addAgent(agent, projectName) {
    if (!agent || typeof agent.id !== 'string') return;

    let entry = agentMap.get(agent.id);
    if (!entry) {
      entry = {
        id: agent.id,
        name: typeof agent.name === 'string' && agent.name.trim() ? agent.name.trim() : agent.id,
        mode: agent.mode ?? 'primary',
        description: typeof agent.description === 'string' ? agent.description : '',
        hidden: Boolean(agent.hidden),
        global: baselineIds.has(agent.id),
        autoProjects: new Set(),
      };
      agentMap.set(agent.id, entry);
    }

    if (projectName && !baselineIds.has(agent.id)) {
      entry.autoProjects.add(projectName);
    }
  }

  for (const agent of Array.isArray(baseline?.data) ? baseline.data : []) {
    addAgent(agent, null);
  }

  const results = await Promise.allSettled(
    projects.map(async (project) => ({
      project,
      data: await fetchOpenCodeService(
        state,
        `/api/agent?location%5Bdirectory%5D=${encodeURIComponent(project.path)}`,
      ),
    })),
  );

  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const agent of Array.isArray(result.value.data?.data)
      ? result.value.data.data
      : []) {
      addAgent(agent, result.value.project.name);
    }
  }

  const agents = [...agentMap.values()]
    .filter((agent) => !agent.hidden)
    .map(({ autoProjects, ...agent }) => ({
      ...agent,
      autoProjects: [...autoProjects].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => {
      const aHasProject = a.autoProjects.length ? 0 : 1;
      const bHasProject = b.autoProjects.length ? 0 : 1;
      if (aHasProject !== bHasProject) return aHasProject - bHasProject;
      if (a.autoProjects[0] && b.autoProjects[0] && a.autoProjects[0] !== b.autoProjects[0]) {
        return a.autoProjects[0].localeCompare(b.autoProjects[0]);
      }
      return a.name.localeCompare(b.name);
    });

  return {
    projects: [...new Set(projects.map((project) => project.name))].sort((a, b) =>
      a.localeCompare(b),
    ),
    agents,
  };
}

export async function fetchOpenCodeAgents({ force = false } = {}) {
  let base;
  if (!force && cache.data && Date.now() < cache.expiresAt) {
    base = cache.data;
  } else {
    base = await loadFromService();
    cache = { data: base, expiresAt: Date.now() + CACHE_TTL_MS };
  }

  const overrides = readOverridesSafely();
  return {
    fetchedAt: new Date().toISOString(),
    projects: base.projects,
    agents: base.agents.map((agent) => ({
      ...agent,
      manualProject: overrides[agent.id] ?? null,
    })),
  };
}
