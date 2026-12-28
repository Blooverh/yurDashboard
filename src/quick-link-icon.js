// Discovers and caches website favicons for quick links.
// Tries <link rel="icon"> tags from the page, then falls back to /favicon.ico.

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 7_000;
const MAX_HTML_BYTES = 1024 * 1024;
const MAX_ICON_BYTES = 512 * 1024;
const USER_AGENT = 'YurDashy/0.1 (+https://github.com/Blooverh/yurDashboard)';

const iconCache = new Map();

function normalizePageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

function parseAttributes(tag) {
  const attrs = {};
  const pattern = /([a-zA-Z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = pattern.exec(tag))) {
    attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

function discoverIconCandidates(html, pageUrl) {
  const candidates = [];
  const linkPattern = /<link\b[^>]*>/gi;
  let match;
  while ((match = linkPattern.exec(html))) {
    const attrs = parseAttributes(match[0]);
    const rel = (attrs.rel ?? '').toLowerCase();
    const href = attrs.href;
    if (!href) continue;

    const relTokens = rel.split(/\s+/);
    const isIcon = relTokens.includes('icon') || relTokens.includes('apple-touch-icon');
    if (!isIcon) continue;

    let iconUrl;
    try {
      iconUrl = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (iconUrl.protocol !== 'http:' && iconUrl.protocol !== 'https:') continue;

    let priority = 2;
    if (relTokens.includes('icon') && !relTokens.includes('apple-touch-icon')) priority = 0;
    else if (relTokens.includes('shortcut')) priority = 1;

    candidates.push({ url: iconUrl.href, priority });
  }

  candidates.sort((a, b) => a.priority - b.priority);
  const urls = [];
  for (const candidate of candidates) {
    if (!urls.includes(candidate.url)) urls.push(candidate.url);
  }
  return urls;
}

async function fetchPage(pageUrl) {
  let response;
  try {
    response = await fetch(pageUrl.href, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  if (!response.ok) return null;
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    return null;
  }
  const lengthHeader = Number(response.headers.get('content-length'));
  if (Number.isFinite(lengthHeader) && lengthHeader > MAX_HTML_BYTES) return null;

  try {
    const html = (await response.text()).slice(0, MAX_HTML_BYTES);
    return { html, url: new URL(response.url || pageUrl.href) };
  } catch {
    return null;
  }
}

async function fetchIcon(iconUrl) {
  let response;
  try {
    response = await fetch(iconUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'image/avif,image/webp,image/svg+xml,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  if (!response.ok) return null;
  const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const isImage = contentType.startsWith('image/');
  const looksLikeIco = /\.ico(?:$|[?#])/i.test(iconUrl);
  const acceptableType =
    isImage ||
    (looksLikeIco &&
      (!contentType ||
        contentType === 'application/octet-stream' ||
        contentType === 'binary/octet-stream'));
  if (!acceptableType) return null;

  const lengthHeader = Number(response.headers.get('content-length'));
  if (Number.isFinite(lengthHeader) && lengthHeader > MAX_ICON_BYTES) return null;

  try {
    const buffer = await response.arrayBuffer();
    if (!buffer.byteLength || buffer.byteLength > MAX_ICON_BYTES) return null;
    return {
      body: Buffer.from(buffer),
      contentType: isImage ? contentType : 'image/x-icon',
    };
  } catch {
    return null;
  }
}

export async function fetchQuickLinkIcon(rawUrl) {
  const pageUrl = normalizePageUrl(rawUrl);
  if (!pageUrl) {
    const error = new Error('Invalid quick link URL');
    error.code = 'INVALID_URL';
    throw error;
  }

  const cacheKey = pageUrl.href;
  const now = Date.now();
  const cached = iconCache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.icon;
  }

  const page = await fetchPage(pageUrl);
  const candidates = page ? discoverIconCandidates(page.html, page.url) : [];

  try {
    const fallback = new URL('/favicon.ico', page?.url ?? pageUrl).href;
    if (!candidates.includes(fallback)) candidates.push(fallback);
  } catch {
    // Ignore malformed base URLs.
  }

  let icon = null;
  for (const candidate of candidates) {
    icon = await fetchIcon(candidate);
    if (icon) break;
  }

  iconCache.set(cacheKey, {
    icon,
    expiresAt: now + (icon ? CACHE_TTL_MS : MISS_TTL_MS),
  });
  return icon;
}
