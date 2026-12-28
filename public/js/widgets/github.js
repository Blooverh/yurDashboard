import { setHidden } from '../dom.js';

const POLL_MS = 300_000;
const KEY_HINT =
  'Check GITHUB_API_KEY in your .env — the token may have expired or lack repository access.';

const summaryEl = document.getElementById('github-summary');
const messageEl = document.getElementById('github-message');
const listEl = document.getElementById('github-repos');
const orderErrorEl = document.getElementById('github-order-error');
const refreshButton = document.getElementById('github-refresh');
const addButton = document.getElementById('github-add');
const repoDialog = document.getElementById('github-repo-dialog');
const repoForm = document.getElementById('github-repo-form');
const repoInput = document.getElementById('github-repo-input');
const repoError = document.getElementById('github-repo-error');
const repoClose = document.getElementById('github-repo-close');
const repoCancel = document.getElementById('github-repo-cancel');
const repoSubmit = document.getElementById('github-repo-submit');

function formatNumber(value) {
  return Number(value ?? 0).toLocaleString();
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

function createStat(label, value) {
  const stat = document.createElement('div');
  stat.className = 'github-stat';

  const valueEl = document.createElement('span');
  valueEl.className = 'github-stat-value';
  valueEl.textContent = value;

  const labelEl = document.createElement('span');
  labelEl.className = 'github-stat-label';
  labelEl.textContent = label;

  stat.append(valueEl, labelEl);
  return stat;
}

function createRepoDragHandle(repo, item) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'github-repo-drag-handle';
  handle.title = 'Drag to reorder — or use arrow keys';
  handle.setAttribute(
    'aria-label',
    `Reorder ${repo.fullName || repo.repo}. Drag, or use arrow keys to move.`,
  );
  handle.innerHTML =
    '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">' +
    '<circle cx="4" cy="3" r="1.4"/><circle cx="10" cy="3" r="1.4"/>' +
    '<circle cx="4" cy="7" r="1.4"/><circle cx="10" cy="7" r="1.4"/>' +
    '<circle cx="4" cy="11" r="1.4"/><circle cx="10" cy="11" r="1.4"/>' +
    '</svg>';
  handle.addEventListener('pointerdown', (event) => startRepoDrag(event, item, handle));
  handle.addEventListener('keydown', (event) => handleRepoReorderKey(event, item, handle));
  return handle;
}

function createRepoCard(repo) {
  const item = document.createElement('li');
  item.className = 'github-repo';
  item.dataset.repo = repo.repo;

  const header = document.createElement('div');
  header.className = 'github-repo-header';

  const dragHandle = createRepoDragHandle(repo, item);

  const titleGroup = document.createElement('div');
  titleGroup.className = 'github-repo-title-group';

  const name = document.createElement('a');
  name.className = 'github-repo-name';
  name.href = repo.url || `https://github.com/${repo.repo}`;
  name.target = '_blank';
  name.rel = 'noopener noreferrer';
  name.textContent = repo.fullName || repo.repo;
  titleGroup.append(name);

  if (!repo.error) {
    const flag = document.createElement('span');
    flag.className = 'github-repo-flag';
    flag.textContent = [repo.private ? 'Private' : 'Public', repo.archived ? 'Archived' : null]
      .filter(Boolean)
      .join(' · ');
    titleGroup.append(flag);
  }

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'github-repo-remove';
  remove.textContent = '×';
  remove.title = `Stop tracking ${repo.repo}`;
  remove.setAttribute('aria-label', `Stop tracking ${repo.repo}`);
  remove.addEventListener('click', () => removeRepo(repo.repo, item, remove));

  header.append(dragHandle, titleGroup, remove);
  item.append(header);

  if (repo.error) {
    const errorEl = document.createElement('p');
    errorEl.className = 'github-repo-error';
    errorEl.textContent = repo.error;
    item.append(errorEl);
    return item;
  }

  if (repo.description) {
    const description = document.createElement('p');
    description.className = 'github-repo-desc';
    description.textContent = repo.description;
    item.append(description);
  }

  const stats = document.createElement('div');
  stats.className = 'github-repo-stats';
  stats.append(
    createStat('Stars', formatNumber(repo.stars)),
    createStat('Forks', formatNumber(repo.forks)),
    createStat('Open issues', formatNumber(repo.openIssues)),
    createStat(
      'Open PRs',
      repo.openPullRequests === null || repo.openPullRequests === undefined
        ? '—'
        : formatNumber(repo.openPullRequests),
    ),
  );

  if (repo.language) {
    const language = document.createElement('span');
    language.className = 'github-repo-language';
    language.textContent = repo.language;
    stats.append(language);
  }
  item.append(stats);

  const activity = document.createElement('div');
  activity.className = 'github-repo-activity';

  if (repo.latestRelease) {
    const release = document.createElement('div');
    release.className = 'github-release';

    const label = document.createElement('span');
    label.className = 'github-activity-label';
    label.textContent = 'Latest release';

    const releaseName = document.createElement('a');
    releaseName.className = 'github-release-name';
    releaseName.href = repo.latestRelease.url || repo.url;
    releaseName.target = '_blank';
    releaseName.rel = 'noopener noreferrer';
    releaseName.textContent = repo.latestRelease.name || repo.latestRelease.tag;

    release.append(label, releaseName);

    const published = formatDate(repo.latestRelease.publishedAt);
    if (published) {
      const date = document.createElement('span');
      date.className = 'github-activity-date';
      date.textContent = published;
      release.append(date);
    }
    activity.append(release);
  }

  if (Array.isArray(repo.commits) && repo.commits.length) {
    const commitsBlock = document.createElement('div');
    commitsBlock.className = 'github-commits-block';

    const label = document.createElement('span');
    label.className = 'github-activity-label';
    label.textContent = 'Recent commits';
    commitsBlock.append(label);

    const list = document.createElement('ul');
    list.className = 'github-commits';
    for (const commit of repo.commits) {
      const li = document.createElement('li');
      li.className = 'github-commit';

      const sha = document.createElement('span');
      sha.className = 'github-commit-sha';
      sha.textContent = commit.sha;

      const message = document.createElement('a');
      message.className = 'github-commit-message';
      message.href = commit.url || repo.url;
      message.target = '_blank';
      message.rel = 'noopener noreferrer';
      message.textContent = commit.message || '(no commit message)';

      li.append(sha, message);

      const date = formatDate(commit.date);
      if (date) {
        const dateEl = document.createElement('span');
        dateEl.className = 'github-commit-date';
        dateEl.textContent = date;
        li.append(dateEl);
      }
      list.append(li);
    }
    commitsBlock.append(list);
    activity.append(commitsBlock);
  }

  const pushed = formatDate(repo.pushedAt);
  if (pushed) {
    const pushedEl = document.createElement('p');
    pushedEl.className = 'github-pushed';
    pushedEl.textContent = `Last push ${pushed}`;
    activity.append(pushedEl);
  }

  if (activity.childElementCount) item.append(activity);
  return item;
}

function renderGitHubRepos(payload) {
  const repos = Array.isArray(payload.repos) ? payload.repos : [];

  if (!repos.length) {
    summaryEl.textContent = 'No repos tracked yet';
    listEl.replaceChildren();
    setHidden(listEl, true);
    setHidden(messageEl, false);
    messageEl.textContent =
      'No GitHub repositories tracked yet. Use “Add repo” to start tracking one.';
    return;
  }

  const summary = payload.summary ?? {};
  const total = summary.total ?? repos.length;
  const parts = [`${total} repo${total === 1 ? '' : 's'}`];
  if (typeof summary.stars === 'number') {
    parts.push(`${formatNumber(summary.stars)} star${summary.stars === 1 ? '' : 's'}`);
  }
  if (summary.failed) {
    parts.push(`${summary.failed} failed`);
  }
  summaryEl.textContent = parts.join(' · ');

  listEl.replaceChildren();
  for (const repo of repos) {
    listEl.append(createRepoCard(repo));
  }
  setHidden(messageEl, true);
  setHidden(listEl, false);
}

let busy = false;
let pendingRefresh = false;
let pendingForce = false;
let orderSaving = false;
let drag = null;

function currentRepoOrder() {
  return [...listEl.querySelectorAll('.github-repo')]
    .map((item) => item.dataset.repo)
    .filter(Boolean);
}

function flushPendingRefresh() {
  if (drag || orderSaving || busy || !pendingRefresh) return;
  const forceNext = pendingForce;
  pendingRefresh = false;
  pendingForce = false;
  loadGitHubRepos({ force: forceNext });
}

async function loadGitHubRepos({ force = false } = {}) {
  if (drag || orderSaving || busy) {
    pendingRefresh = true;
    if (force) pendingForce = true;
    return;
  }
  busy = true;
  pendingRefresh = false;
  pendingForce = false;
  refreshButton.disabled = true;
  let showKeyHint = false;

  try {
    const response = await fetch(`/api/integrations/github${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 503) {
        throw new Error('Add GITHUB_API_KEY to your .env file to track GitHub repositories.');
      }
      showKeyHint = true;
      throw new Error(payload.error ?? `GitHub request failed (HTTP ${response.status})`);
    }

    if (drag || orderSaving) {
      pendingRefresh = true;
    } else {
      renderGitHubRepos(payload);
    }
  } catch (error) {
    if (drag || orderSaving) {
      pendingRefresh = true;
    } else {
      summaryEl.textContent = 'Not connected';
      listEl.replaceChildren();
      setHidden(listEl, true);
      setHidden(messageEl, false);
      if (showKeyHint) {
        const message = /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
        messageEl.textContent = `${message} ${KEY_HINT}`;
      } else {
        messageEl.textContent = error.message;
      }
    }
  } finally {
    busy = false;
    refreshButton.disabled = false;
    flushPendingRefresh();
  }
}

async function saveRepoOrder(repos) {
  orderSaving = true;
  try {
    const response = await fetch('/api/github-repos/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repos }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not save repo order (HTTP ${response.status})`);
    }
    orderErrorEl.textContent = '';
    setHidden(orderErrorEl, true);
  } catch (error) {
    orderErrorEl.textContent = error.message;
    setHidden(orderErrorEl, false);
    console.error(error);
    orderSaving = false;
    await loadGitHubRepos();
    return;
  }
  orderSaving = false;
  flushPendingRefresh();
}

function updateRepoDropPosition(clientY) {
  if (!drag) return;
  const { item, placeholder } = drag;
  const siblings = [...listEl.children].filter(
    (child) => child !== item && child !== placeholder,
  );
  if (!siblings.length) return;

  let before = null;
  for (const sibling of siblings) {
    const rect = sibling.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      before = sibling;
      break;
    }
  }

  if (before) {
    if (placeholder.nextElementSibling !== before) before.before(placeholder);
  } else if (placeholder !== listEl.lastElementChild) {
    listEl.append(placeholder);
  }
}

function startRepoDrag(event, item, handle) {
  if (drag || orderSaving) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (event.isPrimary === false) return;
  event.preventDefault();

  const originalOrder = [...listEl.children];
  const originalOrderIds = currentRepoOrder();
  const rect = item.getBoundingClientRect();

  const placeholder = document.createElement('li');
  placeholder.className = 'github-repo-placeholder';
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.style.height = `${rect.height}px`;
  item.before(placeholder);

  item.classList.add('is-dragging');
  item.style.position = 'fixed';
  item.style.left = `${rect.left}px`;
  item.style.top = `${rect.top}px`;
  item.style.width = `${rect.width}px`;
  item.style.height = `${rect.height}px`;
  item.style.margin = '0';
  item.style.transform = 'translate3d(0, 0, 0)';
  document.body.classList.add('is-reordering-repos');
  setHidden(orderErrorEl, true);

  drag = {
    item,
    handle,
    placeholder,
    originalOrder,
    originalOrderIds,
    pointerId: event.pointerId,
    startY: event.clientY,
  };

  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    // Window listeners still receive pointer events.
  }

  window.addEventListener('pointermove', onRepoPointerMove);
  window.addEventListener('pointerup', onRepoPointerUp);
  window.addEventListener('pointercancel', onRepoPointerCancel);
  window.addEventListener('keydown', onRepoPointerKeydown, true);
}

function onRepoPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const deltaY = event.clientY - drag.startY;
  drag.item.style.transform = `translate3d(0, ${deltaY}px, 0)`;

  const listRect = listEl.getBoundingClientRect();
  const edge = 44;
  if (event.clientY < listRect.top + edge) listEl.scrollTop -= 14;
  else if (event.clientY > listRect.bottom - edge) listEl.scrollTop += 14;

  updateRepoDropPosition(event.clientY);
}

function finishRepoDrag({ restore = false } = {}) {
  if (!drag) return;
  const { item, handle, placeholder, originalOrder, originalOrderIds, pointerId } = drag;

  window.removeEventListener('pointermove', onRepoPointerMove);
  window.removeEventListener('pointerup', onRepoPointerUp);
  window.removeEventListener('pointercancel', onRepoPointerCancel);
  window.removeEventListener('keydown', onRepoPointerKeydown, true);
  try {
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
  } catch {
    // Ignore pointer capture cleanup failures.
  }
  document.body.classList.remove('is-reordering-repos');

  item.classList.remove('is-dragging');
  for (const prop of ['position', 'left', 'top', 'width', 'height', 'margin', 'transform']) {
    item.style.removeProperty(prop);
  }

  drag = null;

  if (restore) {
    placeholder.remove();
    listEl.replaceChildren(...originalOrder);
    handle.focus({ preventScroll: true });
    flushPendingRefresh();
    return;
  }

  placeholder.replaceWith(item);
  const order = currentRepoOrder();
  const changed =
    order.length !== originalOrderIds.length ||
    order.some((repo, index) => repo !== originalOrderIds[index]);
  handle.focus({ preventScroll: true });
  if (changed) {
    saveRepoOrder(order);
  } else {
    flushPendingRefresh();
  }
}

function onRepoPointerUp(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  finishRepoDrag();
}

function onRepoPointerCancel(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  finishRepoDrag({ restore: true });
}

function onRepoPointerKeydown(event) {
  if (!drag || event.key !== 'Escape') return;
  event.preventDefault();
  finishRepoDrag({ restore: true });
}

function handleRepoReorderKey(event, item, handle) {
  if (drag || orderSaving) return;
  const items = [...listEl.querySelectorAll('.github-repo')];
  const index = items.indexOf(item);
  if (index === -1) return;

  let targetIndex = null;
  if (event.key === 'ArrowUp') targetIndex = index - 1;
  else if (event.key === 'ArrowDown') targetIndex = index + 1;
  else if (event.key === 'Home') targetIndex = 0;
  else if (event.key === 'End') targetIndex = items.length - 1;
  if (targetIndex === null) return;

  event.preventDefault();
  const clamped = Math.max(0, Math.min(items.length - 1, targetIndex));
  if (clamped === index) return;

  const previousOrder = currentRepoOrder();
  if (clamped < index) items[clamped].before(item);
  else items[clamped].after(item);

  const order = currentRepoOrder();
  if (order.some((repo, position) => repo !== previousOrder[position])) {
    setHidden(orderErrorEl, true);
    saveRepoOrder(order);
  }
  handle.focus({ preventScroll: true });
}

async function removeRepo(repo, item, button) {
  const [owner, name] = repo.split('/');
  button.disabled = true;

  try {
    const response = await fetch(
      `/api/github-repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
      { method: 'DELETE' },
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error ?? `Could not remove repo (HTTP ${response.status})`);
    }
    await loadGitHubRepos();
  } catch (error) {
    button.disabled = false;
    let errorEl = item.querySelector('.github-repo-error');
    if (!errorEl) {
      errorEl = document.createElement('p');
      errorEl.className = 'github-repo-error';
      item.append(errorEl);
    }
    errorEl.textContent = error.message;
  }
}

function openAddDialog() {
  repoForm.reset();
  repoError.textContent = '';
  setHidden(repoError, true);
  repoSubmit.disabled = false;
  repoDialog.showModal();
  repoInput.focus();
}

function closeAddDialog() {
  if (repoDialog.open) repoDialog.close();
}

refreshButton.addEventListener('click', () => loadGitHubRepos({ force: true }));
addButton.addEventListener('click', openAddDialog);
repoClose.addEventListener('click', closeAddDialog);
repoCancel.addEventListener('click', closeAddDialog);

repoDialog.addEventListener('click', (event) => {
  if (event.target === repoDialog) {
    closeAddDialog();
  }
});

repoForm.addEventListener('input', () => setHidden(repoError, true));

repoForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const repo = repoInput.value.trim();
  if (!repo) {
    repoError.textContent = 'Enter a repository as owner/repo or a GitHub URL.';
    setHidden(repoError, false);
    return;
  }

  repoSubmit.disabled = true;
  setHidden(repoError, true);

  try {
    const response = await fetch('/api/github-repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo }),
    });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.error ?? `Could not add repository (HTTP ${response.status})`);
    }

    closeAddDialog();
    await loadGitHubRepos();
  } catch (error) {
    repoError.textContent = error.message;
    setHidden(repoError, false);
  } finally {
    repoSubmit.disabled = false;
  }
});

export function initGitHub() {
  loadGitHubRepos();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadGitHubRepos();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadGitHubRepos();
    }
  }, POLL_MS);
}
