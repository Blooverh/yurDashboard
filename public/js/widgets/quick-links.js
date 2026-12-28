import { setHidden } from '../dom.js';

const listEl = document.getElementById('quick-links');
const messageEl = document.getElementById('quick-links-message');
const dialog = document.getElementById('quick-link-dialog');
const form = document.getElementById('quick-link-form');
const urlInput = document.getElementById('quick-link-url');
const errorEl = document.getElementById('quick-link-error');
const closeButton = document.getElementById('quick-link-close');
const cancelButton = document.getElementById('quick-link-cancel');
const submitButton = document.getElementById('quick-link-submit');

let busy = false;

function createFallbackLetter(name) {
  const first = Array.from(name ?? '')[0];
  return (first ?? '?').toUpperCase();
}

function createLogo(link) {
  const logo = document.createElement('span');
  logo.className = 'quick-link-logo';

  const fallback = document.createElement('span');
  fallback.className = 'quick-link-fallback';
  fallback.setAttribute('aria-hidden', 'true');
  fallback.textContent = createFallbackLetter(link.name);
  logo.append(fallback);

  const icon = document.createElement('img');
  icon.className = 'quick-link-icon';
  icon.alt = '';
  icon.loading = 'lazy';
  icon.decoding = 'async';
  icon.addEventListener('load', () => logo.classList.add('has-icon'));
  icon.addEventListener('error', () => icon.remove());
  icon.src = `/api/quick-links/icon?url=${encodeURIComponent(link.url)}`;
  logo.append(icon);

  return logo;
}

function createAddTile() {
  const item = document.createElement('li');
  item.className = 'quick-link-add-item';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quick-link-add';
  button.setAttribute('aria-label', 'Add quick link');
  button.addEventListener('click', openDialog);

  const plus = document.createElement('span');
  plus.className = 'quick-link-add-plus';
  plus.setAttribute('aria-hidden', 'true');
  plus.textContent = '+';

  const label = document.createElement('span');
  label.className = 'quick-link-add-label';
  label.textContent = 'Add link';

  button.append(plus, label);
  item.append(button);
  return item;
}

function createLinkItem(link) {
  const item = document.createElement('li');
  item.className = 'quick-link-item';

  const anchor = document.createElement('a');
  anchor.className = 'quick-link';
  anchor.href = link.url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.title = `${link.name} — ${link.url}`;
  anchor.setAttribute('aria-label', link.name);

  anchor.append(createLogo(link));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'quick-link-remove';
  remove.textContent = '×';
  remove.title = `Remove ${link.name}`;
  remove.setAttribute('aria-label', `Remove ${link.name}`);
  remove.addEventListener('click', () => removeLink(link, remove));

  item.append(anchor, remove);
  return item;
}

function renderQuickLinks(links) {
  listEl.replaceChildren();
  listEl.classList.toggle('is-empty', !links.length);
  for (const link of links) {
    listEl.append(createLinkItem(link));
  }
  listEl.append(createAddTile());

  messageEl.classList.remove('is-error');
  setHidden(messageEl, true);
  setHidden(listEl, false);
}

async function loadQuickLinks() {
  if (busy) return;
  busy = true;

  try {
    const response = await fetch('/api/quick-links');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    renderQuickLinks(Array.isArray(payload.links) ? payload.links : []);
  } catch (error) {
    setHidden(listEl, true);
    messageEl.textContent = 'Could not load quick links.';
    messageEl.classList.add('is-error');
    setHidden(messageEl, false);
    console.error(error);
  } finally {
    busy = false;
  }
}

async function removeLink(link, button) {
  button.disabled = true;
  try {
    const response = await fetch('/api/quick-links', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: link.url }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not remove link (HTTP ${response.status})`);
    }
    if (Array.isArray(payload.links)) {
      renderQuickLinks(payload.links);
    } else {
      await loadQuickLinks();
    }
  } catch (error) {
    button.disabled = false;
    messageEl.textContent = error.message;
    messageEl.classList.add('is-error');
    setHidden(messageEl, false);
    console.error(error);
  }
}

function openDialog() {
  form.reset();
  errorEl.textContent = '';
  setHidden(errorEl, true);
  submitButton.disabled = false;
  dialog.showModal();
  urlInput.focus();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

closeButton.addEventListener('click', closeDialog);
cancelButton.addEventListener('click', closeDialog);

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeDialog();
});

form.addEventListener('input', () => setHidden(errorEl, true));

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const url = urlInput.value.trim();
  if (!url) {
    errorEl.textContent = 'Enter a URL.';
    setHidden(errorEl, false);
    return;
  }

  submitButton.disabled = true;
  setHidden(errorEl, true);

  try {
    const response = await fetch('/api/quick-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not add link (HTTP ${response.status})`);
    }

    if (Array.isArray(payload.links)) {
      renderQuickLinks(payload.links);
    } else {
      await loadQuickLinks();
    }
    closeDialog();
  } catch (error) {
    errorEl.textContent = error.message;
    setHidden(errorEl, false);
  } finally {
    submitButton.disabled = false;
  }
});

export function initQuickLinks() {
  loadQuickLinks();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadQuickLinks();
    }
  });
}
