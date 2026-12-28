// Drag-to-reorder for dashboard panels. Order is saved per browser in localStorage.

const WIDGET_ORDER_KEY = 'yurdashy.widgetOrder';
const AUTO_SCROLL_EDGE = 80;
const AUTO_SCROLL_SPEED = 16;

let main = null;
let drag = null;

function getPanels() {
  if (!main) return [];
  return [...main.children].filter(
    (child) =>
      child.classList.contains('panel') && !child.classList.contains('panel-drop-placeholder'),
  );
}

function loadSavedOrder() {
  try {
    const stored = JSON.parse(localStorage.getItem(WIDGET_ORDER_KEY) ?? 'null');
    if (Array.isArray(stored)) {
      return stored.filter((key) => typeof key === 'string');
    }
  } catch (error) {
    console.error('Could not load widget order', error);
  }
  return [];
}

function saveOrder() {
  try {
    const order = getPanels()
      .map((panel) => panel.dataset.widget)
      .filter(Boolean);
    localStorage.setItem(WIDGET_ORDER_KEY, JSON.stringify(order));
  } catch (error) {
    console.error('Could not save widget order', error);
  }
}

function applySavedOrder() {
  const saved = loadSavedOrder();
  if (!saved.length) return;

  const panels = getPanels();
  const panelsByKey = new Map();
  for (const panel of panels) {
    if (panel.dataset.widget) panelsByKey.set(panel.dataset.widget, panel);
  }

  const used = new Set();
  const ordered = [];
  for (const key of saved) {
    const panel = panelsByKey.get(key);
    if (!panel || used.has(panel)) continue;
    ordered.push(panel);
    used.add(panel);
  }
  // New widgets that are not in the saved order keep their markup order at the end.
  for (const panel of panels) {
    if (!used.has(panel)) ordered.push(panel);
  }

  if (panels.some((panel, index) => panel !== ordered[index])) {
    main.append(...ordered);
  }
}

function widgetTitle(panel) {
  const labelledBy = panel.getAttribute('aria-labelledby');
  const heading = labelledBy ? document.getElementById(labelledBy) : panel.querySelector('h2');
  return heading?.textContent?.trim() || panel.dataset.widget || 'widget';
}

function createDragHandle(panel) {
  const title = widgetTitle(panel);
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'panel-drag-handle';
  handle.title = 'Drag to reorder — or use arrow keys';
  handle.setAttribute('aria-label', `Reorder ${title}. Drag, or use arrow keys to move.`);
  handle.innerHTML =
    '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">' +
    '<circle cx="4" cy="3" r="1.4"/><circle cx="10" cy="3" r="1.4"/>' +
    '<circle cx="4" cy="7" r="1.4"/><circle cx="10" cy="7" r="1.4"/>' +
    '<circle cx="4" cy="11" r="1.4"/><circle cx="10" cy="11" r="1.4"/>' +
    '</svg>';
  return handle;
}

function setupPanel(panel) {
  if (!panel.dataset.widget) return;

  let header = panel.querySelector('.panel-header');
  if (!header) {
    header = document.createElement('div');
    header.className = 'panel-header';
    panel.prepend(header);
  }
  if (header.querySelector('.panel-drag-handle')) return;

  const handle = createDragHandle(panel);
  header.prepend(handle);
  header.classList.add('has-drag-handle');

  handle.addEventListener('pointerdown', (event) => startDrag(event, panel, handle));
  handle.addEventListener('keydown', (event) => handleKeydown(event, panel));
}

function movePanel(panel, targetIndex) {
  const panels = getPanels();
  const currentIndex = panels.indexOf(panel);
  if (currentIndex === -1 || targetIndex === currentIndex) return;

  const clampedIndex = Math.max(0, Math.min(panels.length - 1, targetIndex));
  const reference = panels[clampedIndex];
  if (clampedIndex < currentIndex) {
    main.insertBefore(panel, reference);
  } else {
    reference.after(panel);
  }
  saveOrder();
}

function handleKeydown(event, panel) {
  const panels = getPanels();
  const currentIndex = panels.indexOf(panel);
  if (currentIndex === -1) return;

  let targetIndex = null;
  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') targetIndex = currentIndex - 1;
  else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') targetIndex = currentIndex + 1;
  else if (event.key === 'Home') targetIndex = 0;
  else if (event.key === 'End') targetIndex = panels.length - 1;
  if (targetIndex === null) return;

  event.preventDefault();
  movePanel(panel, targetIndex);
  event.currentTarget.focus({ preventScroll: true });
}

function startDrag(event, panel, handle) {
  if (drag) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (event.isPrimary === false) return;
  event.preventDefault();

  const originalIndex = getPanels().indexOf(panel);
  if (originalIndex === -1) return;

  const rect = panel.getBoundingClientRect();
  const placeholder = document.createElement('div');
  placeholder.className = `${panel.className} panel-drop-placeholder`;
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.style.height = `${rect.height}px`;

  panel.before(placeholder);

  panel.classList.add('is-dragging');
  panel.style.position = 'fixed';
  panel.style.left = `${rect.left}px`;
  panel.style.top = `${rect.top}px`;
  panel.style.width = `${rect.width}px`;
  panel.style.height = `${rect.height}px`;
  panel.style.margin = '0';
  panel.style.transform = 'translate3d(0, 0, 0)';
  document.body.classList.add('is-reordering-widgets');

  drag = {
    panel,
    handle,
    placeholder,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    pointerX: event.clientX,
    pointerY: event.clientY,
    originalIndex,
    raf: null,
  };

  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    // Window listeners still receive the drag events.
  }

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onDragCancel);
  window.addEventListener('keydown', onDragKeydown, true);
  drag.raf = requestAnimationFrame(autoScroll);
}

function onPointerMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.pointerX = event.clientX;
  drag.pointerY = event.clientY;

  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  drag.panel.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  updateDropTarget();
}

function updateDropTarget() {
  if (!drag) return;

  const { panel, placeholder, pointerX, pointerY } = drag;
  const others = getPanels().filter((item) => item !== panel);
  if (!others.length) return;

  const under = document.elementFromPoint(pointerX, pointerY);
  const underPanel = under?.closest?.('.panel');
  let target = null;

  if (underPanel && others.includes(underPanel)) {
    target = underPanel;
  } else {
    let bestDistance = Infinity;
    for (const item of others) {
      const rect = item.getBoundingClientRect();
      const dx = Math.max(rect.left - pointerX, 0, pointerX - rect.right);
      const dy = Math.max(rect.top - pointerY, 0, pointerY - rect.bottom);
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        target = item;
      }
    }
  }

  if (!target) return;

  const rect = target.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const nx = (pointerX - centerX) / Math.max(rect.width / 2, 1);
  const ny = (pointerY - centerY) / Math.max(rect.height / 2, 1);
  const before = Math.abs(nx) >= Math.abs(ny) ? nx < 0 : ny < 0;

  if (before) {
    if (target.previousElementSibling !== placeholder) target.before(placeholder);
  } else if (target.nextElementSibling !== placeholder) {
    target.after(placeholder);
  }
}

function autoScroll() {
  if (!drag) return;

  const { pointerY } = drag;
  const height = window.innerHeight;
  let speed = 0;

  if (pointerY < AUTO_SCROLL_EDGE) {
    speed = -AUTO_SCROLL_SPEED * ((AUTO_SCROLL_EDGE - pointerY) / AUTO_SCROLL_EDGE);
  } else if (pointerY > height - AUTO_SCROLL_EDGE) {
    speed =
      AUTO_SCROLL_SPEED * ((pointerY - (height - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE);
  }

  if (speed) {
    const before = window.scrollY;
    window.scrollBy(0, speed);
    if (window.scrollY !== before) updateDropTarget();
  }

  drag.raf = requestAnimationFrame(autoScroll);
}

function finishDrag({ restore = false } = {}) {
  if (!drag) return;

  const { panel, handle, placeholder, pointerId, originalIndex, raf } = drag;
  cancelAnimationFrame(raf);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onDragCancel);
  window.removeEventListener('keydown', onDragKeydown, true);
  try {
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
  } catch {
    // Ignore pointer capture cleanup failures.
  }
  document.body.classList.remove('is-reordering-widgets');

  if (restore) {
    const others = getPanels().filter((item) => item !== panel);
    const reference = others[originalIndex] ?? null;
    if (reference) reference.before(placeholder);
    else main.append(placeholder);
  }

  placeholder.replaceWith(panel);
  panel.classList.remove('is-dragging');
  panel.style.position = '';
  panel.style.left = '';
  panel.style.top = '';
  panel.style.width = '';
  panel.style.height = '';
  panel.style.margin = '';
  panel.style.transform = '';

  drag = null;

  if (!restore) saveOrder();
  handle.focus({ preventScroll: true });
}

function onPointerUp(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  finishDrag();
}

function onDragCancel(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  finishDrag({ restore: true });
}

function onDragKeydown(event) {
  if (!drag || event.key !== 'Escape') return;
  event.preventDefault();
  finishDrag({ restore: true });
}

export function initWidgetOrder() {
  main = document.querySelector('main');
  if (!main) return;

  applySavedOrder();
  for (const panel of getPanels()) setupPanel(panel);

  window.addEventListener(
    'scroll',
    () => {
      if (drag) updateDropTarget();
    },
    { passive: true },
  );

  window.addEventListener('blur', () => {
    if (drag) finishDrag({ restore: true });
  });
}
