import { setHidden } from '../dom.js';

const OPENCODE_INFO_POLL_MS = 60_000;
const USAGE_LABELS = [
  ['rolling', 'Rolling 5h'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
];

const opencodeSummary = document.getElementById('opencode-summary');
const opencodeRefresh = document.getElementById('opencode-refresh');
const opencodeUsage = document.getElementById('opencode-usage');
const opencodeMcpList = document.getElementById('opencode-mcp-list');
const opencodeMcpMessage = document.getElementById('opencode-mcp-message');
const opencodeSkillsList = document.getElementById('opencode-skills-list');
const opencodeSkillsMessage = document.getElementById('opencode-skills-message');

let usageState = { status: 'loading' };
let localState = { status: 'loading' };
let infoBusy = false;
let pendingForce = false;

function messageElement(text) {
  const element = document.createElement('p');
  element.className = 'muted empty-state';
  element.textContent = text;
  return element;
}

function formatReset(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function renderUsage() {
  opencodeUsage.replaceChildren();

  if (usageState.status === 'loading') {
    opencodeUsage.append(messageElement('Loading usage limits…'));
    return;
  }

  if (usageState.status === 'error') {
    opencodeUsage.append(messageElement(usageState.error));
    return;
  }

  const limits = usageState.data?.limits ?? {};
  let rendered = 0;

  for (const [key, label] of USAGE_LABELS) {
    const meter = limits[key];
    if (!meter) continue;
    rendered += 1;

    const card = document.createElement('div');
    card.className = 'usage-meter';
    card.dataset.status = meter.status;

    const header = document.createElement('div');
    header.className = 'usage-meter-header';

    const name = document.createElement('span');
    name.className = 'usage-meter-label';
    name.textContent = label;

    const percent = document.createElement('span');
    percent.className = 'usage-meter-percent';
    percent.textContent = `${meter.percent}%`;

    header.append(name, percent);

    const bar = document.createElement('div');
    bar.className = 'usage-bar';
    const fill = document.createElement('div');
    fill.className = 'usage-bar-fill';
    fill.style.width = `${meter.percent}%`;
    bar.append(fill);

    const reset = document.createElement('span');
    reset.className = 'usage-meter-reset';
    const resetText = formatReset(meter.resetsAt);
    reset.textContent = resetText ? `Resets ${resetText}` : 'No reset time';

    card.append(header, bar, reset);
    opencodeUsage.append(card);
  }

  if (!rendered) {
    opencodeUsage.append(messageElement('No usage limits available.'));
  }
}

function updateSummary() {
  if (localState.status === 'ready') {
    const mcpCount = localState.data.mcpServers.length;
    const skillCount = localState.data.skills.length;
    opencodeSummary.textContent = `${mcpCount} MCP server${mcpCount === 1 ? '' : 's'} · ${skillCount} skill${skillCount === 1 ? '' : 's'}`;
  } else if (localState.status === 'error') {
    opencodeSummary.textContent = 'Local OpenCode service unavailable';
  } else {
    opencodeSummary.textContent = 'Loading OpenCode info…';
  }
}

function renderMcpServers(servers) {
  opencodeMcpList.replaceChildren();

  if (!servers.length) {
    setHidden(opencodeMcpList, true);
    setHidden(opencodeMcpMessage, false);
    opencodeMcpMessage.textContent = 'No MCP servers configured.';
    return;
  }

  for (const server of servers) {
    const item = document.createElement('li');
    item.className = 'info-item mcp-item';
    item.dataset.status = server.status;
    if (server.error) item.title = server.error;

    const dot = document.createElement('span');
    dot.className = 'mcp-status-dot';
    dot.dataset.status = server.status;
    dot.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'mcp-name';
    name.textContent = server.name;

    const status = document.createElement('span');
    status.className = 'mcp-status';
    status.textContent = server.status.replaceAll('_', ' ');

    item.append(dot, name, status);
    opencodeMcpList.append(item);
  }

  setHidden(opencodeMcpMessage, true);
  setHidden(opencodeMcpList, false);
}

function renderSkills(skills) {
  opencodeSkillsList.replaceChildren();

  if (!skills.length) {
    setHidden(opencodeSkillsList, true);
    setHidden(opencodeSkillsMessage, false);
    opencodeSkillsMessage.textContent = 'No skills available.';
    return;
  }

  for (const skill of skills) {
    const item = document.createElement('li');
    item.className = 'info-item skill-item';

    const name = document.createElement('span');
    name.className = 'skill-name';
    name.textContent = skill.name;
    item.append(name);

    if (skill.description) {
      const description = document.createElement('p');
      description.className = 'skill-desc';
      description.textContent = skill.description;
      description.title = skill.description;
      item.append(description);
    }

    opencodeSkillsList.append(item);
  }

  setHidden(opencodeSkillsMessage, true);
  setHidden(opencodeSkillsList, false);
}

function renderLocal() {
  updateSummary();

  if (localState.status === 'loading') {
    setHidden(opencodeMcpList, true);
    setHidden(opencodeSkillsList, true);
    setHidden(opencodeMcpMessage, false);
    opencodeMcpMessage.textContent = 'Loading MCP servers…';
    setHidden(opencodeSkillsMessage, false);
    opencodeSkillsMessage.textContent = 'Loading skills…';
    return;
  }

  if (localState.status === 'error') {
    setHidden(opencodeMcpList, true);
    setHidden(opencodeSkillsList, true);
    setHidden(opencodeMcpMessage, false);
    opencodeMcpMessage.textContent = localState.error;
    setHidden(opencodeSkillsMessage, false);
    opencodeSkillsMessage.textContent = localState.error;
    return;
  }

  renderMcpServers(localState.data.mcpServers);
  renderSkills(localState.data.skills);
}

async function loadUsage(force) {
  try {
    const response = await fetch(`/api/integrations/opencode/usage${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 503 && payload.code === 'NOT_CONFIGURED') {
        throw new Error('Add OPENCODE_API_KEY to .env to show OpenCode Go usage limits.');
      }
      throw new Error(payload.error ?? `Usage request failed (HTTP ${response.status})`);
    }

    usageState = { status: 'ready', data: payload };
  } catch (error) {
    usageState = { status: 'error', error: error.message };
  }
  renderUsage();
}

async function loadLocal(force) {
  try {
    const response = await fetch(`/api/integrations/opencode/local${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.error ?? `OpenCode info request failed (HTTP ${response.status})`);
    }

    localState = { status: 'ready', data: payload };
  } catch (error) {
    localState = { status: 'error', error: error.message };
  }
  renderLocal();
}

async function loadOpenCodeInfo({ force = false } = {}) {
  if (infoBusy) {
    if (force) pendingForce = true;
    return;
  }

  infoBusy = true;
  opencodeRefresh.disabled = true;
  usageState = { status: 'loading' };
  localState = { status: 'loading' };
  renderUsage();
  renderLocal();

  try {
    await Promise.all([loadUsage(force), loadLocal(force)]);
  } finally {
    infoBusy = false;
    opencodeRefresh.disabled = false;
    if (pendingForce) {
      pendingForce = false;
      loadOpenCodeInfo({ force: true });
    }
  }
}

opencodeRefresh.addEventListener('click', () => loadOpenCodeInfo({ force: true }));

export function initOpenCodeInfo() {
  loadOpenCodeInfo();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadOpenCodeInfo();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadOpenCodeInfo();
    }
  }, OPENCODE_INFO_POLL_MS);
}
