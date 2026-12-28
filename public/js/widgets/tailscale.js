import { setHidden } from '../dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TAILSCALE_POLL_MS = 30_000;
const TAILSCALE_KEY_HINT =
  'Check TAILSCALE_API_KEY in your .env — the API key may have expired.';

const tailscaleSummary = document.getElementById('tailscale-summary');
const tailscaleMessage = document.getElementById('tailscale-message');
const tailscaleGraph = document.getElementById('tailscale-graph');
const tailscaleGraphWrap = document.getElementById('tailscale-graph-wrap');
const tailscaleRefresh = document.getElementById('tailscale-refresh');
const renameDialog = document.getElementById('rename-dialog');
const renameForm = document.getElementById('rename-form');
const renameSubtitle = document.getElementById('rename-dialog-subtitle');
const renameInput = document.getElementById('rename-input');
const renameError = document.getElementById('rename-error');
const renameClose = document.getElementById('rename-close');
const renameCancel = document.getElementById('rename-cancel');
const renameSubmit = document.getElementById('rename-submit');

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

function osLabel(os) {
  const labels = {
    macOS: 'MAC',
    windows: 'WIN',
    linux: 'LNX',
    iOS: 'iOS',
    android: 'AND',
    freebsd: 'BSD',
  };
  return labels[os] ?? String(os ?? 'unknown').slice(0, 3).toUpperCase();
}

function deviceDisplayName(device) {
  return device.machineName || device.hostname;
}

function createRenameControl(device, x, top) {
  const displayName = deviceDisplayName(device);
  const control = svgElement('g', {
    class: 'node-rename',
    role: 'button',
    tabindex: '0',
    'aria-label': `Rename ${displayName}`,
  });

  const title = svgElement('title');
  title.textContent = 'Rename device';
  control.append(title);

  control.append(
    svgElement('rect', {
      x: x - 24,
      y: top,
      width: 48,
      height: 16,
      rx: 8,
      class: 'node-rename-bg',
    }),
  );

  const text = svgElement('text', {
    x,
    y: top + 11,
    class: 'node-rename-text',
    'text-anchor': 'middle',
  });
  text.textContent = 'Rename';
  control.append(text);

  const open = () => openRenameDialog(device);
  control.addEventListener('click', open);
  control.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open();
    }
  });

  return control;
}

function renderTailscaleRadialGraph(devices) {
  tailscaleGraph.replaceChildren();
  tailscaleGraph.setAttribute('viewBox', '0 0 600 540');

  const width = 600;
  const height = 540;
  const cx = width / 2;
  const cy = height / 2;
  const count = devices.length;
  const radius = count <= 1 ? 115 : count <= 6 ? 150 : 168;

  tailscaleGraph.append(svgElement('circle', { cx, cy, r: radius, class: 'graph-orbit' }));

  const positions = devices.map((device, index) => {
    const angle = (index / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      device,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  });

  for (const { device, x, y } of positions) {
    const dx = x - cx;
    const dy = y - cy;
    const distance = Math.hypot(dx, dy) || 1;
    tailscaleGraph.append(
      svgElement('line', {
        x1: cx + (dx / distance) * 40,
        y1: cy + (dy / distance) * 40,
        x2: x - (dx / distance) * 25,
        y2: y - (dy / distance) * 25,
        class: device.online ? 'graph-link' : 'graph-link is-offline',
      }),
    );
  }

  const hub = svgElement('g', { class: 'graph-hub' });
  hub.append(svgElement('circle', { cx, cy, r: 34, class: 'hub-circle' }));
  const hubLabel = svgElement('text', {
    x: cx,
    y: cy + 3.5,
    class: 'hub-label',
    'text-anchor': 'middle',
  });
  hubLabel.textContent = 'TAILNET';
  hub.append(hubLabel);
  tailscaleGraph.append(hub);

  for (const { device, x, y } of positions) {
    const group = svgElement('g', { class: device.online ? 'graph-node' : 'graph-node is-offline' });
    const displayName = deviceDisplayName(device);

    const title = svgElement('title');
    title.textContent = deviceTooltip(device);
    group.append(title);

    group.append(svgElement('circle', { cx: x, cy: y, r: 23, class: 'node-circle' }));

    const osText = svgElement('text', {
      x,
      y: y + 3.5,
      class: 'node-os',
      'text-anchor': 'middle',
    });
    osText.textContent = osLabel(device.os);
    group.append(osText);

    const below = y >= cy;
    const label = svgElement('text', {
      x,
      y: below ? y + 44 : y - 51,
      class: 'node-label',
      'text-anchor': 'middle',
    });
    label.textContent = displayName;
    group.append(label);

    group.append(createRenameControl(device, x, below ? y + 51 : y - 45));

    if (device.ipv4) {
      const ip = svgElement('text', {
        x,
        y: below ? y + 81 : y - 66,
        class: 'node-ip',
        'text-anchor': 'middle',
      });
      ip.textContent = device.ipv4;
      group.append(ip);
    }

    tailscaleGraph.append(group);
  }
}

let lastTailscaleDevices = null;

function deviceTooltip(device) {
  return [
    `${deviceDisplayName(device)} (${device.os})`,
    device.online ? 'Online' : 'Offline',
    device.ipv4,
    device.lastSeen ? `last seen ${new Date(device.lastSeen).toLocaleString()}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Compact two-column layout for narrow phone screens where the radial graph would be unreadable.
function renderTailscaleCompactGraph(devices) {
  const width = 300;
  const columns = devices.length > 1 ? 2 : 1;
  const columnX = columns === 1 ? [width / 2] : [78, 222];
  const hub = { x: width / 2, y: 42, r: 30 };
  const firstRowY = 114;
  const rowHeight = 96;
  const rows = Math.ceil(devices.length / columns);
  const height = firstRowY + (rows - 1) * rowHeight + 78;
  tailscaleGraph.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const positions = devices.map((device, index) => {
    const isLoneLast = columns === 2 && index === devices.length - 1 && devices.length % 2 === 1;
    return {
      device,
      x: isLoneLast ? width / 2 : columnX[index % columns],
      y: firstRowY + Math.floor(index / columns) * rowHeight,
    };
  });

  for (const { device, x, y } of positions) {
    const dx = x - hub.x;
    const dy = y - hub.y;
    const distance = Math.hypot(dx, dy) || 1;
    tailscaleGraph.append(
      svgElement('line', {
        x1: hub.x + (dx / distance) * (hub.r + 2),
        y1: hub.y + (dy / distance) * (hub.r + 2),
        x2: x - (dx / distance) * 19,
        y2: y - (dy / distance) * 19,
        class: device.online ? 'graph-link' : 'graph-link is-offline',
      }),
    );
  }

  const hubGroup = svgElement('g', { class: 'graph-hub' });
  hubGroup.append(svgElement('circle', { cx: hub.x, cy: hub.y, r: hub.r, class: 'hub-circle' }));
  const hubLabel = svgElement('text', {
    x: hub.x,
    y: hub.y + 3.5,
    class: 'hub-label',
    'text-anchor': 'middle',
  });
  hubLabel.textContent = 'TAILNET';
  hubGroup.append(hubLabel);
  tailscaleGraph.append(hubGroup);

  for (const { device, x, y } of positions) {
    const group = svgElement('g', { class: device.online ? 'graph-node' : 'graph-node is-offline' });

    const title = svgElement('title');
    title.textContent = deviceTooltip(device);
    group.append(title);

    group.append(svgElement('circle', { cx: x, cy: y, r: 17, class: 'node-circle' }));

    const osText = svgElement('text', {
      x,
      y: y + 3,
      class: 'node-os compact',
      'text-anchor': 'middle',
    });
    osText.textContent = osLabel(device.os);
    group.append(osText);

    const label = svgElement('text', {
      x,
      y: y + 33,
      class: 'node-label compact',
      'text-anchor': 'middle',
    });
    label.textContent = deviceDisplayName(device);
    group.append(label);

    group.append(createRenameControl(device, x, y + 38));

    if (device.ipv4) {
      const ip = svgElement('text', {
        x,
        y: y + 67,
        class: 'node-ip compact',
        'text-anchor': 'middle',
      });
      ip.textContent = device.ipv4;
      group.append(ip);
    }

    tailscaleGraph.append(group);
  }
}

function renderTailscaleGraph(devices) {
  tailscaleGraph.replaceChildren();

  const availableWidth = tailscaleGraphWrap.clientWidth;
  const compact = availableWidth > 0 && availableWidth < 480;
  tailscaleGraph.classList.toggle('is-compact', compact);

  if (compact) {
    renderTailscaleCompactGraph(devices);
    return;
  }
  renderTailscaleRadialGraph(devices);
}

function renderTailscale({ summary, devices }) {
  const { total, online, offline } = summary;
  tailscaleSummary.textContent = `${total} device${total === 1 ? '' : 's'} · ${online} online · ${offline} offline`;
  lastTailscaleDevices = devices.length ? devices : null;

  if (!devices.length) {
    tailscaleGraph.replaceChildren();
    setHidden(tailscaleGraph, true);
    setHidden(tailscaleMessage, false);
    tailscaleMessage.textContent = 'No devices found in this tailnet yet.';
    return;
  }

  renderTailscaleGraph(devices);
  setHidden(tailscaleMessage, true);
  setHidden(tailscaleGraph, false);
}

let tailscaleBusy = false;
let tailscalePendingForce = false;

async function loadTailscale({ force = false } = {}) {
  if (tailscaleBusy) {
    if (force) tailscalePendingForce = true;
    return;
  }
  tailscaleBusy = true;
  tailscaleRefresh.disabled = true;
  let showKeyHint = false;

  try {
    const response = await fetch(`/api/integrations/tailscale${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 503) {
        throw new Error(
          'Add TAILSCALE_API_KEY to your .env file to connect this dashboard to your tailnet.',
        );
      }
      showKeyHint = true;
      throw new Error(payload.error ?? `Tailscale request failed (HTTP ${response.status})`);
    }

    renderTailscale(payload);
  } catch (error) {
    tailscaleSummary.textContent = 'Not connected';
    lastTailscaleDevices = null;
    tailscaleGraph.replaceChildren();
    setHidden(tailscaleGraph, true);
    setHidden(tailscaleMessage, false);
    if (showKeyHint) {
      const message = /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
      tailscaleMessage.textContent = `${message} ${TAILSCALE_KEY_HINT}`;
    } else {
      tailscaleMessage.textContent = error.message;
    }
  } finally {
    tailscaleBusy = false;
    tailscaleRefresh.disabled = false;
    if (tailscalePendingForce) {
      tailscalePendingForce = false;
      loadTailscale({ force: true });
    }
  }
}

tailscaleRefresh.addEventListener('click', () => loadTailscale({ force: true }));

let renamingDevice = null;

function openRenameDialog(device) {
  renamingDevice = device;
  const displayName = deviceDisplayName(device);
  renameSubtitle.textContent = `Current name: ${displayName}`;
  renameInput.value = displayName;
  renameError.textContent = '';
  setHidden(renameError, true);
  renameSubmit.disabled = false;
  renameDialog.showModal();
  renameInput.focus();
  renameInput.select();
}

function closeRenameDialog() {
  if (renameDialog.open) renameDialog.close();
  renamingDevice = null;
}

renameClose.addEventListener('click', closeRenameDialog);
renameCancel.addEventListener('click', closeRenameDialog);

renameDialog.addEventListener('click', (event) => {
  if (event.target === renameDialog) {
    closeRenameDialog();
  }
});

renameDialog.addEventListener('close', () => {
  renamingDevice = null;
});

renameForm.addEventListener('input', () => setHidden(renameError, true));

renameForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!renamingDevice) {
    closeRenameDialog();
    return;
  }

  const newName = renameInput.value.trim();
  if (!newName) {
    renameError.textContent = 'Enter a device name.';
    setHidden(renameError, false);
    return;
  }

  const deviceId = renamingDevice.nodeId || renamingDevice.id;
  renameSubmit.disabled = true;
  setHidden(renameError, true);

  try {
    const response = await fetch(
      `/api/integrations/tailscale/devices/${encodeURIComponent(deviceId)}/name`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      },
    );
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.error ?? `Could not rename device (HTTP ${response.status})`);
    }

    closeRenameDialog();
    await loadTailscale({ force: true });
  } catch (error) {
    renameError.textContent = error.message;
    setHidden(renameError, false);
  } finally {
    renameSubmit.disabled = false;
  }
});

let tailscaleResizeTimer = null;
window.addEventListener('resize', () => {
  if (!lastTailscaleDevices) return;
  clearTimeout(tailscaleResizeTimer);
  tailscaleResizeTimer = setTimeout(() => {
    renderTailscaleGraph(lastTailscaleDevices);
  }, 120);
});

export function initTailscale() {
  loadTailscale();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      loadTailscale();
    }
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      loadTailscale();
    }
  }, TAILSCALE_POLL_MS);
}
