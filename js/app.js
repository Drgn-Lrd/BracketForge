/**
 * BracketForge page: device and pose on the left, bracket options on the right,
 * live preview in the middle. Every change rebuilds the bracket (it takes a few ms).
 */
import { loadManifold } from '../../mesh-kit/v0.7.1/src/csg.js';
import { saveBlob } from '../../mesh-kit/v0.7.1/src/save-file.js';
import { PRESETS, customDevice, cloneDevice, FACES, KINDS, KIND_LABEL } from './devices.js';
import { place, downChoices, SIDE_LABEL } from './layout.js';
import { SCREWS } from './bracket.js';
import { buildAssembly, buildLayout } from './stack.js';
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
  /** @type {any[]} more devices; their number in the layout is their place here plus one */
  items: [],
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
  setHold(state.device.hold ?? 'wrap');
  fillDevice();
  schedule();
});
/** @param {string} v */
function setHold(v) {
  const el = /** @type {HTMLInputElement | null} */ (document.querySelector(`input[name=hold][value=${v}]`));
  if (el) el.checked = true;
  showPlugRoom();
}
function showPlugRoom() {
  const any = /** @type {HTMLInputElement} */ (document.querySelector('input[name=hold]:checked')).value === 'shelf' || state.items.some((/** @type {any} */ it) => it.kind === 'device' && it.hold === 'shelf');
  $('plug-room-row').hidden = !any;
}
{
  const inp = /** @type {HTMLInputElement} */ ($('plug-room'));
  inp.addEventListener('input', () => { $('o-plug-room').textContent = `${inp.value} mm`; schedule(); });
}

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
  for (const el of [$('size-w').closest('.row3'), $('features').closest('section'), $('wall-face').closest('section'), $('more-devices')]) /** @type {HTMLElement} */ (el).hidden = vw;
  $('wall-vesa').hidden = !vw;
  /** @type {HTMLInputElement} */ ($('size-w')).value = String(d.size.w);
  /** @type {HTMLInputElement} */ ($('size-d')).value = String(d.size.d);
  /** @type {HTMLInputElement} */ ($('size-h')).value = String(d.size.h);
  $('size-source').textContent = vw
    ? 'A flat plate with VESA holes and M4 nut pockets, screwed to the wall. A mini PC’s own VESA bracket screws onto it.'
    : d.id === 'custom'
    ? 'Measure with calipers if you can; the gap setting adds room on every side.'
    : `Size from ${d.sizeSource}.${d.sizeConfirmed ? '' : ' Not confirmed by the maker.'} ${d.note}`;
  const flatAntennas = d.features.some((f) => f.kind === 'antenna' && f.width);
  $('antenna-row').hidden = vw || !flatAntennas;
  /** @type {HTMLSelectElement} */ ($('antenna-pose')).value = d.antennas ?? 'folded';
  fillFeatures();
  fillPose();
}

function fillFeatures() {
  const host = $('features');
  host.textContent = '';
  fillAddChoices();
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

/** The preset's own openings that the device no longer has, so Add can bring them back. */
function missingPresetFeatures() {
  const preset = PRESETS.find((d) => d.id === state.device.id);
  if (!preset) return [];
  const key = (/** @type {any} */ f) => `${f.face}|${f.kind}|${f.from}|${f.to}|${f.label ?? ''}`;
  const have = new Set(state.device.features.map(key));
  return preset.features.filter((f) => !have.has(key(f)));
}
function fillAddChoices() {
  const sel = /** @type {HTMLSelectElement} */ ($('add-feature-kind'));
  sel.textContent = '';
  missingPresetFeatures().forEach((f, i) => sel.add(new Option(`${f.label || KIND_LABEL[f.kind]} (${FACE_LABEL[f.face].toLowerCase()}, from the preset)`, String(i))));
  sel.add(new Option('Custom opening', 'custom'));
  sel.hidden = sel.options.length === 1;
}
$('btn-add-feature').addEventListener('click', () => {
  const sel = /** @type {HTMLSelectElement} */ ($('add-feature-kind'));
  const back = sel.value === 'custom' || sel.hidden ? null : missingPresetFeatures()[Number(sel.value)];
  state.device.features.push(back ? JSON.parse(JSON.stringify(back)) : { face: 'front', kind: 'ports', from: 10, to: 90, label: 'Opening', count: 1 });
  markEdited();
  fillFeatures();
  fillPose();
  schedule();
});

$('antenna-pose').addEventListener('change', () => {
  state.device.antennas = /** @type {any} */ (/** @type {HTMLSelectElement} */ ($('antenna-pose')).value);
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

// ---------- more devices: each one beside a device on the wall, or stacked in front of one
const patternsText = (/** @type {string} */ v) => v.split(',').map(Number);
$('wall-vesa-pattern').addEventListener('change', schedule);
const shortOf = (/** @type {Device} */ d) => d.name.replace(/ \(edited\)$/, '').replace(/ \(.*\)$/, '');
/** Name of the device at layout number g (0 = the main device). @param {number} g */
function itemName(g) {
  if (g === 0) return `1. ${shortOf(state.device)}`;
  const it = state.items[g - 1];
  return `${g + 1}. ${it.kind === 'vesa' ? 'VESA plate' : shortOf(it.device)}`;
}
/** @param {number} g */
const levelOf = (g) => (g === 0 ? 1 : state.items[g - 1].level);

/** @param {'beside'|'stacked'} how */
function addItem(how) {
  const slate = PRESETS.find((d) => d.id === 'glinet-slate7') ?? PRESETS[0];
  const device = cloneDevice(slate);
  const radio = (/** @type {string} */ n) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name=${n}]:checked`)).value;
  const base = { kind: 'device', device, wallFace: device.wallFace, downFace: device.downFace, gap: 20, dx: 0, dy: 0, patterns: '75,100',
    screws: radio('screws'), hold: radio('hold'), earAxis: /** @type {HTMLSelectElement} */ ($('ear-axis')).value, bars: '2',
    screwCount: parseInt(/** @type {HTMLSelectElement} */ ($('screw-count')).value, 10), screwRing: /** @type {HTMLSelectElement} */ ($('screw-count')).value === '8ring' };
  if (how === 'beside') {
    let last = 0;
    state.items.forEach((it, k) => { if (it.level === 1) last = k + 1; });
    state.items.push({ ...base, level: 1, on: null, next: last, side: 'right', align: 'start', alignY: 'start' });
  } else {
    const on = 0;
    let last = null;
    state.items.forEach((it, k) => { if (it.level === 2 && it.on === on) last = k + 1; });
    state.items.push({ ...base, level: 2, on, next: last, side: 'right', align: last == null ? 'center' : 'start', alignY: 'start', gap: 10 });
  }
  renderItems();
  schedule();
}
$('add-beside').addEventListener('click', () => addItem('beside'));
$('add-stacked').addEventListener('click', () => addItem('stacked'));

/** @param {number} g layout number of the one to remove */
function removeItem(g) {
  const gone = state.items[g - 1];
  /** @type {any[]} */
  const keepList = [];
  const map = new Map(); // old layout number -> new
  map.set(0, 0);
  let n = 1;
  const dropped = new Set([g]);
  state.items.forEach((it, k) => {
    const old = k + 1;
    if (old === g) return;
    if (it.level > 1 && dropped.has(it.on)) { dropped.add(old); return; } // its base is gone
    map.set(old, n++);
    keepList.push(it);
  });
  for (const it of keepList) {
    if (it.next != null) {
      if (dropped.has(it.next)) it.next = gone.next != null && map.has(gone.next) ? gone.next : (it.level === 1 ? 0 : null);
      it.next = it.next == null ? null : map.get(it.next) ?? (it.level === 1 ? 0 : null);
    }
    if (it.on != null) it.on = map.get(it.on) ?? 0;
    if (it.level > 1 && it.next == null) { it.align = it.align ?? 'center'; it.alignY = it.alignY ?? 'start'; }
  }
  state.items = keepList;
  renderItems();
  schedule();
}

/** Turn the page's list into the layout the builder takes. */
function layoutItems() {
  /** @type {any[]} */
  const out = [{ kind: 'device', device: state.device, wallFace: state.wallFace, downFace: state.downFace, level: 1 }];
  for (const it of state.items) {
    out.push({
      kind: it.kind, device: it.device, patterns: patternsText(it.patterns ?? '75,100'), wallFace: it.wallFace, downFace: it.downFace,
      level: it.level, on: it.on, next: it.next, side: it.side, align: it.align, alignY: it.alignY, gap: it.gap, dx: it.dx, dy: it.dy,
      attach: it.attach ?? 'snap', slide: it.slide ?? 'down', screws: it.screws, screwCount: it.screwCount, screwRing: it.screwRing, hold: it.hold, earAxis: it.earAxis, bars: it.bars === 'solid' ? 'solid' : Number(it.bars ?? 2),
    });
  }
  return out;
}

/** @param {string} tag @param {Record<string, any>} [props] @param {(Node|string)[]} [kids] */
function el(tag, props = {}, kids = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k in e) /** @type {any} */ (e)[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}
/** @param {string} label @param {[string, string][]} opts @param {string} value @param {(v: string) => void} on */
function selectRow(label, opts, value, on) {
  const s = /** @type {HTMLSelectElement} */ (el('select', { class: 'mk-input' }));
  for (const [v, t] of opts) s.add(new Option(t, v));
  s.value = value;
  s.addEventListener('change', () => on(s.value));
  return el('label', {}, [label, s]);
}
/** @param {string} label @param {number} min @param {number} max @param {number} value @param {(v: number) => void} on */
function rangeRow(label, min, max, value, on) {
  const out = el('output', {}, [`${value} mm`]);
  const r = /** @type {HTMLInputElement} */ (el('input', { type: 'range', min: String(min), max: String(max), step: '1', value: String(value) }));
  r.addEventListener('input', () => { out.textContent = `${r.value} mm`; on(parseFloat(r.value)); schedule(); });
  return el('label', {}, [label + ' ', out, r]);
}

/**
 * Move item g (with everything stacked on it) to sit right after item j and whatever already goes with j, so the
 * list reads in the order things sit. Layout numbers: 0 is the first device, item k is number k + 1.
 * @param {number} g @param {number} j
 */
function moveAfter(g, j) {
  const n = state.items.length;
  /** is k stacked (directly or further out) on root? */
  const under = (/** @type {number} */ k, /** @type {number} */ root) => {
    let it = state.items[k - 1];
    for (let guard = 0; guard < n + 1 && it.level > 1 && it.on != null; guard++) {
      if (it.on === root) return true;
      if (it.on === 0) return false;
      it = state.items[it.on - 1];
    }
    return false;
  };
  const block = [g];
  for (let k = 1; k <= n; k++) if (k !== g && under(k, g)) block.push(k);
  const rest = [];
  for (let k = 1; k <= n; k++) if (!block.includes(k)) rest.push(k);
  // after j, then past anything stacked on j
  let at = j === 0 ? 0 : rest.indexOf(j) + 1;
  while (at < rest.length && under(rest[at], j)) at++;
  const order = [...rest.slice(0, at), ...block, ...rest.slice(at)];
  if (order.every((k, i) => k === i + 1)) return;
  const map = new Map([[0, 0]]);
  order.forEach((k, i) => map.set(k, i + 1));
  const items = order.map((k) => state.items[k - 1]);
  for (const it of items) {
    if (it.on != null) it.on = map.get(it.on) ?? 0;
    if (it.next != null) it.next = map.get(it.next) ?? null;
  }
  state.items = items;
}

function renderItems() {
  const box = $('items');
  box.textContent = '';
  state.items.forEach((it, k) => {
    const g = k + 1;
    const card = el('div', { class: 'item' });
    const rm = el('button', { class: 'mk-button x', title: 'Remove', 'aria-label': `Remove device ${g + 1}` }, ['×']);
    rm.addEventListener('click', () => removeItem(g));
    card.append(el('div', { class: 'item-head' }, [el('span', {}, [itemName(g)]), rm]));

    // what it is
    /** @type {[string, string][]} */
    const presetOpts = PRESETS.map((p) => [p.id, p.name]);
    presetOpts.push(['custom', 'My own measurements']);
    if (it.level > 1) presetOpts.push(['vesa', 'VESA plate (for a mini PC’s VESA bracket)']);
    card.append(selectRow('Device', presetOpts, it.kind === 'vesa' ? 'vesa' : it.device.id, (v) => {
      if (v === 'vesa') it.kind = 'vesa';
      else {
        it.kind = 'device';
        const p = PRESETS.find((d) => d.id === v);
        it.device = p ? cloneDevice(p) : customDevice();
        it.wallFace = it.device.wallFace;
        it.downFace = it.device.downFace;
        it.hold = it.device.hold;
      }
      renderItems();
      schedule();
    }));
    if (it.kind === 'vesa') {
      card.append(selectRow('Hole pattern', [['75,100', '75 and 100 mm'], ['100', '100 mm'], ['75', '75 mm']], it.patterns ?? '75,100', (v) => { it.patterns = v; schedule(); }));
      const fix = el('div', { class: 'row2' });
      fix.append(selectRow('Holds on by', [['snap', 'Snapping in (clips)'], ['track', 'Sliding into a track'], ['screw', 'Screws into tabs']], it.attach ?? 'snap', (v) => { it.attach = v; renderItems(); schedule(); }));
      if (it.attach === 'track') fix.append(selectRow('Slides', [['down', 'Down from the top'], ['left', 'Sideways, to the left'], ['right', 'Sideways, to the right']], it.slide ?? 'down', (v) => { it.slide = v; schedule(); }));
      card.append(fix);
    } else {
      const sizes = el('div', { class: 'row3' });
      for (const [key, label] of /** @type {const} */ ([['w', 'Width'], ['d', 'Depth'], ['h', 'Height']])) {
        const inp = /** @type {HTMLInputElement} */ (el('input', { class: 'mk-input', type: 'number', min: '5', max: '400', step: '0.1', value: String(it.device.size[key]) }));
        inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (v > 0) { it.device.size[key] = v; schedule(); } });
        sizes.append(el('label', {}, [label, ' ', inp]));
      }
      card.append(sizes);
      card.append(selectRow(it.level === 1 ? 'Against the wall' : 'Against the device behind it', FACES.map((f) => [f, faceLabelFor(it.device, f)]), it.wallFace, (v) => {
        it.wallFace = v;
        if (!downChoices(it.wallFace).includes(it.downFace)) it.downFace = downChoices(it.wallFace)[0];
        renderItems();
        schedule();
      }));
      card.append(selectRow('Pointing down', downChoices(it.wallFace).map((f) => [f, faceLabelFor(it.device, f)]), it.downFace, (v) => { it.downFace = v; schedule(); }));
      if (it.device.features.some((/** @type {any} */ f) => f.kind === 'antenna' && f.width)) {
        card.append(selectRow('Antennas', [['raised', 'Kept raised (holders under them, slides in)'], ['folded', 'Folded flat (sides stay open, snaps in)']], it.device.antennas ?? 'folded', (v) => { it.device.antennas = v; schedule(); }));
      }
    }

    // its own bracket settings
    if (it.kind === 'device') {
      const own = el('div', { class: 'row2' });
      if (it.level === 1 && mountSel.value === 'wall') {
        own.append(selectRow('Screws', [['hidden', 'Hidden, on bars'], ['inside', 'Round ears inside'], ['outside', 'Ears outside'], ['plate', 'Solid plate past it'], ['both', 'Inside and outside (snap-off ears)']], it.screws ?? 'hidden', (v) => { it.screws = v; renderItems(); schedule(); }));
        own.append(selectRow('How many screws', [['4', '4'], ['6', '6 (3 down each side)'], ['8', '8 (4 down each side)'], ['8ring', '8 around']], it.screwRing ? '8ring' : String(it.screwCount ?? 4), (v) => { it.screwCount = parseInt(v, 10); it.screwRing = v === '8ring'; schedule(); }));
      }
      own.append(selectRow('Holding', [['wrap', 'Full wrap (slides in)'], ['snap', 'Snap in'], ['shelf', 'On a shelf (lifts out)']], it.hold ?? 'wrap', (v) => { it.hold = v; showPlugRoom(); renderItems(); schedule(); }));
      if (it.level === 1 && mountSel.value === 'wall' && (it.screws === 'outside' || it.screws === 'plate' || it.screws === 'both')) {
        own.append(selectRow('Ears or plate on', [['y', 'Top and bottom'], ['x', 'Left and right'], ['top', 'Top only']], it.earAxis ?? 'y', (v) => { it.earAxis = v; schedule(); }));
      }
      card.append(own);
    }

    // where it goes
    /** @type {[string, string][]} */
    const where = [];
    for (let j = 0; j < g; j++) if (levelOf(j) === 1) where.push([`wall:${j}`, `On the wall, beside ${itemName(j)}`]);
    const isDevice = (/** @type {number} */ j) => j === 0 || state.items[j - 1].kind === 'device';
    for (let j = 0; j < g; j++) if (isDevice(j)) where.push([`on:${j}`, `Stacked on ${itemName(j)}`]);
    for (let j = 1; j < g; j++) if (levelOf(j) > 1) where.push([`next:${j}`, `Stacked beside ${itemName(j)}, on ${itemName(state.items[j - 1].on)}`]);
    const cur = it.level === 1 ? `wall:${it.next ?? 0}` : it.next == null ? `on:${it.on}` : `next:${it.next}`;
    card.append(selectRow('Where', where, cur, (v) => {
      const [kind, num] = v.split(':');
      const j = Number(num);
      if (kind === 'wall') { it.level = 1; it.on = null; it.next = j; }
      else if (kind === 'on') { it.level = levelOf(j) + 1; it.on = j; it.next = null; it.align = 'center'; it.alignY = 'start'; }
      else { it.level = levelOf(j); it.on = state.items[j - 1].on; it.next = j; it.align = 'start'; }
      if (it.level === 1 && it.kind === 'vesa') { it.kind = 'device'; }
      // anything stacked on this one sits one level further out
      const relevel = (/** @type {number} */ b) => state.items.forEach((s, m) => { if (s.level > 1 && s.on === b) { s.level = levelOf(b) + 1; relevel(m + 1); } });
      relevel(g);
      // keep the list in the order things sit: right after what it goes beside or on
      moveAfter(g, j);
      renderItems();
      schedule();
    }));
    const lineUp = (/** @type {HTMLElement} */ host) => {
      const row = el('div', { class: 'row2' });
      row.append(selectRow('Side', [['right', 'To the right'], ['left', 'To the left'], ['above', 'Above'], ['below', 'Below']], it.side ?? 'right', (v) => { it.side = v; renderItems(); schedule(); }));
      const lr = it.side === 'right' || it.side === 'left' || !it.side;
      row.append(selectRow('Line up', lr ? [['start', 'Bottoms'], ['center', 'Centers'], ['end', 'Tops']] : [['start', 'Left sides'], ['center', 'Centers'], ['end', 'Right sides']], it.align ?? 'start', (v) => { it.align = v; schedule(); }));
      host.append(row, rangeRow('Gap', 0, 80, it.gap ?? 10, (v) => { it.gap = v; }));
    };
    if (it.next != null && it.level === 1) {
      // on the wall beside another: the gap between them is its own section, ahead of the device
      const join = el('div', { class: 'item join' });
      join.append(el('div', { class: 'item-head' }, [el('span', {}, [`Between ${itemName(it.next)} and ${itemName(g)}`])]));
      lineUp(join);
      join.append(selectRow('Joined by', [['1', '1 bar'], ['2', '2 bars'], ['3', '3 bars'], ['solid', 'Solid across the gap']], String(it.bars ?? '2'), (v) => { it.bars = v; schedule(); }));
      join.append(el('p', { class: 'small mk-muted' }, ['Bars leave the rest of the gap open for air and cords.']));
      box.append(join);
    } else if (it.next != null) {
      lineUp(card);
    } else {
      const row = el('div', { class: 'row2' });
      row.append(selectRow('Line up across', [['start', 'Left sides'], ['center', 'Centers'], ['end', 'Right sides']], it.align ?? 'center', (v) => { it.align = v; schedule(); }));
      row.append(selectRow('Line up up and down', [['start', 'Bottoms'], ['center', 'Centers'], ['end', 'Tops']], it.alignY ?? 'start', (v) => { it.alignY = v; schedule(); }));
      card.append(row);
    }
    const shift = el('div', { class: 'row2' });
    shift.append(rangeRow('Shift right', -80, 80, it.dx ?? 0, (v) => { it.dx = v; }), rangeRow('Shift up', -80, 80, it.dy ?? 0, (v) => { it.dy = v; }));
    card.append(shift);
    box.append(card);
  });
}

/** @param {Device} d @param {Face} f */
function faceLabelFor(d, f) {
  const kinds = [...new Set(d.features.filter((x) => x.face === f).map((x) => KIND_LABEL[x.kind].toLowerCase()))];
  return FACE_LABEL[f] + (kinds.length ? ` (${kinds.join(', ')})` : '');
}

// ---------- bracket options
const screwSel = /** @type {HTMLSelectElement} */ ($('screw'));
for (const [k, s] of Object.entries(SCREWS)) screwSel.add(new Option(s.label, k));
screwSel.addEventListener('change', () => { state.screw = screwSel.value; schedule(); });
for (const el of document.querySelectorAll('input[name=hold]')) el.addEventListener('change', () => showPlugRoom());
for (const el of document.querySelectorAll('input[name=screws], input[name=hold], #ear-axis, #vent-windows, #screw-count, #keyhole-dir')) el.addEventListener('change', schedule);
$('hole-type').addEventListener('change', () => { showKeyholeDir(); schedule(); });
function showKeyholeDir() {
  const v = /** @type {HTMLSelectElement} */ ($('hole-type')).value;
  $('keyhole-dir-row').hidden = mountSel.value !== 'wall' || !(v === 'keyhole' || v === 'double');
}
const sliders = /** @type {const} */ (['fit', 'wall', 'plate', 'lip', 'snap', 'margin']);
for (const id of sliders) {
  const inp = /** @type {HTMLInputElement} */ ($(id));
  const out = $('o-' + id);
  const show = () => { out.textContent = `${parseFloat(inp.value).toFixed(id === 'fit' ? 2 : 1)} mm`; };
  show();
  inp.addEventListener('input', () => { show(); schedule(); });
}

// ---------- mount: the wall, a VESA arm, or a monitor's back with a standoff X
const mountSel = /** @type {HTMLSelectElement} */ ($('mount'));
function showMount() {
  const m = mountSel.value;
  const ballMake = /** @type {HTMLInputElement} */ ($('ball-make')).checked;
  const ballBase = /** @type {HTMLSelectElement} */ ($('ball-base')).value;
  $('mount-pattern-row').hidden = m === 'wall' || (m === 'ball' && !(ballMake && ballBase === 'vesa'));
  $('ball-note').hidden = m !== 'ball';
  $('ball-rows').hidden = m !== 'ball';
  $('ball-base-row').hidden = !ballMake;
  $('standoff-rows').hidden = m !== 'monitor';
  for (const e of document.querySelectorAll('.wall-only')) /** @type {HTMLElement} */ (e).hidden = m !== 'wall';
  if (typeof showKeyholeDir === 'function') showKeyholeDir();
}
mountSel.addEventListener('change', () => { showMount(); renderItems(); schedule(); });
$('split').addEventListener('change', schedule);
$('mount-pattern').addEventListener('change', schedule);
for (const id of ['ball-make', 'ball-base']) $(id).addEventListener('change', () => { showMount(); schedule(); });
for (const id of ['so-tl', 'so-tr', 'so-bl', 'so-br']) {
  const inp = /** @type {HTMLInputElement} */ ($(id));
  const show = () => { $('o-' + id).textContent = `${inp.value} mm`; };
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
    screwCount: parseInt(/** @type {HTMLSelectElement} */ ($('screw-count')).value, 10),
    screwRing: /** @type {HTMLSelectElement} */ ($('screw-count')).value === '8ring',
    holeType: /** @type {any} */ (/** @type {HTMLSelectElement} */ ($('hole-type')).value),
    keyholeDir: /** @type {any} */ (/** @type {HTMLSelectElement} */ ($('keyhole-dir')).value),
    ventWindows: /** @type {HTMLInputElement} */ ($('vent-windows')).checked,
    mount: mountSel.value,
    split: /** @type {HTMLSelectElement} */ ($('split')).value,
    ballMake: /** @type {HTMLInputElement} */ ($('ball-make')).checked,
    ballBase: /** @type {HTMLSelectElement} */ ($('ball-base')).value,
    plugRoom: num('plug-room'),
    mountPattern: patternsText(/** @type {HTMLSelectElement} */ ($('mount-pattern')).value).filter((p, _, all) => mountSel.value !== 'monitor' || p === Math.max(...all)),
    standoffs: { tl: num('so-tl'), tr: num('so-tr'), bl: num('so-bl'), br: num('so-br') },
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
    const asm = state.vesaWall ? buildAssembly(wasm, base, null, o) : buildLayout(wasm, layoutItems(), o);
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
    // standing off the wall (on a shelf or on posts), plugs in its back have room behind it
    const off = placed.min[2] > parseFloat(/** @type {HTMLInputElement} */ ($('plate')).value) + 4;
    for (const z of placed.zones) (by[z.kind] ??= []).push(off && z.side === 'wall' ? 'into the room behind it' : SIDE_LABEL[z.side]);
    const parts = [];
    if (by.ports || by.power) parts.push(`cables exit ${[...new Set([...(by.ports ?? []), ...(by.power ?? [])])].join(' and ')}`);
    if (by.antenna) parts.push(`antennas ${[...new Set(by.antenna)].join(' and ')}`);
    if (by.vent) parts.push(`vents ${[...new Set(by.vent)].join(' and ')}`);
    const who = asm.placed.length > 1 ? `${shortOf(placed.device)}: ` : '';
    if (parts.length) li('ok', who + (parts.join('; ') + '. Those sides are left open.').replace(/^./, (c) => (who ? c : c.toUpperCase())));
    if (!placed.device.sizeConfirmed) li('warn', `${placed.device.name}: the size isn’t confirmed by the maker, so measure it before printing.`);
    if (placed.zones.some((z) => z.side === 'wall' && z.kind !== 'vent' && !(off && (z.kind === 'ports' || z.kind === 'power' || z.kind === 'button')))) li('warn', `${who}something other than vents is on the face against the wall.`);
    if (placed.zones.some((z) => z.side === 'out' && (z.kind === 'ports' || z.kind === 'power'))) li('wip', `${who}ports face out from the wall, so cables stick straight out.`);
  });
  const sc = SCREWS[/** @type {keyof typeof SCREWS} */ (state.screw)];
  const holes = asm.base.holes?.length ?? 0;
  const keyed = !state.vesaWall && (o.holeType === 'keyhole' || o.holeType === 'double');
  if (keyed) li('ok', `${holes} keyhole slots. Drive ${holes} pan-head screws (about #8 or M4) into the wall, leaving the heads about 7 mm out, hang the bracket on them, let it drop onto the narrow slots, then tighten the screws so the heads sit down in the recesses.`);
  else if (o.mount === 'wall' || state.vesaWall) li('ok', `${holes} wall screws, ${sc.label}${o.holeType === 'slot' ? ', in slots so you can slide it level' : ''}.${(o.screws === 'hidden' || o.screws === 'inside' || o.screws === 'both') && !state.vesaWall ? ' Screw the bracket up first; the device covers the inside screws.' : ''}`);
  else if (o.mount === 'ball') li('warn', 'Held by a 17 mm ball: it may be weak with heavy gear.');
  else li('ok', `${holes} M4 holes on the VESA ${(o.mountPattern ?? []).join(' and ')} pattern.`);
  for (const n of asm.notes) li('wip', n);
  // the split choice under the preview only matters with more than one device on the wall
  const onWall = 1 + state.items.filter((it) => it.level === 1).length;
  const bar = /** @type {HTMLElement} */ (document.querySelector('.split-bar'));
  bar.hidden = onWall < 2 || state.vesaWall;
  const wb = bounds(asm.parts[0].positions);
  const big = Math.max(wb.max[0] - wb.min[0], wb.max[1] - wb.min[1]);
  $('split-note').textContent = o.split === 'full' || o.mount !== 'wall'
    ? `${Math.round(big)} mm across${big > BED.bedX ? ', too big for the 270 mm bed' : ', fits the bed'}.`
    : `${onWall} pieces, one per device.`;
}

$('btn-export').addEventListener('click', async () => {
  if (!state.last) return;
  const { asm } = state.last;
  const title = state.vesaWall ? 'VESA wall plate' : state.items.length ? asm.parts[0].name.replace(/ wall (plate|bracket)$/, ' mount') : `${state.device.name.replace(/ \(edited\)$/, '')} bracket`;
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
  for (const el of document.querySelectorAll('.side input[type=range][id], #ear-axis, #wall-vesa-pattern, #mount, #mount-pattern, #split, #ball-base, #screw-count, #hole-type, #keyhole-dir')) vals[el.id] = /** @type {HTMLInputElement} */ (el).value;
  const radio = (/** @type {string} */ n) => /** @type {HTMLInputElement} */ (document.querySelector(`input[name=${n}]:checked`)).value;
  return { preset: presetSel.value, vesaWall: state.vesaWall, items: state.items, device: state.device, wallFace: state.wallFace, downFace: state.downFace, screw: state.screw, vals, screws: radio('screws'), hold: radio('hold'), ballMake: /** @type {HTMLInputElement} */ ($('ball-make')).checked };
}
/** @param {any} d */
function restoreState(d) {
  if (!d || !d.device) return;
  presetSel.value = d.preset;
  state.device = d.device;
  state.vesaWall = !!d.vesaWall;
  if (Array.isArray(d.items)) state.items = d.items;
  state.wallFace = d.wallFace;
  state.downFace = d.downFace;
  state.screw = d.screw;
  screwSel.value = d.screw;
  for (const [id, v] of Object.entries(d.vals ?? {})) {
    const el = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
    if (el) { el.value = String(v); el.dispatchEvent(new Event('input')); }
  }
  /** @type {HTMLInputElement} */ ($('ball-make')).checked = !!d.ballMake;
  for (const n of ['screws', 'hold']) {
    const el = /** @type {HTMLInputElement | null} */ (document.querySelector(`input[name=${n}][value=${d[n]}]`));
    if (el) el.checked = true;
  }
  showPlugRoom();
}
const hot = /** @type {any} */ (window).claude?.hot;
try { hot?.snapshot?.(snapshotState); } catch { /* not in an artifact */ }

// ---------- start
setHold(state.device.hold ?? 'wrap');
fillDevice();
showMount();
renderItems();
applyTheme();
if (hot?.ready) {
  try {
    hot.ready((/** @type {any} */ data) => { restoreState(data); fillDevice(); showMount(); showKeyholeDir(); renderItems(); schedule(); });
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
