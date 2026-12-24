/**
 * BracketForge page: device and pose on the left, bracket options on the right,
 * live preview in the middle. Every change rebuilds the bracket (it takes a few ms).
 */
import { loadManifold } from '../vendor/mesh-kit/src/csg.js';
import { saveBlob } from '../vendor/mesh-kit/src/save-file.js';
import { PRESETS, customDevice, cloneDevice, FACES, KINDS, KIND_LABEL } from './devices.js';
import { place, downChoices, SIDE_LABEL } from './layout.js';
import { SCREWS } from './bracket.js';
import { buildAssembly } from './stack.js';
import { layoutOnBed, write3mf, bounds } from './export3mf.js';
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
  vesaWall: false,
  top: {
    kind: 'none',
    /** @type {Device} */
    device: cloneDevice(PRESETS.find((d) => d.id === 'glinet-slate7') ?? PRESETS[0]),
    /** @type {Face} */
    wallFace: 'bottom',
    /** @type {Face} */
    downFace: 'back',
  },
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
presetSel.add(new Option('VESA plate on the wall (no device)', 'vesa-wall'));
presetSel.addEventListener('change', () => {
  state.vesaWall = presetSel.value === 'vesa-wall';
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
  const vw = state.vesaWall;
  for (const el of [$('size-w').closest('.row3'), $('features').closest('section'), $('wall-face').closest('section'), $('top-kind').closest('section')]) /** @type {HTMLElement} */ (el).hidden = vw;
  $('wall-vesa').hidden = !vw;
  /** @type {HTMLInputElement} */ ($('size-w')).value = String(d.size.w);
  /** @type {HTMLInputElement} */ ($('size-d')).value = String(d.size.d);
  /** @type {HTMLInputElement} */ ($('size-h')).value = String(d.size.h);
  $('size-source').textContent = vw
    ? 'A flat plate with VESA holes and M4 nut pockets, screwed to the wall. A mini PC’s own VESA bracket screws onto it.'
    : d.id === 'custom'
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
const patternsOf = (/** @type {string} */ id) => /** @type {HTMLSelectElement} */ ($(id)).value.split(',').map(Number);

function fillPose() {
  wallSel.textContent = '';
  for (const f of FACES) wallSel.add(new Option(faceWithFeatures(f), f));
  wallSel.value = state.wallFace;
  downSel.textContent = '';
  for (const f of downChoices(state.wallFace)) downSel.add(new Option(faceWithFeatures(f), f));
  downSel.value = state.downFace;
}

// ---------- second level
const topKind = /** @type {HTMLSelectElement} */ ($('top-kind'));
const topPreset = /** @type {HTMLSelectElement} */ ($('top-preset'));
const topWall = /** @type {HTMLSelectElement} */ ($('top-wall'));
const topDown = /** @type {HTMLSelectElement} */ ($('top-down'));
for (const p of PRESETS) topPreset.add(new Option(p.name, p.id));
topPreset.add(new Option('My own measurements', 'custom'));
topPreset.value = state.top.device.id;
topKind.addEventListener('change', () => { state.top.kind = topKind.value; fillTop(); schedule(); });
topPreset.addEventListener('change', () => {
  const p = PRESETS.find((d) => d.id === topPreset.value);
  state.top.device = p ? cloneDevice(p) : customDevice();
  state.top.wallFace = state.top.device.wallFace;
  state.top.downFace = state.top.device.downFace;
  fillTop();
  schedule();
});
for (const k of /** @type {const} */ (['w', 'd', 'h'])) {
  const inp = /** @type {HTMLInputElement} */ ($('top-size-' + k));
  inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    if (v > 0) { state.top.device.size[k] = v; schedule(); }
  });
}
topWall.addEventListener('change', () => {
  state.top.wallFace = /** @type {Face} */ (topWall.value);
  if (!downChoices(state.top.wallFace).includes(state.top.downFace)) state.top.downFace = downChoices(state.top.wallFace)[0];
  fillTop();
  schedule();
});
topDown.addEventListener('change', () => { state.top.downFace = /** @type {Face} */ (topDown.value); schedule(); });
for (const el of [$('vesa'), $('wall-vesa-pattern')]) el.addEventListener('change', schedule);
$('beside-side').addEventListener('change', schedule);
$('o-beside-gap').textContent = '20 mm';
$('beside-gap').addEventListener('input', () => { $('o-beside-gap').textContent = /** @type {HTMLInputElement} */ ($('beside-gap')).value + ' mm'; schedule(); });
for (const id of ['top-dx', 'top-dy']) {
  const inp = /** @type {HTMLInputElement} */ ($(id));
  const show = () => { $('o-' + id).textContent = `${inp.value} mm`; };
  show();
  inp.addEventListener('input', () => { show(); schedule(); });
}

/** @param {Device} d @param {Face} f */
function faceLabelFor(d, f) {
  const kinds = [...new Set(d.features.filter((x) => x.face === f).map((x) => KIND_LABEL[x.kind].toLowerCase()))];
  return FACE_LABEL[f] + (kinds.length ? ` (${kinds.join(', ')})` : '');
}

function fillTop() {
  const t = state.top;
  topKind.value = t.kind;
  $('top-device').hidden = t.kind !== 'device' && t.kind !== 'beside';
  $('top-beside').hidden = t.kind !== 'beside';
  $('top-vesa').hidden = t.kind !== 'vesa';
  $('top-shift').hidden = t.kind === 'none';
  /** @type {HTMLInputElement} */ ($('top-size-w')).value = String(t.device.size.w);
  /** @type {HTMLInputElement} */ ($('top-size-d')).value = String(t.device.size.d);
  /** @type {HTMLInputElement} */ ($('top-size-h')).value = String(t.device.size.h);
  topWall.textContent = '';
  for (const f of FACES) topWall.add(new Option(faceLabelFor(t.device, f), f));
  topWall.value = t.wallFace;
  topDown.textContent = '';
  for (const f of downChoices(t.wallFace)) topDown.add(new Option(faceLabelFor(t.device, f), f));
  topDown.value = t.downFace;
}

// ---------- bracket options
const screwSel = /** @type {HTMLSelectElement} */ ($('screw'));
for (const [k, s] of Object.entries(SCREWS)) screwSel.add(new Option(s.label, k));
screwSel.addEventListener('change', () => { state.screw = screwSel.value; schedule(); });
for (const el of document.querySelectorAll('input[name=screws], input[name=hold], #ear-axis, #vent-windows')) el.addEventListener('change', schedule);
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
    ventWindows: /** @type {HTMLInputElement} */ ($('vent-windows')).checked,
  };
}

// ---------- view buttons
/** @param {string} id @param {boolean} on */
const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
$('v-wall').addEventListener('click', () => { viewer.show.print = false; press('v-wall', true); press('v-print', false); viewer.applyVisibility(); viewer.frame(); });
$('v-print').addEventListener('click', () => { viewer.show.print = true; press('v-wall', false); press('v-print', true); viewer.applyVisibility(); viewer.frame(); });
/** Show or hide one kind of thing; the legend and the view bar stay in step. @param {string} what @param {boolean} on */
const showKind = (what, on) => {
  /** @type {any} */ (viewer.show)[what] = on;
  document.querySelectorAll(`.legend [data-show="${what}"]`).forEach((b) => b.setAttribute('aria-pressed', String(on)));
  if (what === 'device') press('v-device', on);
  if (what === 'cables') press('v-arrows', on);
  viewer.applyVisibility();
};
$('v-device').addEventListener('click', () => showKind('device', !viewer.show.device));
$('v-arrows').addEventListener('click', () => showKind('cables', !viewer.show.cables));
document.querySelectorAll('.legend [data-show]').forEach((b) => b.addEventListener('click', () => {
  const what = /** @type {HTMLElement} */ (b).dataset.show ?? '';
  showKind(what, !(/** @type {any} */ (viewer.show)[what]));
}));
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
    const base = state.vesaWall
      ? { device: null, wallFace: /** @type {Face} */ ('bottom'), downFace: /** @type {Face} */ ('front'), patterns: patternsOf('wall-vesa-pattern') }
      : { device: d, wallFace: state.wallFace, downFace: state.downFace };
    const dx = parseFloat(/** @type {HTMLInputElement} */ ($('top-dx')).value);
    const dy = parseFloat(/** @type {HTMLInputElement} */ ($('top-dy')).value);
    const t = state.top;
    /** @type {any} */
    const top = state.vesaWall || t.kind === 'none' ? null
      : t.kind === 'vesa' ? { kind: 'vesa', patterns: patternsOf('vesa'), dx, dy }
      : t.kind === 'beside'
        ? { kind: 'beside', device: t.device, wallFace: t.wallFace, downFace: t.downFace, dx, dy, side: /** @type {any} */ ($('beside-side')).value, gap: parseFloat(/** @type {HTMLInputElement} */ ($('beside-gap')).value) }
        : { kind: 'device', device: t.device, wallFace: t.wallFace, downFace: t.downFace, dx, dy };
    const asm = buildAssembly(wasm, base, top, o);
    state.last = { asm, o };
    viewer.update(asm, asm.placed);
    showResult(asm, o);
    /** @type {HTMLButtonElement} */ ($('btn-export')).disabled = false;
    $('status').textContent = '';
  } catch (e) {
    $('status').textContent = 'Could not build: ' + (e instanceof Error ? e.message : String(e));
    /** @type {HTMLButtonElement} */ ($('btn-export')).disabled = true;
  }
}

/** @param {import('./stack.js').Assembly} asm @param {ReturnType<typeof options>} o */
function showResult(asm, o) {
  const ul = $('result');
  ul.textContent = '';
  /** @param {string} cls @param {string} text */
  const li = (cls, text) => {
    const el = document.createElement('li');
    el.className = cls;
    el.textContent = text;
    ul.append(el);
  };
  for (const part of asm.parts) {
    const b = bounds(part.positions);
    const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1], sz = b.max[2] - b.min[2];
    const fits = sx <= BED.bedX && sy <= BED.bedY && sz <= BED.bedZ;
    li(fits ? 'ok' : 'warn', `${part.name}: ${sx.toFixed(0)} × ${sy.toFixed(0)} mm, ${sz.toFixed(0)} mm tall as it prints. ${fits ? 'Fits the 270 mm bed.' : 'Too big for a 270 mm bed in one piece.'}`);
  }
  // where things point
  asm.placed.forEach((placed, i) => {
    /** @type {Record<string, string[]>} */
    const by = {};
    for (const z of placed.zones) (by[z.kind] ??= []).push(SIDE_LABEL[z.side]);
    const parts = [];
    if (by.ports || by.power) parts.push(`cables exit ${[...new Set([...(by.ports ?? []), ...(by.power ?? [])])].join(' and ')}`);
    if (by.antenna) parts.push(`antennas ${[...new Set(by.antenna)].join(' and ')}`);
    if (by.vent) parts.push(`vents ${[...new Set(by.vent)].join(' and ')}`);
    const who = asm.placed.length > 1 ? (i === 0 ? 'First device: ' : 'Second device: ') : '';
    if (parts.length) li('ok', who + (parts.join('; ') + '. Those sides are left open.').replace(/^./, (c) => (who ? c : c.toUpperCase())));
    if (!placed.device.sizeConfirmed) li('warn', `${placed.device.name}: the size isn’t confirmed by the maker, so measure it before printing.`);
    if (placed.zones.some((z) => z.side === 'wall' && z.kind !== 'vent')) li('warn', `${who}something other than vents is on the face against the wall.`);
    if (placed.zones.some((z) => z.side === 'out' && (z.kind === 'ports' || z.kind === 'power'))) li('wip', `${who}ports face out from the wall, so cables stick straight out.`);
  });
  const sc = SCREWS[/** @type {keyof typeof SCREWS} */ (state.screw)];
  const holes = asm.base.holes?.length ?? 0;
  li('ok', `${holes} wall screws, ${sc.label}.${(o.screws === 'hidden' || o.screws === 'inside') && !state.vesaWall ? ' Screw the bracket up first; the device covers the screws.' : ''}`);
  for (const n of asm.notes) li('wip', n);
}

$('btn-export').addEventListener('click', async () => {
  if (!state.last) return;
  const { asm } = state.last;
  const title = state.vesaWall ? 'VESA wall plate' : state.top.kind === 'beside' ? asm.parts[0].name : `${state.device.name.replace(/ \(edited\)$/, '')} bracket`;
  const slug = (/** @type {string} */ n) => n.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const all = asm.parts.map((/** @type {any} */ p) => ({ name: p.name, positions: p.positions, indices: p.indices }));
  const together = layoutOnBed(all, BED);
  if (together.fits) {
    const out = await saveBlob(write3mf(together.parts, title), slug(title) + '.3mf');
    $('status').textContent = out.message;
    return;
  }
  // the parts don't share one bed: save each on its own
  const msgs = [];
  for (const part of all) {
    const one = layoutOnBed([part], BED);
    const out = await saveBlob(write3mf(one.parts, part.name), slug(part.name) + '.3mf');
    msgs.push(out.message + (one.fits ? '' : ' (too big for a 270 mm bed)'));
  }
  $('status').textContent = msgs.join(' ');
});

// ---------- keep settings across a page reload (inside a Claude artifact)
function snapshotState() {
  const vals = {};
  for (const el of document.querySelectorAll('.side input[type=range], #ear-axis, #vesa, #wall-vesa-pattern')) vals[el.id] = /** @type {HTMLInputElement} */ (el).value;
  const radio = (/** @type {string} */ n) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name=${n}]:checked`)).value;
  return { preset: presetSel.value, vesaWall: state.vesaWall, top: state.top, device: state.device, wallFace: state.wallFace, downFace: state.downFace, screw: state.screw, vals, screws: radio('screws'), hold: radio('hold') };
}
/** @param {any} d */
function restoreState(d) {
  if (!d || !d.device) return;
  presetSel.value = d.preset;
  state.device = d.device;
  state.vesaWall = !!d.vesaWall;
  if (d.top) { state.top = d.top; topPreset.value = d.top.device.id; }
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
fillTop();
applyTheme();
if (hot?.ready) {
  try {
    hot.ready((/** @type {any} */ data) => { restoreState(data); fillDevice(); fillTop(); schedule(); });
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
