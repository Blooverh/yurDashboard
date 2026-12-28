import { setHidden } from '../dom.js';

const tailnetLinksList = document.getElementById('tailnet-links');
const tailnetLinksMessage = document.getElementById('tailnet-links-message');
const tailnetLinksSummary = document.getElementById('tailnet-links-summary');
const tailnetLinksRefresh = document.getElementById('tailnet-links-refresh');
const tailnetLinksAdd = document.getElementById('tailnet-links-add');
const tailnetLinkDialog = document.getElementById('tailnet-link-dialog');
const tailnetLinkForm = document.getElementById('tailnet-link-form');
const tailnetLinkName = document.getElementById('tailnet-link-name');
const tailnetLinkUrl = document.getElementById('tailnet-link-url');
const tailnetLinkDescription = document.getElementById('tailnet-link-description');
const tailnetLinkError = document.getElementById('tailnet-link-error');
const tailnetLinkClose = document.getElementById('tailnet-link-close');
const tailnetLinkCancel = document.getElementById('tailnet-link-cancel');
const tailnetLinkSubmit = document.getElementById('tailnet-link-submit');

function renderTailnetLinks(links) {
  tailnetLinksList.replaceChildren();

  if (!links.length) {
    tailnetLinksSummary.textContent = 'Projects and services on your tailnet';
    setHidden(tailnetLinksList, true);
    setHidden(tailnetLinksMessage, false);
    tailnetLinksMessage.textContent =
      'No tailnet URLs yet. Use “Add URL” to list a project or service on your tailnet.';
    return;
  }

  tailnetLinksSummary.textContent = `${links.length} link${links.length === 1 ? '' : 's'} on your tailnet`;

  for (const link of links) {
    const item = document.createElement('li');

    const anchor = document.createElement('a');
    anchor.className = 'tailnet-link';
    anchor.href = link.url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';

    const header = document.createElement('span');
    header.className = 'tailnet-link-header';

    const name = document.createElement('span');
    name.className = 'tailnet-link-name';
    name.textContent = link.name;

    const arrow = document.createElement('span');
    arrow.className = 'tailnet-link-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';

    header.append(name, arrow);
    anchor.append(header);

    if (link.description) {
      const description = document.createElement('span');
      description.className = 'tailnet-link-desc';
      description.textContent = link.description;
      anchor.append(description);
    }

    const url = document.createElement('span');
    url.className = 'tailnet-link-url';
    url.textContent = link.url;
    anchor.append(url);

    item.append(anchor);
    tailnetLinksList.append(item);
  }

  setHidden(tailnetLinksMessage, true);
  setHidden(tailnetLinksList, false);
}

let tailnetLinksBusy = false;

async function loadTailnetLinks() {
  if (tailnetLinksBusy) return;
  tailnetLinksBusy = true;
  tailnetLinksRefresh.disabled = true;

  try {
    const response = await fetch('/api/tailnet-links');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { links } = await response.json();
    renderTailnetLinks(links);
  } catch (error) {
    tailnetLinksSummary.textContent = 'Tailnet URLs';
    setHidden(tailnetLinksList, true);
    setHidden(tailnetLinksMessage, false);
    tailnetLinksMessage.textContent = 'Could not load tailnet URLs.';
    console.error(error);
  } finally {
    tailnetLinksBusy = false;
    tailnetLinksRefresh.disabled = false;
  }
}

tailnetLinksRefresh.addEventListener('click', loadTailnetLinks);

function openTailnetLinkDialog() {
  tailnetLinkForm.reset();
  setHidden(tailnetLinkError, true);
  tailnetLinkError.textContent = '';
  tailnetLinkDialog.showModal();
  tailnetLinkName.focus();
}

tailnetLinksAdd.addEventListener('click', openTailnetLinkDialog);
tailnetLinkClose.addEventListener('click', () => tailnetLinkDialog.close());
tailnetLinkCancel.addEventListener('click', () => tailnetLinkDialog.close());

tailnetLinkDialog.addEventListener('click', (event) => {
  if (event.target === tailnetLinkDialog) {
    tailnetLinkDialog.close();
  }
});

tailnetLinkForm.addEventListener('input', () => setHidden(tailnetLinkError, true));

tailnetLinkForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = tailnetLinkName.value.trim();
  const url = tailnetLinkUrl.value.trim();
  const description = tailnetLinkDescription.value.trim();

  if (!name || !url) {
    tailnetLinkError.textContent = 'Name and URL are required.';
    setHidden(tailnetLinkError, false);
    return;
  }

  tailnetLinkSubmit.disabled = true;
  setHidden(tailnetLinkError, true);

  try {
    const response = await fetch('/api/tailnet-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, url, description }),
    });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.error ?? `Could not add URL (HTTP ${response.status})`);
    }

    if (Array.isArray(payload.links)) {
      renderTailnetLinks(payload.links);
    } else {
      await loadTailnetLinks();
    }
    tailnetLinkDialog.close();
  } catch (error) {
    tailnetLinkError.textContent = error.message;
    setHidden(tailnetLinkError, false);
  } finally {
    tailnetLinkSubmit.disabled = false;
  }
});

export function initTailnetLinks() {
  loadTailnetLinks();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadTailnetLinks();
    }
  });
}
