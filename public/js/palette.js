const STORAGE_KEY = 'yurdashy.palette';
const PRESETS = [
  { id: 'midnight', name: 'Midnight' },
  { id: 'violet', name: 'Violet' },
  { id: 'ocean', name: 'Ocean' },
  { id: 'emerald', name: 'Emerald' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'rose', name: 'Rose' },
];
const CUSTOM_FIELDS = [
  { key: 'bg', cssVar: '--bg', label: 'Background' },
  { key: 'panel', cssVar: '--panel', label: 'Panel' },
  { key: 'border', cssVar: '--panel-border', label: 'Border' },
  { key: 'text', cssVar: '--text', label: 'Text' },
  { key: 'muted', cssVar: '--muted', label: 'Muted text' },
  { key: 'accent', cssVar: '--accent', label: 'Accent' },
  { key: 'accentAlt', cssVar: '--accent-alt', label: 'Secondary glow' },
];
const CUSTOM_VARS = {
  bg: '--bg',
  panel: '--panel',
  border: '--panel-border',
  text: '--text',
  muted: '--muted',
  accent: '--accent',
  accentAlt: '--accent-alt',
  onAccent: '--on-accent',
};
const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

const root = document.documentElement;
const openButton = document.getElementById('palette-open');
const dialog = document.getElementById('palette-dialog');
const closeButton = document.getElementById('palette-close');
const doneButton = document.getElementById('palette-done');
const resetButton = document.getElementById('palette-reset');
const presetsList = document.getElementById('palette-presets');
const customGrid = document.getElementById('palette-custom-grid');

const presetButtons = new Map();
const customInputs = new Map();

function isValidHex(value) {
  return typeof value === 'string' && HEX_PATTERN.test(value);
}

function parseHex(value) {
  if (!isValidHex(value)) return null;
  return [1, 3, 5].map((index) => Number.parseInt(value.slice(index, index + 2), 16));
}

function contrastOnAccent(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return '#06131a';
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.22 ? '#06131a' : '#f8fffb';
}

function sanitizeCustom(custom) {
  const result = {};
  for (const key of Object.keys(CUSTOM_VARS)) {
    if (isValidHex(custom?.[key])) result[key] = custom[key];
  }
  return result;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved && typeof saved.preset === 'string') {
      if (saved.preset === 'custom' && saved.custom && typeof saved.custom === 'object') {
        return { preset: 'custom', custom: sanitizeCustom(saved.custom) };
      }
      if (PRESETS.some((preset) => preset.id === saved.preset)) {
        return { preset: saved.preset };
      }
    }
  } catch (error) {
    console.error('Could not load color palette', error);
  }
  return { preset: 'midnight' };
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error('Could not save color palette', error);
  }
}

function clearCustomProperties() {
  for (const cssVar of Object.values(CUSTOM_VARS)) {
    root.style.removeProperty(cssVar);
  }
}

function readComputedVar(cssVar) {
  return getComputedStyle(root).getPropertyValue(cssVar).trim();
}

function syncCustomInputs() {
  for (const field of CUSTOM_FIELDS) {
    const input = customInputs.get(field.key);
    const value = readComputedVar(field.cssVar);
    if (input && isValidHex(value)) input.value = value.toLowerCase();
  }
}

function updatePresetSelection(activePreset) {
  for (const [id, button] of presetButtons) {
    const active = id === activePreset;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    const check = button.querySelector('.palette-card-check');
    if (check) check.hidden = !active;
  }
}

function collectCustomFromInputs() {
  const custom = {};
  for (const field of CUSTOM_FIELDS) {
    const input = customInputs.get(field.key);
    if (input && isValidHex(input.value)) custom[field.key] = input.value.toLowerCase();
  }
  custom.onAccent = contrastOnAccent(custom.accent);
  return custom;
}

function applyState(state, { persist = true, syncInputs = true } = {}) {
  clearCustomProperties();

  let nextState;
  if (state.preset === 'custom') {
    root.dataset.palette = 'custom';
    const custom = sanitizeCustom(state.custom);
    for (const field of CUSTOM_FIELDS) {
      if (custom[field.key]) root.style.setProperty(field.cssVar, custom[field.key]);
    }
    const accent = readComputedVar('--accent');
    const onAccent = contrastOnAccent(accent);
    root.style.setProperty('--on-accent', onAccent);
    if (syncInputs) syncCustomInputs();

    const effectiveCustom = collectCustomFromInputs();
    effectiveCustom.onAccent = onAccent;
    nextState = { preset: 'custom', custom: effectiveCustom };
  } else {
    const presetId = PRESETS.some((preset) => preset.id === state.preset)
      ? state.preset
      : 'midnight';
    root.dataset.palette = presetId;
    if (syncInputs) syncCustomInputs();
    nextState = { preset: presetId };
  }

  updatePresetSelection(nextState.preset);
  if (persist) saveState(nextState);
  return nextState;
}

function buildPresetButtons() {
  for (const preset of PRESETS) {
    const item = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-card';
    button.dataset.palette = preset.id;
    button.setAttribute('aria-pressed', 'false');

    const swatches = document.createElement('span');
    swatches.className = 'palette-card-swatches';
    swatches.setAttribute('aria-hidden', 'true');
    for (const swatchName of ['bg', 'panel', 'accent', 'text']) {
      const swatch = document.createElement('span');
      swatch.className = `palette-swatch palette-swatch-${swatchName}`;
      swatches.append(swatch);
    }

    const name = document.createElement('span');
    name.className = 'palette-card-name';
    name.textContent = preset.name;

    const check = document.createElement('span');
    check.className = 'palette-card-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';
    check.hidden = true;

    button.append(swatches, name, check);
    button.addEventListener('click', () => applyState({ preset: preset.id }));
    presetButtons.set(preset.id, button);

    item.append(button);
    presetsList.append(item);
  }
}

function buildCustomInputs() {
  for (const field of CUSTOM_FIELDS) {
    const label = document.createElement('label');
    label.className = 'palette-color-field';

    const text = document.createElement('span');
    text.textContent = field.label;

    const input = document.createElement('input');
    input.type = 'color';
    input.value = '#000000';
    input.setAttribute('aria-label', field.label);
    input.addEventListener('input', () => {
      applyState(
        { preset: 'custom', custom: collectCustomFromInputs() },
        { syncInputs: false },
      );
    });

    customInputs.set(field.key, input);
    label.append(text, input);
    customGrid.append(label);
  }
}

function openDialog() {
  applyState(loadState(), { persist: false });
  dialog.showModal();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

export function initPalette() {
  buildPresetButtons();
  buildCustomInputs();
  applyState(loadState());

  openButton.addEventListener('click', openDialog);
  closeButton.addEventListener('click', closeDialog);
  doneButton.addEventListener('click', closeDialog);
  resetButton.addEventListener('click', () => applyState({ preset: 'midnight' }));

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog();
  });
}
