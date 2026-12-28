import { setHidden } from '../dom.js';
import { onLive } from '../live.js';

const STATUS_LABELS = {
  active: 'Active',
  planned: 'Planned',
  'needs-config': 'Needs key',
};

const integrationList = document.getElementById('integrations');
const integrationsError = document.getElementById('integrations-error');
const addButton = document.getElementById('integrations-add');
const dialog = document.getElementById('integration-dialog');
const form = document.getElementById('integration-form');
const nameInput = document.getElementById('integration-name');
const descriptionInput = document.getElementById('integration-description');
const statusSelect = document.getElementById('integration-status');
const hiddenSection = document.getElementById('integration-hidden-section');
const hiddenList = document.getElementById('integration-hidden-list');
const errorEl = document.getElementById('integration-error');
const closeButton = document.getElementById('integration-close');
const cancelButton = document.getElementById('integration-cancel');
const submitButton = document.getElementById('integration-submit');

let hiddenIntegrations = [];

function renderIntegrations(integrations) {
  integrationList.replaceChildren();

  if (!integrations.length) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'No integrations to show. Use “Add integration” to add one.';
    integrationList.append(empty);
    return;
  }

  for (const integration of integrations) {
    const item = document.createElement('li');
    item.className = 'integration-card';

    const header = document.createElement('div');
    header.className = 'integration-card-header';

    const title = document.createElement('h3');
    title.textContent = integration.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'integration-remove';
    remove.textContent = '×';
    remove.title = `Remove ${integration.name}`;
    remove.setAttribute('aria-label', `Remove ${integration.name}`);
    remove.addEventListener('click', () => removeIntegration(integration, remove));

    header.append(title, remove);

    const description = document.createElement('p');
    description.textContent = integration.description ?? '';

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.dataset.status = integration.status;
    badge.textContent = STATUS_LABELS[integration.status] ?? integration.status;

    item.append(header, description, badge);
    integrationList.append(item);
  }
}

function renderHiddenIntegrations(hidden) {
  hiddenIntegrations = Array.isArray(hidden) ? hidden : [];
  hiddenList.replaceChildren();

  if (!hiddenIntegrations.length) {
    setHidden(hiddenSection, true);
    return;
  }

  for (const integration of hiddenIntegrations) {
    const item = document.createElement('li');
    item.className = 'integration-hidden-item';

    const name = document.createElement('span');
    name.textContent = integration.name;

    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 'refresh-button integration-restore';
    restore.textContent = 'Restore';
    restore.setAttribute('aria-label', `Restore ${integration.name}`);
    restore.addEventListener('click', () => restoreIntegration(integration, restore));

    item.append(name, restore);
    hiddenList.append(item);
  }
  setHidden(hiddenSection, false);
}

function applyPayload(payload) {
  if (Array.isArray(payload.integrations)) {
    renderIntegrations(payload.integrations);
  }
  if (Array.isArray(payload.hidden)) {
    renderHiddenIntegrations(payload.hidden);
  }
}

async function loadIntegrations() {
  try {
    const response = await fetch('/api/integrations');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    applyPayload(payload);
    setHidden(integrationsError, true);
  } catch (error) {
    integrationList.replaceChildren();
    const item = document.createElement('li');
    item.className = 'muted';
    item.textContent = 'Could not load integrations.';
    integrationList.append(item);
    console.error(error);
  }
}

async function removeIntegration(integration, button) {
  button.disabled = true;
  try {
    const response = await fetch(`/api/integrations/${encodeURIComponent(integration.id)}`, {
      method: 'DELETE',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not remove integration (HTTP ${response.status})`);
    }
    applyPayload(payload);
    setHidden(integrationsError, true);
  } catch (error) {
    button.disabled = false;
    integrationsError.textContent = error.message;
    setHidden(integrationsError, false);
    console.error(error);
  }
}

async function restoreIntegration(integration, button) {
  button.disabled = true;
  try {
    const response = await fetch('/api/integrations/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: integration.id }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not restore integration (HTTP ${response.status})`);
    }
    applyPayload(payload);
    setHidden(errorEl, true);
  } catch (error) {
    button.disabled = false;
    errorEl.textContent = error.message;
    setHidden(errorEl, false);
  }
}

function openDialog() {
  form.reset();
  errorEl.textContent = '';
  setHidden(errorEl, true);
  submitButton.disabled = false;
  renderHiddenIntegrations(hiddenIntegrations);
  dialog.showModal();
  nameInput.focus();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

export function initIntegrations() {
  addButton.addEventListener('click', openDialog);
  closeButton.addEventListener('click', closeDialog);
  cancelButton.addEventListener('click', closeDialog);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog();
  });

  form.addEventListener('input', () => setHidden(errorEl, true));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = nameInput.value.trim();
    const description = descriptionInput.value.trim();
    const status = statusSelect.value;
    if (!name) {
      errorEl.textContent = 'Enter an integration name.';
      setHidden(errorEl, false);
      return;
    }

    submitButton.disabled = true;
    setHidden(errorEl, true);

    try {
      const response = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, status }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error ?? `Could not add integration (HTTP ${response.status})`);
      }
      applyPayload(payload);
      closeDialog();
    } catch (error) {
      errorEl.textContent = error.message;
      setHidden(errorEl, false);
    } finally {
      submitButton.disabled = false;
    }
  });

  // Refresh when the server pushes an integrations update.
  onLive('integrations', loadIntegrations);
  loadIntegrations();
}
