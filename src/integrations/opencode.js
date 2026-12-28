// OpenCode API integration: workspace/credential info and available models.
// Docs: https://opencode.ai/docs/console/api/

const API_BASE = 'https://opencode.ai/console/api';
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

let cache = { data: null, expiresAt: 0 };

export function isOpenCodeConfigured() {
  return Boolean(process.env.OPENCODE_API_KEY);
}

async function opencodeFetch(path, apiKey) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'OpenCode API request timed out'
        : 'Could not reach the OpenCode API',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`OpenCode API responded with HTTP ${response.status}`);
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  return response.json();
}

export async function fetchOpenCodeInfo({ force = false } = {}) {
  const apiKey = process.env.OPENCODE_API_KEY;
  if (!apiKey) {
    const error = new Error('OPENCODE_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }

  if (!force && cache.data && Date.now() < cache.expiresAt) {
    return cache.data;
  }

  // /v2/me works with any valid key; /v1/models needs models:read, so it is optional.
  const [meResult, modelsResult] = await Promise.allSettled([
    opencodeFetch('/v2/me', apiKey),
    opencodeFetch('/v1/models', apiKey),
  ]);

  if (meResult.status === 'rejected') {
    throw meResult.reason;
  }

  const me = meResult.value;
  const data = {
    fetchedAt: new Date().toISOString(),
    workspace: me.workspace?.name ?? 'Workspace',
    role: me.effective_role ?? 'unknown',
    credentialKind: me.credential?.kind ?? 'unknown',
    keyExpiresAt: me.credential?.expires_at ?? null,
    permissions: me.permissions ?? null,
    scopes: Array.isArray(me.scopes) ? me.scopes : [],
    providers: [],
    modelCount: 0,
    modelsError: null,
  };

  if (modelsResult.status === 'fulfilled') {
    const providers = Object.values(modelsResult.value ?? {})
      .map((provider) => {
        const models = Object.values(provider.models ?? {})
          .map((model) => model.name ?? model.id ?? '')
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b));
        return {
          id: provider.id ?? '',
          name: provider.name ?? provider.id ?? 'Provider',
          modelCount: models.length,
          models,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    data.providers = providers;
    data.modelCount = providers.reduce((sum, provider) => sum + provider.modelCount, 0);
  } else {
    data.modelsError = modelsResult.reason?.message ?? 'Could not load models';
  }

  cache = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}
