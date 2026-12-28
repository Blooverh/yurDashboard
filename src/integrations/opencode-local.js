import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REQUEST_TIMEOUT_MS = 8_000;

// The local OpenCode background service writes its URL and password to the state directory.
export function readOpenCodeServiceState() {
  const candidates = [];
  if (process.env.XDG_STATE_HOME) {
    candidates.push(path.join(process.env.XDG_STATE_HOME, 'opencode', 'service.json'));
  }
  candidates.push(path.join(os.homedir(), '.local', 'state', 'opencode', 'service.json'));

  for (const file of candidates) {
    try {
      const state = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (state?.url) return state;
    } catch {
      // Try the next candidate.
    }
  }

  const error = new Error(
    'OpenCode local service is not available on this host. Start OpenCode and try again.',
  );
  error.code = 'OPENCODE_SERVICE_UNAVAILABLE';
  throw error;
}

export async function fetchOpenCodeService(state, pathname) {
  const authorization = Buffer.from(`opencode:${state.password ?? ''}`).toString('base64');

  let response;
  try {
    response = await fetch(`${state.url}${pathname}`, {
      headers: {
        Authorization: `Basic ${authorization}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'OpenCode local service timed out'
        : 'Could not reach the OpenCode local service',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`OpenCode local service responded with HTTP ${response.status}`);
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  return response.json();
}
