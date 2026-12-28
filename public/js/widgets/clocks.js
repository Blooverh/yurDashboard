import { setHidden } from '../dom.js';

const DEFAULT_TIMEZONES = [
  { timeZone: 'Europe/Lisbon', label: 'Portugal' },
  { timeZone: 'Africa/Luanda', label: 'Angola' },
  { timeZone: 'America/Chicago', label: 'Houston, Texas' },
];
const TIMEZONES_STORAGE_KEY = 'yurdashy.timezones';
const TIMEZONE_RESULT_LIMIT = 80;

const clockDate = document.getElementById('clock-date');
const clockZonesList = document.getElementById('clock-zones');
const clockAddButton = document.getElementById('clock-add');
const timezoneDialog = document.getElementById('timezone-dialog');
const timezoneClose = document.getElementById('timezone-close');
const timezoneSearch = document.getElementById('timezone-search');
const timezoneResults = document.getElementById('timezone-results');
const timezoneResultsNote = document.getElementById('timezone-results-note');

function formatClockTime(date, timeZone) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone,
  });
}

function formatShortTime(date, timeZone) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
}

function zoneLabel(timeZone) {
  const city = timeZone.split('/').pop() ?? timeZone;
  return city.replaceAll('_', ' ');
}

function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

function loadTimezones() {
  try {
    const stored = JSON.parse(localStorage.getItem(TIMEZONES_STORAGE_KEY) ?? 'null');
    if (Array.isArray(stored)) {
      const seen = new Set();
      const zones = [];
      for (const entry of stored) {
        const timeZone = typeof entry === 'string' ? entry : entry?.timeZone;
        if (typeof timeZone !== 'string' || seen.has(timeZone) || !isValidTimeZone(timeZone)) {
          continue;
        }
        const savedLabel = typeof entry === 'object' && entry !== null ? entry.label : null;
        const label =
          typeof savedLabel === 'string' && savedLabel.trim()
            ? savedLabel.trim()
            : zoneLabel(timeZone);
        zones.push({ timeZone, label });
        seen.add(timeZone);
      }
      return zones;
    }
  } catch (error) {
    console.error('Could not load saved timezones', error);
  }
  return DEFAULT_TIMEZONES.map((zone) => ({ ...zone }));
}

let userTimezones = loadTimezones();
let renderedClockZones = [];

function saveTimezones() {
  try {
    localStorage.setItem(TIMEZONES_STORAGE_KEY, JSON.stringify(userTimezones));
  } catch (error) {
    console.error('Could not save timezones', error);
  }
}

function updateClockTimes(now = new Date()) {
  for (const zone of renderedClockZones) {
    zone.element.textContent = formatClockTime(now, zone.timeZone);
  }
}

function renderClockZones() {
  clockZonesList.replaceChildren();
  renderedClockZones = [];

  if (!userTimezones.length) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'No timezones yet. Use “Add timezone” to add one.';
    clockZonesList.append(empty);
    return;
  }

  for (const zone of userTimezones) {
    const item = document.createElement('li');
    item.className = 'clock-zone';

    const header = document.createElement('div');
    header.className = 'clock-zone-header';

    const label = document.createElement('span');
    label.className = 'clock-zone-label';
    label.textContent = zone.label;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'clock-zone-remove';
    remove.textContent = '×';
    remove.title = `Remove ${zone.label}`;
    remove.setAttribute('aria-label', `Remove ${zone.label}`);
    remove.addEventListener('click', () => removeTimezone(zone.timeZone));

    header.append(label, remove);

    const time = document.createElement('span');
    time.className = 'clock-zone-time';

    item.append(header, time);
    clockZonesList.append(item);
    renderedClockZones.push({ timeZone: zone.timeZone, element: time });
  }

  updateClockTimes();
}

function addTimezone(timeZone) {
  if (!isValidTimeZone(timeZone) || userTimezones.some((zone) => zone.timeZone === timeZone)) {
    return;
  }
  userTimezones = [...userTimezones, { timeZone, label: zoneLabel(timeZone) }];
  saveTimezones();
  renderClockZones();
}

function removeTimezone(timeZone) {
  userTimezones = userTimezones.filter((zone) => zone.timeZone !== timeZone);
  saveTimezones();
  renderClockZones();
}

const TIMEZONE_OPTIONS = Array.from(
  new Set([
    ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []),
    ...DEFAULT_TIMEZONES.map((zone) => zone.timeZone),
  ]),
)
  .map((timeZone) => {
    const label = zoneLabel(timeZone);
    return {
      timeZone,
      label,
      searchText: `${timeZone} ${timeZone.replace(/[\/_]/g, ' ')} ${label}`.toLowerCase(),
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label) || a.timeZone.localeCompare(b.timeZone));

function renderTimezoneResults(query = '') {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = TIMEZONE_OPTIONS.filter((option) =>
    terms.every((term) => option.searchText.includes(term)),
  );
  const visible = matches.slice(0, TIMEZONE_RESULT_LIMIT);
  const added = new Set(userTimezones.map((zone) => zone.timeZone));
  const now = new Date();

  timezoneResults.replaceChildren();

  if (!matches.length) {
    const empty = document.createElement('li');
    empty.className = 'timezone-empty muted';
    empty.textContent = 'No timezones match your search.';
    timezoneResults.append(empty);
  }

  for (const option of visible) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'timezone-option';

    const isAdded = added.has(option.timeZone);
    button.disabled = isAdded;

    const name = document.createElement('span');
    name.className = 'timezone-option-name';
    name.textContent = option.label;

    const meta = document.createElement('span');
    meta.className = 'timezone-option-meta';
    meta.textContent = isAdded
      ? `${option.timeZone} · Added`
      : `${option.timeZone} · ${formatShortTime(now, option.timeZone)}`;

    button.append(name, meta);
    if (!isAdded) {
      button.addEventListener('click', () => {
        addTimezone(option.timeZone);
        timezoneDialog.close();
      });
    }

    item.append(button);
    timezoneResults.append(item);
  }

  const hasMore = matches.length > visible.length;
  setHidden(timezoneResultsNote, !hasMore);
  if (hasMore) {
    timezoneResultsNote.textContent = `Showing ${visible.length} of ${matches.length} matches — keep typing to narrow results.`;
  }
}

clockAddButton.addEventListener('click', () => {
  timezoneSearch.value = '';
  renderTimezoneResults('');
  timezoneDialog.showModal();
  timezoneSearch.focus();
});

timezoneClose.addEventListener('click', () => timezoneDialog.close());

timezoneDialog.addEventListener('click', (event) => {
  if (event.target === timezoneDialog) {
    timezoneDialog.close();
  }
});

timezoneSearch.addEventListener('input', () => {
  renderTimezoneResults(timezoneSearch.value);
});

timezoneSearch.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  timezoneResults.querySelector('.timezone-option:not(:disabled)')?.click();
});

function updateClock() {
  const now = new Date();
  clockDate.textContent = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  updateClockTimes(now);
}

export function initClocks() {
  renderClockZones();
  updateClock();
  setInterval(updateClock, 1000);
}
