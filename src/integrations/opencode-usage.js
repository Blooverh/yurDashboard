// OpenCode Go usage limits (rolling 5-hour, weekly, monthly).
// Docs: https://opencode.ai/docs/console/go/#usage

const USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

let cache = { data: null, expiresAt: 0 };

export function isOpenCodeUsageConfigured() {
  return Boolean(process.env.OPENCODE_API_KEY);
}

function normalizeMeter(meter) {
  if (!meter || typeof meter !== 'object') return null;
  const percent = Number(meter.percent);
  if (!Number.isFinite(percent)) return null;

  return {
    status: typeof meter.status === 'string' ? meter.status : 'unknown',
    percent: Math.min(100, Math.max(0, Math.round(percent))),
    resetsAt: typeof meter.resetsAt === 'string' ? meter.resetsAt : null,
  };
}

export async function fetchOpenCodeUsage({ force = false } = {}) {
  const apiKey = process.env.OPENCODE_API_KEY;
  if (!apiKey) {
    const error = new Error('OPENCODE_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }

  if (!force && cache.data && Date.now() < cache.expiresAt) {
    return cache.data;
  }

  let response;
  try {
    response = await fetch(USAGE_URL, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'OpenCode Go usage request timed out'
        : 'Could not reach the OpenCode Go usage API',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (!response.ok) {
    const error = new Error(
      response.status === 401 || response.status === 403
        ? `OpenCode Go usage is unavailable (HTTP ${response.status}). Check OPENCODE_API_KEY and your Go subscription.`
        : `OpenCode Go usage responded with HTTP ${response.status}`,
    );
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  const body = await response.json();
  const usage = body?.usage ?? {};
  const data = {
    fetchedAt: new Date().toISOString(),
    limits: {
      rolling: normalizeMeter(usage.rolling),
      weekly: normalizeMeter(usage.weekly),
      monthly: normalizeMeter(usage.monthly),
    },
  };

  cache = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}
