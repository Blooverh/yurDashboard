import { onLive } from '../live.js';

const STATUS_LABELS = {
  active: 'Active',
  planned: 'Planned',
  'needs-config': 'Needs key',
};

const integrationList = document.getElementById('integrations');

function renderIntegrations(integrations) {
  integrationList.replaceChildren();

  for (const integration of integrations) {
    const item = document.createElement('li');
    item.className = 'integration-card';

    const title = document.createElement('h3');
    title.textContent = integration.name;

    const description = document.createElement('p');
    description.textContent = integration.description;

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.dataset.status = integration.status;
    badge.textContent = STATUS_LABELS[integration.status] ?? integration.status;

    item.append(title, description, badge);
    integrationList.append(item);
  }
}

async function loadIntegrations() {
  try {
    const response = await fetch('/api/integrations');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { integrations } = await response.json();
    renderIntegrations(integrations);
  } catch (error) {
    integrationList.replaceChildren();
    const item = document.createElement('li');
    item.className = 'muted';
    item.textContent = 'Could not load integrations.';
    integrationList.append(item);
    console.error(error);
  }
}

export function initIntegrations() {
  // Refresh when the server pushes an integrations update.
  onLive('integrations', loadIntegrations);
  loadIntegrations();
}
