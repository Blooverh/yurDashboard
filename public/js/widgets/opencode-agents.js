import { setHidden } from '../dom.js';

const OPENCODE_AGENTS_POLL_MS = 60_000;

const opencodeAgentsList = document.getElementById('opencode-agents');
const opencodeAgentsMessage = document.getElementById('opencode-agents-message');
const opencodeAgentsSummary = document.getElementById('opencode-agents-summary');
const opencodeAgentsRefresh = document.getElementById('opencode-agents-refresh');
const opencodeAgentsFilter = document.getElementById('opencode-agents-filter');
const opencodeAgentsFilterLabel = document.getElementById('opencode-agents-filter-label');
const opencodeAgentsFilterDialog = document.getElementById('opencode-agents-filter-dialog');
const opencodeAgentsFilterProjects = document.getElementById('opencode-agents-filter-projects');
const opencodeAgentsFilterClose = document.getElementById('opencode-agents-filter-close');
const opencodeAgentProjects = document.getElementById('opencode-agent-projects');

let lastPayload = null;
let agentsBusy = false;
let pendingForce = false;
// null shows all agents, '' shows unassigned agents, any other string filters by project name.
let projectFilter = null;

function agentProjects(agent) {
  const autoProjects = Array.isArray(agent?.autoProjects)
    ? agent.autoProjects.filter((project) => typeof project === 'string' && project.trim())
    : [];
  if (autoProjects.length) {
    return [...new Set(autoProjects.map((project) => project.trim()))];
  }
  const manualProject =
    typeof agent?.manualProject === 'string' ? agent.manualProject.trim() : '';
  return manualProject ? [manualProject] : [];
}

function collectProjects(payload) {
  const projects = new Set();
  const rawProjects = Array.isArray(payload?.projects) ? payload.projects : [];
  for (const project of rawProjects) {
    if (typeof project === 'string' && project.trim()) projects.add(project.trim());
  }
  const agents = Array.isArray(payload?.agents) ? payload.agents : [];
  for (const agent of agents) {
    for (const project of agentProjects(agent)) projects.add(project);
  }
  return [...projects].sort((a, b) => a.localeCompare(b));
}

function filterLabel() {
  if (projectFilter === null) return 'All projects';
  if (projectFilter === '') return 'Unassigned';
  return projectFilter;
}

function matchesProjectFilter(agent) {
  if (projectFilter === null) return true;
  const projects = agentProjects(agent);
  if (projectFilter === '') return projects.length === 0;
  return projects.includes(projectFilter);
}

function updateFilterButton() {
  const label = filterLabel();
  opencodeAgentsFilterLabel.textContent = label;
  opencodeAgentsFilter.classList.toggle('is-filtered', projectFilter !== null);
  const description =
    projectFilter === null
      ? 'Filter agents by project'
      : `Filter agents by project (${label})`;
  opencodeAgentsFilter.title = description;
  opencodeAgentsFilter.setAttribute('aria-label', description);
}

function renderFilterOptions() {
  const agents = Array.isArray(lastPayload?.agents) ? lastPayload.agents : [];
  const projects = collectProjects(lastPayload);
  const unassignedCount = agents.filter((agent) => agentProjects(agent).length === 0).length;

  opencodeAgentsFilterProjects.replaceChildren();

  const addOption = (label, value, count) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-option';

    const active = projectFilter === value;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));

    const name = document.createElement('span');
    name.className = 'filter-option-name';
    name.textContent = label;

    const meta = document.createElement('span');
    meta.className = 'filter-option-meta';
    meta.textContent = `${count} agent${count === 1 ? '' : 's'}`;

    const check = document.createElement('span');
    check.className = 'filter-option-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = active ? '✓' : '';

    button.append(name, meta, check);
    button.addEventListener('click', () => {
      projectFilter = value;
      opencodeAgentsFilterDialog.close();
      if (lastPayload) renderOpenCodeAgents(lastPayload);
      else updateFilterButton();
    });

    item.append(button);
    opencodeAgentsFilterProjects.append(item);
  };

  addOption('All projects', null, agents.length);
  for (const project of projects) {
    const count = agents.filter((agent) => agentProjects(agent).includes(project)).length;
    addOption(project, project, count);
  }
  addOption('Unassigned', '', unassignedCount);
}

function openFilterDialog() {
  renderFilterOptions();
  opencodeAgentsFilterDialog.showModal();
}

function renderAgent(agent) {
  const item = document.createElement('li');
  item.className = 'agent-item';

  const header = document.createElement('div');
  header.className = 'agent-header';

  const name = document.createElement('span');
  name.className = 'agent-name';
  name.textContent = agent.name;

  const mode = document.createElement('span');
  mode.className = 'agent-mode';
  mode.textContent = agent.mode;

  header.append(name, mode);
  item.append(header);

  if (agent.description) {
    const description = document.createElement('p');
    description.className = 'agent-desc';
    description.textContent = agent.description;
    item.append(description);
  }

  const projects = Array.isArray(agent.autoProjects) ? agent.autoProjects : [];
  if (projects.length) {
    const row = document.createElement('div');
    row.className = 'agent-project';

    const label = document.createElement('span');
    label.className = 'agent-project-label';
    label.textContent = 'Project';
    row.append(label);

    for (const project of projects) {
      const chip = document.createElement('span');
      chip.className = 'agent-project-chip';
      chip.textContent = project;
      row.append(chip);
    }
    item.append(row);
  } else {
    const form = document.createElement('form');
    form.className = 'agent-project';

    const label = document.createElement('span');
    label.className = 'agent-project-label';
    label.textContent = 'Project';

    const input = document.createElement('input');
    input.className = 'agent-project-input';
    input.type = 'text';
    input.maxLength = 80;
    input.placeholder = 'Assign project…';
    input.value = agent.manualProject ?? '';
    input.setAttribute('list', 'opencode-agent-projects');
    input.setAttribute('aria-label', `Project for ${agent.name}`);
    input.autocomplete = 'off';

    const button = document.createElement('button');
    button.className = 'agent-project-save';
    button.type = 'submit';
    button.textContent = agent.manualProject ? 'Update' : 'Save';

    input.addEventListener('input', () => input.setCustomValidity(''));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const project = input.value.trim();
      button.disabled = true;

      try {
        const response = await fetch(
          `/api/integrations/opencode/agents/${encodeURIComponent(agent.id)}/project`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ project }),
          },
        );
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(result.error ?? `Could not save project (HTTP ${response.status})`);
        }

        if (lastPayload) {
          const updatedAgents = lastPayload.agents.map((entry) =>
            entry.id === agent.id ? { ...entry, manualProject: result.project } : entry,
          );
          renderOpenCodeAgents({ ...lastPayload, agents: updatedAgents });
        }
      } catch (error) {
        button.disabled = false;
        input.setCustomValidity(error.message);
        input.reportValidity();
      }
    });

    form.append(label, input, button);
    item.append(form);
  }

  return item;
}

function renderOpenCodeAgents(payload) {
  const agents = Array.isArray(payload.agents) ? payload.agents : [];
  const projects = Array.isArray(payload.projects) ? payload.projects : [];
  lastPayload = payload;

  const knownProjects = collectProjects(payload);
  if (projectFilter && !knownProjects.includes(projectFilter)) {
    projectFilter = null;
  }

  opencodeAgentProjects.replaceChildren();
  for (const project of projects) {
    const option = document.createElement('option');
    option.value = project;
    opencodeAgentProjects.append(option);
  }

  opencodeAgentsFilter.disabled = false;
  updateFilterButton();
  if (opencodeAgentsFilterDialog.open) renderFilterOptions();

  opencodeAgentsList.replaceChildren();

  if (!agents.length) {
    opencodeAgentsSummary.textContent = 'No agents registered';
    setHidden(opencodeAgentsList, true);
    setHidden(opencodeAgentsMessage, false);
    opencodeAgentsMessage.textContent = 'No OpenCode agents were found on this host.';
    return;
  }

  const visibleAgents = agents.filter(matchesProjectFilter);

  if (projectFilter !== null) {
    opencodeAgentsSummary.textContent = `${visibleAgents.length} of ${agents.length} agent${agents.length === 1 ? '' : 's'} · ${filterLabel()}`;
  } else {
    const assigned = agents.filter((agent) => agentProjects(agent).length).length;
    const unassigned = agents.length - assigned;
    opencodeAgentsSummary.textContent = unassigned
      ? `${agents.length} agent${agents.length === 1 ? '' : 's'} · ${unassigned} ${unassigned === 1 ? 'needs' : 'need'} project`
      : `${agents.length} agent${agents.length === 1 ? '' : 's'} · all assigned`;
  }

  if (!visibleAgents.length) {
    setHidden(opencodeAgentsList, true);
    setHidden(opencodeAgentsMessage, false);
    opencodeAgentsMessage.textContent =
      projectFilter === ''
        ? 'No agents are unassigned.'
        : `No agents are assigned to “${projectFilter}”.`;
    return;
  }

  for (const agent of visibleAgents) {
    opencodeAgentsList.append(renderAgent(agent));
  }

  setHidden(opencodeAgentsMessage, true);
  setHidden(opencodeAgentsList, false);
}

async function loadOpenCodeAgents({ force = false } = {}) {
  if (agentsBusy) {
    if (force) pendingForce = true;
    return;
  }
  agentsBusy = true;
  opencodeAgentsRefresh.disabled = true;

  try {
    const response = await fetch(`/api/integrations/opencode/agents${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.error ?? `OpenCode agents request failed (HTTP ${response.status})`);
    }

    renderOpenCodeAgents(payload);
  } catch (error) {
    lastPayload = null;
    opencodeAgentsFilter.disabled = true;
    if (opencodeAgentsFilterDialog.open) opencodeAgentsFilterDialog.close();
    opencodeAgentsSummary.textContent = 'Not connected';
    setHidden(opencodeAgentsList, true);
    setHidden(opencodeAgentsMessage, false);
    opencodeAgentsMessage.textContent = error.message;
    console.error(error);
  } finally {
    agentsBusy = false;
    opencodeAgentsRefresh.disabled = false;
    if (pendingForce) {
      pendingForce = false;
      loadOpenCodeAgents({ force: true });
    }
  }
}

opencodeAgentsRefresh.addEventListener('click', () => loadOpenCodeAgents({ force: true }));
opencodeAgentsFilter.addEventListener('click', openFilterDialog);
opencodeAgentsFilterClose.addEventListener('click', () => opencodeAgentsFilterDialog.close());
opencodeAgentsFilterDialog.addEventListener('click', (event) => {
  if (event.target === opencodeAgentsFilterDialog) {
    opencodeAgentsFilterDialog.close();
  }
});

export function initOpenCodeAgents() {
  updateFilterButton();
  loadOpenCodeAgents();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadOpenCodeAgents();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadOpenCodeAgents();
    }
  }, OPENCODE_AGENTS_POLL_MS);
}
