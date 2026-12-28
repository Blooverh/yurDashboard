// OpenCode Go chat: lists available Go chat models and forwards stateless
// streaming chat-completion requests. Conversations are kept only in the browser.

const CONSOLE_API_BASE = 'https://opencode.ai/console/api';
const CHAT_COMPLETIONS_URL = 'https://opencode.ai/inference/go/openai/v1/chat/completions';
const MODELS_CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

let modelsCache = { data: null, expiresAt: 0 };

export function isOpenCodeChatConfigured() {
  return Boolean(process.env.OPENCODE_API_KEY);
}

export async function fetchOpenCodeGoModels({ force = false } = {}) {
  const apiKey = process.env.OPENCODE_API_KEY;
  if (!apiKey) {
    const error = new Error('OPENCODE_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }

  if (!force && modelsCache.data && Date.now() < modelsCache.expiresAt) {
    return modelsCache.data;
  }

  let response;
  try {
    response = await fetch(`${CONSOLE_API_BASE}/v1/models`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'OpenCode models request timed out'
        : 'Could not reach the OpenCode API',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`OpenCode models API responded with HTTP ${response.status}`);
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  const body = await response.json();
  const goProvider = body?.['opencode-go'];
  const models = Object.values(goProvider?.models ?? {})
    .filter((model) => model && model.type === 'chat' && typeof model.id === 'string')
    .map((model) => ({
      id: model.id,
      name: typeof model.name === 'string' && model.name.trim() ? model.name.trim() : model.id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const data = { fetchedAt: new Date().toISOString(), models };
  modelsCache = { data, expiresAt: Date.now() + MODELS_CACHE_TTL_MS };
  return data;
}

export function normalizeChatMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 200) {
    return null;
  }

  const allowedRoles = new Set(['system', 'user', 'assistant']);
  const normalized = [];
  let totalLength = 0;

  for (const message of messages) {
    if (!message || typeof message !== 'object') return null;
    if (!allowedRoles.has(message.role)) return null;
    if (typeof message.content !== 'string' || !message.content.trim()) return null;
    if (message.content.length > 20_000) return null;
    totalLength += message.content.length;
    if (totalLength > 80_000) return null;
    normalized.push({ role: message.role, content: message.content });
  }

  return normalized;
}

export function isValidChatSessionId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}

export async function requestOpenCodeGoChat({ model, messages, sessionId, signal }) {
  const apiKey = process.env.OPENCODE_API_KEY;
  if (!apiKey) {
    const error = new Error('OPENCODE_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }

  const { models } = await fetchOpenCodeGoModels();
  if (!models.some((entry) => entry.id === model)) {
    const error = new Error('Unknown OpenCode Go model');
    error.code = 'INVALID_MODEL';
    throw error;
  }

  try {
    return await fetch(CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'x-opencode-session': sessionId,
      },
      body: JSON.stringify({ model, messages, stream: true }),
      signal,
    });
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    const error = new Error('Could not reach the OpenCode Go inference API');
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }
}

export async function readChatError(response) {
  try {
    const text = await response.text();
    if (!text) return null;
    try {
      const body = JSON.parse(text);
      const error = body?.error;
      if (typeof error === 'string') return error;
      if (error && typeof error === 'object') {
        return typeof error.message === 'string' ? error.message : JSON.stringify(error).slice(0, 300);
      }
      if (typeof body?.message === 'string') return body.message;
      return text.slice(0, 300);
    } catch {
      return text.slice(0, 300);
    }
  } catch {
    return null;
  }
}
