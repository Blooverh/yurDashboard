import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOpenCodeService, readOpenCodeServiceState } from './opencode-local.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(__dirname, '..', '..');
const CACHE_TTL_MS = 15_000;

let cache = { data: null, expiresAt: 0 };

function normalizeMcpServer(server) {
  const statusObject =
    server?.status && typeof server.status === 'object' ? server.status : {};
  const status =
    typeof statusObject.status === 'string'
      ? statusObject.status
      : typeof server?.status === 'string'
        ? server.status
        : 'unknown';

  return {
    name: server.name,
    status,
    error: typeof statusObject.error === 'string' ? statusObject.error : null,
  };
}

// MCP servers and skills currently available to the OpenCode location for this project.
export async function fetchOpenCodeLocalInfo({ force = false } = {}) {
  if (!force && cache.data && Date.now() < cache.expiresAt) {
    return cache.data;
  }

  const state = readOpenCodeServiceState();
  const locationQuery = `location%5Bdirectory%5D=${encodeURIComponent(projectDirectory)}`;
  const [mcp, skills] = await Promise.all([
    fetchOpenCodeService(state, `/api/mcp?${locationQuery}`),
    fetchOpenCodeService(state, `/api/skill?${locationQuery}`),
  ]);

  const mcpServers = (Array.isArray(mcp?.data) ? mcp.data : [])
    .filter((server) => server && typeof server.name === 'string')
    .map(normalizeMcpServer)
    .sort((a, b) => a.name.localeCompare(b.name));

  const skillList = (Array.isArray(skills?.data) ? skills.data : [])
    .filter((skill) => skill && typeof skill.name === 'string')
    .map((skill) => ({
      id: typeof skill.id === 'string' ? skill.id : skill.name,
      name: skill.name,
      description: typeof skill.description === 'string' ? skill.description : '',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const data = {
    fetchedAt: new Date().toISOString(),
    mcpServers,
    skills: skillList,
  };

  cache = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}
