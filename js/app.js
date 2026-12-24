/**
 * BracketForge page: device and pose on the left, bracket options on the right,
 * live preview in the middle. Every change rebuilds the bracket (it takes a few ms).
 */
import { loadManifold } from '../vendor/mesh-kit/src/csg.js';
import { saveBlob } from '../vendor/mesh-kit/src/save-file.js';
import { PRESETS, customDevice, cloneDevice, FACES, KINDS, KIND_LABEL } from './devices.js';
import { place, downChoices, SIDE_LABEL } from './layout.js';
import { buildBracket, SCREWS } from './bracket.js';
import { layoutOnBed, write3mf } from './export3mf.js';
import { Viewer } from './viewer.js';

/** @typedef {import('./devices.js').Device} Device */
/** @typedef {import('./devices.js').Face} Face */

const BED = { bedX: 270, bedY: 270, bedZ: 270 };
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const FACE_LABEL = { front: 'Front', back: 'Back', left: 'Left side', right: 'Right side', top: 'Top', bottom: 'Bottom' };

const state = {
  /** @type {Device} */
  device: cloneDevice(PRESETS[0]),
  /** @type {Face} */
  wallFace: PRESETS[0].wallFace,
  /** @type {Face} */
  downFace: PRESETS[0].downFace,
  screw: 'm4',
  /** @type {any} */
  last: null,
};

const viewer = new Viewer($('viewport'));
/** @type {any} */
let wasm = null;

// ---------- device panel
const presetSel = /** @type {HTMLSelectElement} */ ($('preset'));
for (const p of PRESETS) presetSel.add(new Option(p.name, p.id));
presetSel.add(new Option('My own measurements', 'custom'));
presetSel.addEventListener('change', () => {
  const p = PRESETS.find((d) => d.id === presetSel.value);
  state.device = p ? cloneDevice(p) : customDevice();
  state.wallFace = state.device.wallFace;
  state.downFace = state.device.downFace;
  fillDevice();
  schedule();
});

for (const k of /** @type {const} */ (['w', 'd', 'h'])) {
  const inp = /** @type {HTMLInputElement} */ ($('size-' + k));
  inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    if (!(v > 0)) return;
    state.device.size[k] = v;
    markEdited();
    schedule();
  });
}

function markEdited() {
  if (state.device.id !== 'custom' && !state.device.name.endsWith(' (edited)')) {
    state.device.name += ' (edited)';
    state.device.sizeSource = 'your edits to the preset';
    $('size-source').textContent = 'Using your numbers.';
  }
}

function fillDevice() {
  const d = state.device;
  /** @type {HTMLInputElement} */ ($('size-w')).value = String(d.size.w);
  /** @type {HTMLInputElement} */ ($('size-d')).value = String(d.size.d);
  /** @type {HTMLInputElement} */ ($('size-h')).value = String(d.size.h);
  $('size-source').textContent = d.id === 'custom'
    ? 'Measure with calipers if you can; the gap setting adds room on every side.'
    : `Size from ${d.sizeSource}.${d.sizeConfirmed ? '' : ' Not confirmed by the maker.'} ${d.note}`;
  fillFeatures();
  fillPose();
}

function fillFeatures() {
  const host = $('features');
  host.textContent = '';
  state.device.features.forEach((ft, i) => {
    const row = document.createElement('div');
    row.className = 'feat';
    const face = document.createElement('select');
    face.className = 'mk-input';
    for (const f of FACES) face.add(new Option(FACE_LABEL[f], f));
    face.value = ft.face;
    face.addEventListener('change', () => { ft.face = /** @type {Face} */ (face.value); markEdited(); fillPose(); schedule(); });
    const kind = document.createElement('select');
    kind.className = 'mk-input';
    for (const k of KINDS) kind.add(new Option(KIND_LABEL[k], k));
    kind.value = ft.kind;
    kind.addEventListener('change', () => { ft.kind = /** @type {any} */ (kind.value); markEdited(); fillPose(); schedule(); });
    const span = document.createElement('div');
    span.className = 'span';
    const from = numberInput(ft.from, (v) => { ft.from = v; });
    const to = numberInput(ft.to, (v) => { ft.to = v; });
    span.append(from, document.createTextNode('% to'), to, document.createTextNode('%'));
    const lbl = document.createElement('div');
    lbl.className = 'lbl';
    const name = document.createElement('input');
    name.className = 'mk-input';
    name.value = ft.label ?? '';
    name.placeholder = 'Label';
    name.addEventListener('input', () => { ft.label = name.value; fillPose(); });
    const del = document.createElement('button');
    del.className = 'mk-btn x';
    del.textContent = 'Remove';
    del.addEventListener('click', () => { state.device.features.splice(i, 1); markEdited(); fillFeatures(); fillPose(); schedule(); });
    lbl.append(name, del);
    row.append(face, kind, span, lbl);
    host.append(row);
  });
}

/** @param {number} v @param {(v: number) => void} set */
function numberInput(v, set) {
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.min = '0';
  inp.max = '100';
  inp.step = '1';
  inp.className = 'mk-input';
  inp.value = String(v);
  inp.addEventListener('input', () => {
    const n = parseFloat(inp.value);
    if (!(n >= 0 && n <= 100)) return;
    set(n);
    markEdited();
    schedule();
  });
  return inp;
}

$('btn-add-feature').addEventListener('click', () => {
  state.device.features.push({ face: 'front', kind: 'ports', from: 10, to: 90, label: 'Ports', count: 4 });
  markEdited();
  fillFeatures();
  schedule();
});

// ---------- pose
const wallSel = /** @type {HTMLSelectElement} */ ($('wall-face'));
const downSel = /** @type {HTMLSelectElement} */ ($('down-face'));
for (const f of FACES) wallSel.add(new Option(FACE_LABEL[f], f));
wallSel.addEventListener('change', () => {
  state.wallFace = /** @type {Face} */ (wallSel.value);
  if (!downChoices(state.wallFace).includes(state.downFace)) state.downFace = downChoices(state.wallFace)[0];
  fillPose();
  schedule();
});
downSel.addEventListener('change', () => {
  state.downFace = /** @type {Face} */ (downSel.value);
  fillPose();
  schedule();
});

/** @param {Face} f */
function faceWithFeatures(f) {
  const kinds = [...new Set(state.device.features.filter((x) => x.face === f).map((x) => KIND_LABEL[x.kind].toLowerCase()))];
  return FACE_LABEL[f] + (kinds.length ? ` (${kinds.join(', ')})` : '');
}

function fillPose() {
  wallSel.textContent = '';
  for (const f of FACES) wallSel.add(new Option(faceWithFeatures(f), f));
  wallSel.value = state.wallFace;
  downSel.textContent = '';
  for (const f of downChoices(state.wallFace)) downSel.add(new Option(faceWithFeatures(f), f));
  downSel.value = state.downFace;
}

// ---------- bracket options
const screwSel = /** @type {HTMLSelectElement} */ ($('screw'));
for (const [k, s] of Object.entries(SCREWS)) screwSel.add(new Option(s.label, k));
screwSel.addEventListener('change', () => { state.screw = screwSel.value; schedule(); });
for (const el of document.querySelectorAll('input[name=screws], input[name=hold], #ear-axis')) el.addEventListener('change', schedule);
const sliders = /** @type {const} */ (['fit', 'wall', 'plate', 'lip', 'snap', 'margin']);
for (const id of sliders) {
  const inp = /** @type {HTMLInputElement} */ ($(id));
  const out = $('o-' + id);
  const show = () => { out.textContent = `${parseFloat(inp.value).toFixed(id === 'fit' ? 2 : 1)} mm`; };
  show();
  inp.addEventListener('input', () => { show(); schedule(); });
}

function options() {
  const radio = (/** @type {string} */ n) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name=${n}]:checked`)).value;
  const num = (/** @type {string} */ id) => parseFloat(/** @type {HTMLInputElement} */ ($(id)).value);
  const sc = SCREWS[/** @type {keyof typeof SCREWS} */ (state.screw)];
  return {
    screws: /** @type {any} */ (radio('screws')),
    hold: /** @type {any} */ (radio('hold')),
    earAxis: /** @type {any} */ (/** @type {HTMLSelectElement} */ ($('ear-axis')).value),
    fit: num('fit'), wall: num('wall'), plate: num('plate'), lip: num('lip'), snap: num('snap'), margin: num('margin'),
    screwD: sc.screwD, headD: sc.headD,
  };
}

// ---------- view buttons
/** @param {string} id @param {boolean} on */
const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
$('v-wall').addEventListener('click', () => { viewer.show.print = false; press('v-wall', true); press('v-print', false); viewer.applyVisibility(); viewer.frame(); });
$('v-print').addEventListener('click', () => { viewer.show.print = true; press('v-wall', false); press('v-print', true); viewer.applyVisibility(); viewer.frame(); });
$('v-device').addEventListener('click', () => { viewer.show.device = !viewer.show.device; press('v-device', viewer.show.device); viewer.applyVisibility(); });
$('v-arrows').addEventListener('click', () => { viewer.show.arrows = !viewer.show.arrows; press('v-arrows', viewer.show.arrows); viewer.applyVisibility(); });
$('v-frame').addEventListener('click', () => viewer.frame());

// ---------- theme
const themes = ['system', 'light', 'dark'];
let theme = 'system';
try { theme = localStorage.getItem('bf-theme') ?? 'system'; } catch { /* storage blocked */ }
function applyTheme() {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  $('btn-theme').textContent = `Theme: ${theme}`;
  viewer.applyTheme();
}
$('btn-theme').addEventListener('click', () => {
  theme = themes[(themes.indexOf(theme) + 1) % themes.length];
  try { localStorage.setItem('bf-theme', theme); } catch { /* storage blocked */ }
  applyTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => viewer.applyTheme());

// ---------- build
/** @type {number | undefined} */
let timer;
function schedule() {
  clearTimeout(timer);
  timer = window.setTimeout(rebuild, 90);
}

function rebuild() {
  if (!wasm) return;
  const o = options();
  const d = state.device;
  try {
    const placed = place(d, { wallFace: state.wallFace, downFace: state.downFace, z0: o.plate });
    const res = buildBracket(wasm, placed, o);
    state.last = { res, placed, o };
    viewer.update(res, [placed]);
    showResult(res, placed, o);
    /** @type {HTMLButtonElement} */ ($('btn-export')).disabled = false;
    $('status').textContent = '';
  } catch (e) {
    $('status').textContent = 'Could not build: ' + (e instanceof Error ? e.message : String(e));
    /** @type {HTMLButtonElement} */ ($('btn-export')).disabled = true;
  }
}

/** @param {any} res @param {import('./layout.js').Placed} placed @param {ReturnType<typeof options>} o */
function showResult(res, placed, o) {
  const ul = $('result');
  ul.textContent = '';
  /** @param {string} cls @param {string} text */
  const li = (cls, text) => {
    const el = document.createElement('li');
    el.className = cls;
    el.textContent = text;
    ul.append(el);
  };
  const sx = res.max[0] - res.min[0], sy = res.max[1] - res.min[1], sz = res.max[2] - res.min[2];
  const fits = sx <= BED.bedX && sy <= BED.bedY && sz <= BED.bedZ;
  li(fits ? 'ok' : 'warn', `${sx.toFixed(0)} × ${sy.toFixed(0)} mm on the wall, ${sz.toFixed(0)} mm deep. ${fits ? 'Fits the 270 mm bed lying flat.' : 'Too big for a 270 mm bed in one piece.'}`);
  // where things point
  /** @type {Record<string, string[]>} */
  const by = {};
  for (const z of placed.zones) (by[z.kind] ??= []).push(SIDE_LABEL[z.side]);
  const parts = [];
  if (by.ports || by.power) parts.push(`cables exit ${[...new Set([...(by.ports ?? []), ...(by.power ?? [])])].join(' and ')}`);
  if (by.antenna) parts.push(`antennas ${[...new Set(by.antenna)].join(' and ')}`);
  if (by.vent) parts.push(`vents ${[...new Set(by.vent)].join(' and ')}`);
  if (parts.length) li('ok', parts.join('; ').replace(/^./, (c) => c.toUpperCase()) + '. All of those sides are left open.');
  const sc = SCREWS[/** @type {keyof typeof SCREWS} */ (state.screw)];
  li('ok', `${res.holes.length} screws, ${sc.label}.${o.screws === 'hidden' ? ' Screw the bracket up first; the device covers the screws.' : ''}`);
  for (const n of res.notes) li('wip', n);
  if (!placed.device.sizeConfirmed) li('warn', 'This size isn’t confirmed by the maker, so measure the device before printing.');
  if (placed.zones.some((z) => z.side === 'wall' && z.kind !== 'vent')) li('warn', 'Something other than vents is on the face against the wall.');
  if (placed.zones.some((z) => z.side === 'out' && (z.kind === 'ports' || z.kind === 'power'))) li('wip', 'Ports face out from the wall, so cables stick straight out.');
}

$('btn-export').addEventListener('click', async () => {
  if (!state.last) return;
  const { res } = state.last;
  const name = `${state.device.name.replace(/ \(edited\)$/, '')} bracket`;
  const { parts, fits } = layoutOnBed([{ name, positions: res.positions, indices: res.indices }], BED);
  const blob = write3mf(parts, name);
  const file = name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.3mf';
  const out = await saveBlob(blob, file);
  $('status').textContent = out.message + (fits ? '' : ' It doesn’t fit a 270 mm bed in one piece.');
});

// ---------- keep settings across a page reload (inside a Claude artifact)
function snapshotState() {
  const vals = {};
  for (const el of document.querySelectorAll('.side input[type=range], #ear-axis')) vals[el.id] = /** @type {HTMLInputElement} */ (el).value;
  const radio = (/** @type {string} */ n) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name=${n}]:checked`)).value;
  return { preset: presetSel.value, device: state.device, wallFace: state.wallFace, downFace: state.downFace, screw: state.screw, vals, screws: radio('screws'), hold: radio('hold') };
}
/** @param {any} d */
function restoreState(d) {
  if (!d || !d.device) return;
  presetSel.value = d.preset;
  state.device = d.device;
  state.wallFace = d.wallFace;
  state.downFace = d.downFace;
  state.screw = d.screw;
  screwSel.value = d.screw;
  for (const [id, v] of Object.entries(d.vals ?? {})) {
    const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (el) { el.value = String(v); el.dispatchEvent(new Event('input')); }
  }
  for (const n of ['screws', 'hold']) {
    const el = /** @type {HTMLInputElement | null} */ (document.querySelector(`input[name=${n}][value=${d[n]}]`));
    if (el) el.checked = true;
  }
}
const hot = /** @type {any} */ (window).claude?.hot;
try { hot?.snapshot?.(snapshotState); } catch { /* not in an artifact */ }

// ---------- start
fillDevice();
applyTheme();
if (hot?.ready) {
  try {
    hot.ready((/** @type {any} */ data) => { restoreState(data); fillDevice(); schedule(); });
  } catch { /* ignore */ }
}
$('busy').hidden = false;
loadManifold()
  .then((w) => {
    wasm = w;
    $('busy').hidden = true;
    rebuild();
  })
  .catch((e) => {
    $('busy').hidden = true;
    $('status').textContent = 'The geometry engine did not load: ' + (e instanceof Error ? e.message : String(e));
  });
