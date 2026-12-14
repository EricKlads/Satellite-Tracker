import './cesium-base';
import './style.css';
import { GROUPS, fetchGroup } from './celestrak';
import { Globe } from './globe';
import { gstime, orbitPath, stateAt, toSats, type Sat } from './propagate';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const groupSelect = $<HTMLSelectElement>('group');
const searchInput = $<HTMLInputElement>('search');
const resultsList = $<HTMLUListElement>('results');
const statusEl = $<HTMLParagraphElement>('status');
const info = {
  root: $<HTMLElement>('info'),
  name: $('info-name'),
  norad: $('info-norad'),
  alt: $('info-alt'),
  speed: $('info-speed'),
  lat: $('info-lat'),
  lon: $('info-lon'),
  period: $('info-period'),
  close: $<HTMLButtonElement>('info-close'),
};

let sats: Sat[] = [];
let selected: number | null = null;
let loadToken = 0;

const globe = new Globe($('globe'), (i) => (i === null ? deselect() : select(i)));

// ---------- group selection ----------

for (const g of GROUPS) groupSelect.add(new Option(g.label, g.id));
const initialGroup = new URLSearchParams(location.search).get('group') ?? 'stations';
groupSelect.value = GROUPS.some((g) => g.id === initialGroup) ? initialGroup : 'stations';
groupSelect.addEventListener('change', () => loadGroup(groupSelect.value));

async function loadGroup(group: string) {
  const token = ++loadToken;
  statusEl.textContent = `Loading ${group}…`;
  groupSelect.disabled = true;
  try {
    const data = await fetchGroup(group);
    if (token !== loadToken) return; // a newer request superseded this one
    sats = toSats(data.records);
    deselect();
    globe.setSatelliteCount(sats.length);
    tick();
    const age = Math.round((Date.now() - data.fetchedAt.getTime()) / 60_000);
    statusEl.textContent =
      `${sats.length} satellites · ` +
      (data.fromCache ? `cached ${age} min ago` : 'fresh from CelesTrak') +
      (data.stale ? ' (stale — CelesTrak unavailable)' : '');
    history.replaceState(null, '', `?group=${encodeURIComponent(group)}`);
  } catch (err) {
    if (token !== loadToken) return;
    console.error(err);
    statusEl.textContent = `Failed to load ${group}: ${(err as Error).message}`;
  } finally {
    if (token === loadToken) groupSelect.disabled = false;
  }
}

// ---------- selection & info panel ----------

function select(i: number, fly = false) {
  const sat = sats[i];
  if (!sat) return;
  selected = i;
  globe.select(i, sat.name);
  info.root.hidden = false;
  info.name.textContent = sat.name;
  info.norad.textContent = String(sat.noradId);
  info.period.textContent = `${sat.periodMin.toFixed(1)} min`;
  updateSelected(new Date());
  if (fly) {
    const s = stateAt(sat, new Date());
    if (s) globe.flyTo(s.ecf);
  }
}

function deselect() {
  selected = null;
  globe.clearSelection();
  info.root.hidden = true;
}

info.close.addEventListener('click', deselect);

function updateSelected(now: Date) {
  if (selected === null) return;
  const sat = sats[selected];
  const s = stateAt(sat, now);
  if (!s) {
    info.alt.textContent = info.speed.textContent = info.lat.textContent = info.lon.textContent = '—';
    globe.setOrbit([]);
    return;
  }
  info.alt.textContent = `${s.altKm.toFixed(1)} km`;
  info.speed.textContent = `${s.speedKmS.toFixed(3)} km/s (${Math.round(s.speedKmS * 3600).toLocaleString()} km/h)`;
  info.lat.textContent = `${Math.abs(s.latDeg).toFixed(4)}° ${s.latDeg >= 0 ? 'N' : 'S'}`;
  info.lon.textContent = `${Math.abs(s.lonDeg).toFixed(4)}° ${s.lonDeg >= 0 ? 'E' : 'W'}`;
  globe.setOrbit(orbitPath(sat, now));
}

// ---------- search ----------

function renderResults() {
  const q = searchInput.value.trim().toLowerCase();
  resultsList.replaceChildren();
  if (!q) {
    resultsList.hidden = true;
    return;
  }
  const matches: number[] = [];
  for (let i = 0; i < sats.length && matches.length < 25; i++) {
    if (sats[i].name.toLowerCase().includes(q) || String(sats[i].noradId) === q) matches.push(i);
  }
  if (matches.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No matches in this group';
    resultsList.append(li);
  }
  for (const i of matches) {
    const li = document.createElement('li');
    li.textContent = sats[i].name;
    const id = document.createElement('small');
    id.textContent = ` #${sats[i].noradId}`;
    li.append(id);
    li.addEventListener('mousedown', (e) => {
      e.preventDefault(); // keep focus handling simple
      pickResult(i);
    });
    resultsList.append(li);
  }
  resultsList.hidden = false;
}

function pickResult(i: number) {
  searchInput.value = sats[i].name;
  resultsList.hidden = true;
  select(i, true);
}

searchInput.addEventListener('input', renderResults);
searchInput.addEventListener('focus', renderResults);
searchInput.addEventListener('blur', () => (resultsList.hidden = true));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const first = resultsList.querySelector('li:not(.empty)') as HTMLLIElement | null;
    first?.dispatchEvent(new MouseEvent('mousedown'));
  } else if (e.key === 'Escape') {
    resultsList.hidden = true;
  }
});

// ---------- propagation loop (1 Hz) ----------

function tick() {
  const now = new Date();
  const gmst = gstime(now);
  for (let i = 0; i < sats.length; i++) {
    const s = stateAt(sats[i], now, gmst);
    globe.updatePosition(i, s ? s.ecf : null);
  }
  updateSelected(now);
}

setInterval(tick, 1000);
loadGroup(groupSelect.value);
