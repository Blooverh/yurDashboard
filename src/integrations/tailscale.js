// Tailscale API integration: lists devices in the token's default tailnet and
// lets the dashboard rename devices.
// Docs: https://tailscale.com/api#tag/devices/GET/tailnet/{tailnet}/devices

const API_BASE = 'https://api.tailscale.com/api/v2';
const DEVICES_PATH = '/tailnet/-/devices?fields=default';
const CACHE_TTL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DEVICE_NAME_LABEL_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

let cache = { data: null, expiresAt: 0 };

export function isTailscaleConfigured() {
  return Boolean(process.env.TAILSCALE_API_KEY);
}

function requireApiKey() {
  const apiKey = process.env.TAILSCALE_API_KEY;
  if (!apiKey) {
    const error = new Error('TAILSCALE_API_KEY is not set');
    error.code = 'NOT_CONFIGURED';
    throw error;
  }
  return apiKey;
}

function machineNameForDevice(device) {
  const magicDnsName = typeof device.name === 'string' ? device.name : '';
  const baseName = magicDnsName.split('.')[0];
  return baseName || device.hostname || magicDnsName || 'unknown';
}

function normalizeDevice(device) {
  const addresses = device.addresses ?? [];
  return {
    id: device.id ?? device.nodeId ?? device.name,
    nodeId: device.nodeId ?? null,
    hostname: device.hostname ?? device.name ?? 'unknown',
    machineName: machineNameForDevice(device),
    name: device.name ?? '',
    os: device.os ?? 'unknown',
    ipv4: addresses.find((address) => !address.includes(':')) ?? null,
    ipv6: addresses.find((address) => address.includes(':')) ?? null,
    online: Boolean(device.connectedToControl),
    authorized: Boolean(device.authorized),
    lastSeen: device.lastSeen ?? null,
    clientVersion: device.clientVersion ?? null,
    updateAvailable: Boolean(device.updateAvailable),
    tags: device.tags ?? [],
    user: device.user ?? null,
  };
}

function summarize(devices) {
  const byOs = {};
  for (const device of devices) {
    byOs[device.os] = (byOs[device.os] ?? 0) + 1;
  }
  const online = devices.filter((device) => device.online).length;
  return {
    total: devices.length,
    online,
    offline: devices.length - online,
    byOs,
  };
}

async function readUpstreamError(response) {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text);
      return typeof parsed?.message === 'string' ? parsed.message : '';
    } catch {
      return '';
    }
  } catch {
    return '';
  }
}

async function tailscaleFetch(path, apiKey, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'Tailscale API request timed out'
        : 'Could not reach the Tailscale API',
    );
    error.code = 'UPSTREAM_UNREACHABLE';
    throw error;
  }

  if (!response.ok) {
    const authFailure = response.status === 401 || response.status === 403;
    const upstreamMessage = authFailure ? '' : await readUpstreamError(response);
    let message;
    if (authFailure) {
      message = `Tailscale API rejected the API key (HTTP ${response.status})`;
    } else if (response.status === 404) {
      message = 'Tailscale device not found';
    } else if (upstreamMessage) {
      message = `Tailscale API error (HTTP ${response.status}): ${upstreamMessage}`;
    } else {
      message = `Tailscale API responded with HTTP ${response.status}`;
    }
    const error = new Error(message);
    error.code = 'UPSTREAM_ERROR';
    error.upstreamStatus = response.status;
    throw error;
  }

  return response;
}

export async function fetchTailscaleDevices({ force = false } = {}) {
  const apiKey = requireApiKey();

  if (!force && cache.data && Date.now() < cache.expiresAt) {
    return cache.data;
  }

  const response = await tailscaleFetch(DEVICES_PATH, apiKey);
  const body = await response.json();
  const devices = (body.devices ?? [])
    .map(normalizeDevice)
    .sort(
      (a, b) =>
        a.machineName.localeCompare(b.machineName) || a.hostname.localeCompare(b.hostname),
    );

  const data = {
    fetchedAt: new Date().toISOString(),
    summary: summarize(devices),
    devices,
  };

  cache = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}

function validateDeviceId(deviceId) {
  if (typeof deviceId !== 'string' || !DEVICE_ID_PATTERN.test(deviceId)) {
    const error = new Error('Invalid Tailscale device ID');
    error.code = 'INVALID_DEVICE_ID';
    throw error;
  }
  return deviceId;
}

function validateDeviceName(name) {
  const invalid = (message) => {
    const error = new Error(message);
    error.code = 'INVALID_DEVICE_NAME';
    return error;
  };

  if (typeof name !== 'string') {
    throw invalid('Device name is required.');
  }

  const trimmed = name.trim();
  if (!trimmed) {
    throw invalid('Device name cannot be empty.');
  }
  if (trimmed.length > 253) {
    throw invalid('Device name is too long (max 253 characters).');
  }
  if (!trimmed.split('.').every((label) => DEVICE_NAME_LABEL_PATTERN.test(label))) {
    throw invalid(
      'Device name must use letters, numbers, hyphens, and dots (for example, dev-server).',
    );
  }
  return trimmed;
}

export async function renameTailscaleDevice(deviceId, name) {
  const apiKey = requireApiKey();
  const validDeviceId = validateDeviceId(deviceId);
  const validName = validateDeviceName(name);

  await tailscaleFetch(`/device/${encodeURIComponent(validDeviceId)}/name`, apiKey, {
    method: 'POST',
    body: { name: validName },
  });

  // Invalidate the cache so the next fetch reflects the new device name.
  cache = { data: null, expiresAt: 0 };
  return { deviceId: validDeviceId, name: validName };
}
