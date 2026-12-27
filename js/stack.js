/**
 * The whole mount: the wall bracket, and optionally a second level in front of it,
 * either another device's cradle or a VESA plate. The second level prints as its own
 * part (printing it in place would leave a wide bridge in mid-air), rests on the wall
 * bracket, and is held by thin clips that rise beside the bracket's walls, clear of the
 * first device's ports and antennas and never at its slide-in end. No posts, no screws:
 * the four wall screws carry everything.
 */
import { place } from './layout.js';
import { buildBracket, DEFAULTS, CLIP_GAP } from './bracket.js';

/** @typedef {import('./devices.js').Device} Device */
/** @typedef {import('./devices.js').Face} Face */
/** @typedef {import('./layout.js').Placed} Placed */
/** @typedef {import('./bracket.js').BracketOptions} BracketOptions */

/**
 * @typedef {object} TopDevice
 * @property {'device'} kind
 * @property {Device} device
 * @property {Face} wallFace
 * @property {Face} downFace
 * @property {number} dx offset from the first device's center
 * @property {number} dy
 */
/**
 * @typedef {object} TopVesa
 * @property {'vesa'} kind
 * @property {number[]} patterns hole squares in mm, e.g. [75, 100]
 * @property {number} dx
 * @property {number} dy
 */

/**
 * @typedef {object} TopBeside
 * @property {'beside'} kind
 * @property {Device} device
 * @property {Face} wallFace
 * @property {Face} downFace
 * @property {'above'|'below'|'left'|'right'} side where the second device goes
 * @property {number} gap mm between the two cradles
 * @property {number} dx shift along the shared edge
 * @property {number} dy
 */

/**
 * @typedef {object} AssemblyPart
 * @property {string} name
 * @property {Float32Array} positions in its own print frame (z = 0 on the bed)
 * @property {Uint32Array} indices
 * @property {number} lift how far up from the wall it sits when mounted
 * @property {boolean} [flip] turned over when mounted: on the wall its z runs from lift back toward the wall
 * @property {number} [wallRot] how it sits on the wall: turned this far about X (radians), then moved by wallPos
 * @property {number[]} [wallPos]
 */

/**
 * @typedef {object} Assembly
 * @property {AssemblyPart[]} parts
 * @property {Placed[]} placed devices in wall coordinates, for the preview
 * @property {any} base the wall bracket's build result
 * @property {number[][]} posts always empty; kept for older callers
 * @property {any[]} [clips] snap clips holding the second level, when it fits across the first bracket
 * @property {string[]} notes
 * @property {number[]} min bounds of everything on the wall
 * @property {number[]} max
 */

/**
 * @typedef {object} MountItem one device (or VESA plate) in the layout
 * @property {'device'|'vesa'} kind
 * @property {Device} [device]
 * @property {number[]} [patterns] VESA hole squares, for kind 'vesa'
 * @property {Face} [wallFace] the face toward the wall (or toward the device it stacks on)
 * @property {Face} [downFace]
 * @property {number} level 1 = on the wall, 2 or more = stacked in front of the device `on` (worked out from `on`)
 * @property {number | null} [on] for stacked items: the device it stacks on (on the wall or itself stacked)
 * @property {'snap'|'track'|'screw'} [attach] VESA plate: snaps on with clips, slides into a track, or screws on
 * @property {'down'|'left'|'right'} [slide] VESA plate on a track: which way it slides in
 * @property {boolean} [skip] set while building for items that are left out
 * @property {number | null} [next] the item it sits beside (same level, same base); null = lined up on its base
 * @property {'right'|'left'|'above'|'below'} [side] where it sits from `next`
 * @property {'start'|'center'|'end'} [align] beside: lines up bottoms/centers/tops (left or right of it) or
 *   lefts/centers/rights (above or below it); on a base: lefts/centers/rights
 * @property {'start'|'center'|'end'} [alignY] on a base: bottoms/centers/tops
 * @property {number} [gap] mm between it and `next`
 * @property {number} [dx] extra shift
 * @property {number} [dy]
 */

const VESA_PLATE = 6;
const RECESS = 3.2;

/**
 * The old two-level call, kept for the tests and older pages.
 * @param {any} wasm
 * @param {{ device: Device | null, wallFace: Face, downFace: Face, patterns?: number[] }} base   device null = a VESA plate straight on the wall
 * @param {TopDevice | TopVesa | TopBeside | null} top
 * @param {Partial<BracketOptions>} [options]
 * @returns {Assembly}
 */
export function buildAssembly(wasm, base, top, options = {}) {
  const o = { ...DEFAULTS, ...options };
  if (!base.device) return wallVesa(wasm, base.patterns ?? [75, 100], o);
  /** @type {MountItem[]} */
  const items = [{ kind: 'device', device: base.device, wallFace: base.wallFace, downFace: base.downFace, level: 1 }];
  if (top?.kind === 'device') items.push({ kind: 'device', device: top.device, wallFace: top.wallFace, downFace: top.downFace, level: 2, on: 0, next: null, align: 'center', alignY: 'start', dx: top.dx, dy: top.dy });
  else if (top?.kind === 'vesa') items.push({ kind: 'vesa', patterns: top.patterns, level: 2, on: 0, next: null, align: 'center', alignY: 'center', dx: top.dx, dy: top.dy });
  else if (top?.kind === 'beside') items.push({ kind: 'device', device: top.device, wallFace: top.wallFace, downFace: top.downFace, level: 1, next: 0, side: top.side, align: 'center', gap: top.gap, dx: top.dx, dy: top.dy });
  return buildLayout(wasm, items, options);
}

/** @param {number[]} r */
const rcx = (r) => (r[0] + r[2]) / 2;
/** @param {number[]} r */
const rcy = (r) => (r[1] + r[3]) / 2;

/**
 * A rect of size w × h beside `ref`.
 * @param {number[]} ref @param {number} w @param {number} h
 * @param {'right'|'left'|'above'|'below'} side @param {'start'|'center'|'end'} align @param {number} gap
 */
function rectBeside(ref, w, h, side, align, gap) {
  let x0, y0;
  if (side === 'right' || side === 'left') {
    x0 = side === 'right' ? ref[2] + gap : ref[0] - gap - w;
    y0 = align === 'start' ? ref[1] : align === 'end' ? ref[3] - h : rcy(ref) - h / 2;
  } else {
    y0 = side === 'above' ? ref[3] + gap : ref[1] - gap - h;
    x0 = align === 'start' ? ref[0] : align === 'end' ? ref[2] - w : rcx(ref) - w / 2;
  }
  return [x0, y0, x0 + w, y0 + h];
}

/**
 * A rect of size w × h lined up on `ref`.
 * @param {number[]} ref @param {number} w @param {number} h
 * @param {'start'|'center'|'end'} ax @param {'start'|'center'|'end'} ay
 */
function rectOn(ref, w, h, ax, ay) {
  const x0 = ax === 'start' ? ref[0] : ax === 'end' ? ref[2] - w : rcx(ref) - w / 2;
  const y0 = ay === 'start' ? ref[1] : ay === 'end' ? ref[3] - h : rcy(ref) - h / 2;
  return [x0, y0, x0 + w, y0 + h];
}

/** @param {number[]} a @param {number[]} b */
const overlaps = (a, b) => a[0] < b[2] - 0.05 && b[0] < a[2] - 0.05 && a[1] < b[3] - 0.05 && b[1] < a[3] - 0.05;

/** @param {MountItem} it */
const shortName = (it) => it.kind === 'vesa' ? 'VESA plate' : /** @type {Device} */ (it.device).name.replace(/ \(edited\)$/, '').replace(/ \(.*\)$/, '');

/**
 * Footprint size of an item's cradle (device plus fit and walls), and the device box centered on 0.
 * @param {MountItem} it @param {BracketOptions} o
 */
function footprint(it, o) {
  if (it.kind === 'vesa') {
    const s = Math.max(...(it.patterns ?? [75, 100])) + 24;
    return { w: s, h: s, e: 0 };
  }
  const P = place(/** @type {Device} */ (it.device), { wallFace: /** @type {Face} */ (it.wallFace), downFace: /** @type {Face} */ (it.downFace), z0: 0 });
  const e = o.fit + o.wall;
  return { w: P.max[0] - P.min[0] + 2 * e, h: P.max[1] - P.min[1] + 2 * e, e };
}

/**
 * Lay out every item, in order: each one beside an earlier one on its level, or lined up on its base.
 * @param {MountItem[]} items @param {BracketOptions} o @param {(i: number) => number[] | null} baseRect level-2 base rects
 * @param {number | null} on null = the wall row, else the device the stacked ones sit on
 * @param {Map<number, number[]>} rects filled in
 * @param {string[]} notes
 */
function layOut(items, o, baseRect, on, rects, notes) {
  items.forEach((it, i) => {
    if (it.skip) return;
    if (on == null ? it.level !== 1 : it.level === 1 || it.on !== on) return;
    const { w, h } = footprint(it, o);
    const dx = it.dx ?? 0, dy = it.dy ?? 0;
    let r;
    const ref = it.next != null ? rects.get(it.next) : null;
    if (ref) {
      r = rectBeside(ref, w, h, it.side ?? 'right', it.align ?? 'center', it.gap ?? 10);
    } else if (on != null) {
      r = rectOn(/** @type {number[]} */ (baseRect(on)), w, h, it.align ?? 'center', it.alignY ?? 'start');
    } else {
      if (i !== 0) notes.push(`${shortName(it)} had nothing to sit beside, so it’s lined up on ${shortName(items[0])}.`);
      r = i === 0 ? [-w / 2, -h / 2, w / 2, h / 2] : rectBeside(/** @type {number[]} */ (rects.get(0)), w, h, 'right', 'center', 10);
    }
    rects.set(i, [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy]);
  });
}

/**
 * Which items on one level must snap in rather than slide in: a full wrap opens at its top, and the device
 * slides in from there, so another cradle sitting right above that opening blocks it.
 * @param {number[]} ids @param {Map<number, number[]>} rects @param {MountItem[]} items @param {BracketOptions} o
 */
function holdsFor(ids, rects, items, o) {
  /** @type {Map<number, 'wrap'|'snap'>} */
  const hold = new Map();
  for (const i of ids) {
    const r = /** @type {number[]} */ (rects.get(i));
    const slide = r[3] - r[1];
    const blocked = (items[i].hold ?? o.hold) === 'wrap' && ids.some((j) => {
      if (j === i) return false;
      const q = /** @type {number[]} */ (rects.get(j));
      return q[1] >= r[3] - 0.5 && q[1] - r[3] < slide && q[0] < r[2] - 3 && r[0] < q[2] - 3;
    });
    hold.set(i, blocked ? 'snap' : items[i].hold ?? o.hold);
  }
  return hold;
}

/**
 * Ports that point at a neighbour too close for plugs.
 * @param {MountItem[]} items @param {Map<number, Placed>} placed @param {Map<number, number[]>} rects @param {string[]} notes
 */
function checkNeighbours(items, placed, rects, notes) {
  const facing = { right: ['right', 'left'], left: ['left', 'right'], above: ['up', 'down'], below: ['down', 'up'] };
  items.forEach((it, i) => {
    if (it.next == null || !rects.get(it.next)) return;
    const a = placed.get(it.next), b = placed.get(i);
    const [fa, fb] = facing[it.side ?? 'right'];
    const gap = it.gap ?? 10;
    const busy = (/** @type {Placed | undefined} */ P, /** @type {string} */ f) => P?.zones.some((z) => z.side === f && (z.kind === 'ports' || z.kind === 'power' || z.kind === 'antenna'));
    if (gap < 45 && (busy(a, fa) || busy(b, fb))) notes.push(`${shortName(items[it.next])} and ${shortName(it)} have ports or antennas facing each other; widen the gap to about 45 mm so plugs fit.`);
  });
  for (const [i, r] of rects) for (const [j, q] of rects) {
    if (j <= i) continue;
    const same = items[i].level === items[j].level && (items[i].level === 1 || items[i].on === items[j].on);
    if (same && overlaps(r, q)) notes.push(`${shortName(items[i])} and ${shortName(items[j])} overlap; move one of them.`);
  }
}

/** @param {any} wasm @param {{ positions: Float32Array, indices: Uint32Array }} r @param {(m: any) => any} keep */
function toManifold(wasm, r, keep) {
  const me = new wasm.Mesh({ numProp: 3, vertProperties: r.positions, triVerts: r.indices });
  me.merge();
  return keep(new wasm.Manifold(me));
}

/** @param {any} m */
function fromManifold(m) {
  const mesh = m.getMesh();
  const np = mesh.numProp;
  const V = mesh.vertProperties.length / np;
  const positions = new Float32Array(V * 3);
  for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * np + k];
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

/**
 * Clips that hold a stacked part on one wall cradle. They rise beside the cradle's walls, never at its top end;
 * where the stacked part reaches past the cradle, they come up through slots in its plate.
 * @param {Placed} P0 @param {number[]} outer the cradle's outer edges @param {number[]} T the stacked part's footprint
 * @param {number} restZ where the stacked part rests @param {number} plate its plate thickness if nothing is slotted
 * @param {boolean} vesa @param {'wrap'|'snap'} hold @param {BracketOptions} o @param {string[]} notes
 */
function chooseClips(P0, outer, T, restZ, plate, vesa, hold, o, notes, mode = { attach: 'snap', slide: 'down' }) {
  const [ox0, oy0, ox1, oy1] = outer;
  const over = { left: T[0] < ox0 - 0.01, right: T[2] > ox1 + 0.01, down: T[1] < oy0 - 0.01, up: T[3] > oy1 + 0.01 };
  let attach = mode.attach;
  /** @type {('left'|'right'|'down'|'up')[]} */
  const trackSides = mode.slide === 'down' ? ['left', 'right'] : ['down', 'up'];
  if (attach === 'track' && trackSides.some((sd) => over[sd])) {
    notes.push(`The stacked part is ${mode.slide === 'down' ? 'wider' : 'taller'} than the bracket under it, so its edges can’t ride in a track ${mode.slide === 'down' ? 'down the sides' : 'along the top and bottom'}; it snaps on with clips instead.${mode.slide === 'down' ? '' : ' Sliding down may fit.'}`);
    attach = 'snap';
  }
  /** @param {'left'|'right'|'down'|'up'} side @param {boolean} [overVents] @param {boolean} [corner] */
  const placeOn = (side, overVents = false, corner = false) => {
    const w = corner ? 8 : 12, marg = corner ? 1.5 : o.margin + 1, end = corner ? 0.5 : 3;
    const vert = side === 'left' || side === 'right';
    const ok = (/** @type {number} */ a) => !P0.zones.some((z) => z.side === side && !(overVents && z.kind === 'vent') &&
      (vert ? a + w / 2 + marg > z.min[1] && a - w / 2 - marg < z.max[1] : a + w / 2 + marg > z.min[0] && a - w / 2 - marg < z.max[0]));
    const lo = (vert ? oy0 : ox0) + w / 2 + end, hi = (vert ? oy1 : ox1) - w / 2 - end;
    const out = [];
    const starts = corner ? [[lo, 1], [hi, -1]] : [[lo + (hi - lo) * 0.12, 1], [hi - (hi - lo) * 0.12, -1]];
    for (const [want, dir] of starts) {
      const a = slide(want, lo, hi, ok, dir);
      if (a !== null && !out.some((b) => Math.abs(b - a) < w + 4)) out.push(a);
    }
    return out.map((a) => ({ side, a, w, plateTop: 0 }));
  };
  /** @type {('left'|'right'|'down'|'up')[]} */
  const allowed = attach === 'track' ? trackSides : ['left', 'right', 'down'];
  const pick = (/** @type {boolean} */ overVents, corner = false) => allowed.flatMap((sd) => placeOn(sd, overVents, corner));
  const paired = (/** @type {{ side: string }[]} */ c) => {
    const sd = new Set(c.map((x) => x.side));
    return (sd.has('left') && sd.has('right')) || (sd.has('down') && sd.has('up'));
  };
  let clips = pick(false);
  if (!paired(clips)) {
    const more = pick(true);
    if (paired(more) || more.length > clips.length) {
      clips = more;
      notes.push('Some clips stand beside the side vents, since those sides have no free spot; each arm covers only a thin strip of them.');
    }
  }
  if (!paired(clips)) {
    const narrow = pick(true, true);
    if (paired(narrow)) {
      clips = narrow;
      notes.push('The edges are busy almost end to end, so narrow clips sit right at the corners of the wall bracket.');
    }
  }
  // with snap-in holding the device presses in from the front, so the top end is free for clips as a last resort
  if (!paired(clips) && hold === 'snap') {
    const up = [...pick(true, true), ...placeOn('up', true, true)];
    if (paired(up)) clips = up;
  }
  if (attach === 'track' && !paired(clips) && !(mode.slide !== 'down' && paired([...clips, ...placeOn('up', true, true)]))) {
    notes.push(`There’s no free spot for hooks on both ${mode.slide === 'down' ? 'sides' : 'the top and bottom'} of the bracket under it, so the stacked part snaps on with clips instead.`);
    return chooseClips(P0, outer, T, restZ, plate, vesa, hold, o, notes, { attach: 'snap', slide: 'down' });
  }
  if (attach === 'track' && mode.slide !== 'down' && !paired(clips)) clips = [...clips, ...placeOn('up', true, true)];
  if (attach !== 'snap' && clips.length) return trackOrScrew(clips, attach, mode.slide, outer, T, restZ, plate);
  if (!clips.length) notes.push(hold === 'wrap'
    ? 'Every free edge is ports or antennas, and the top end has to stay open for the device to slide in, so there’s nowhere for clips. Choose snap in, shift the stacked part, or turn a device.'
    : 'Every edge is ports or antennas, so there’s nowhere for clips. Shift the stacked part or turn a device.');
  else if (!paired(clips)) notes.push('Only one side has room for clips, so the stacked part is held on that side alone. Shift it, or turn a device, to free another side.');
  const slotted = clips.some((c) => over[c.side]);
  const thick = slotted && !vesa ? plate + 3 : plate;
  for (const c of clips) c.plateTop = restZ + thick - (over[c.side] ? RECESS : 0);
  const plain = new Set(clips.filter((c) => !over[c.side]).map((c) => c.side));
  const g = CLIP_GAP - 0.2;
  const has = (/** @type {string} */ sd) => clips.some((c) => c.side === sd);
  const plateRect = [
    plain.has('left') ? ox0 - g : Math.min(T[0], ox0 - (over.left || has('left') ? 5 : 0)),
    plain.has('down') ? oy0 - g : Math.min(T[1], oy0 - (over.down || has('down') ? 5 : 0)),
    plain.has('right') ? ox1 + g : Math.max(T[2], ox1 + (over.right || has('right') ? 5 : 0)),
    plain.has('up') ? oy1 + g : Math.max(T[3], oy1),
  ];
  return { clips, over, slotted, thick, plateRect, attach: 'snap', holes: [], notches: [] };
}

/**
 * Hooks for a track, or tabs for screws, at the spots chooseClips found.
 * Track: rigid hooks over the stacked part's edges; the hook at the far end of each side is closed, and the plate's
 * edge is cut back beyond it so the closed end stops it. Screw: a solid tab outside the wall with a pilot hole, and a
 * countersunk hole in the plate above it.
 * @param {any[]} clips @param {'track'|'screw'} attach @param {'down'|'left'|'right'} slide
 * @param {number[]} outer @param {number[]} T @param {number} restZ @param {number} plate
 */
function trackOrScrew(clips, attach, slide, outer, T, restZ, plate) {
  const [ox0, oy0, ox1, oy1] = outer;
  const edge = (/** @type {string} */ sd) => (sd === 'left' ? ox0 : sd === 'right' ? ox1 : sd === 'down' ? oy0 : oy1);
  const inward = (/** @type {string} */ sd) => (sd === 'left' || sd === 'down' ? 1 : -1);
  const has = (/** @type {string} */ sd) => clips.some((c) => c.side === sd);
  const thick = plate;
  /** @type {{ x: number, y: number, d: number, head: number }[]} */
  const holes = [];
  /** @type {number[][]} */
  const notches = [];
  const out = attach === 'track' ? CLIP_GAP - 0.2 : 8.5; // how far the plate reaches past the wall on a side with hooks or tabs
  const plateRect = [
    has('left') ? Math.min(T[0], ox0 - out) : Math.min(T[0], ox0),
    has('down') ? Math.min(T[1], oy0 - out) : Math.min(T[1], oy0),
    has('right') ? Math.max(T[2], ox1 + out) : Math.max(T[2], ox1),
    has('up') ? Math.max(T[3], oy1 + out) : Math.max(T[3], oy1),
  ];
  if (attach === 'track') {
    plateRect[0] = has('left') ? ox0 - out : plateRect[0];
    plateRect[2] = has('right') ? ox1 + out : plateRect[2];
    if (slide !== 'down') { plateRect[1] = oy0 - out; plateRect[3] = oy1 + out; }
  }
  const far = slide === 'right' ? 'hi' : 'lo'; // the end it slides toward
  for (const c of clips) {
    c.type = attach === 'track' ? 'hook' : 'screw';
    c.plateTop = restZ + thick;
    c.z0 = restZ;
    const e = edge(c.side), sg = inward(c.side), vert = c.side === 'left' || c.side === 'right';
    const at = (/** @type {number} */ n, /** @type {number} */ a) => (vert ? { x: n, y: a } : { x: a, y: n });
    if (attach === 'screw') holes.push({ ...at(e - sg * 3.8, c.a), d: 3.4, head: 6.6 });
  }
  if (attach === 'track') {
    for (const sd of new Set(clips.map((c) => c.side))) {
      const mine = clips.filter((c) => c.side === sd).sort((a, b) => a.a - b.a);
      const stopC = far === 'lo' ? mine[0] : mine[mine.length - 1];
      stopC.stop = far;
      const e = edge(sd), sg = inward(sd), vert = sd === 'left' || sd === 'right';
      const n0 = e - sg * 2, n1 = e + sg * 4.6;
      const [a0, a1] = far === 'lo'
        ? [(vert ? plateRect[1] : plateRect[0]) - 1, stopC.a - stopC.w / 2 + 2.8]
        : [stopC.a + stopC.w / 2 - 2.8, (vert ? plateRect[3] : plateRect[2]) + 1];
      const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
      notches.push(vert ? [lo, a0, hi, a1] : [a0, lo, a1, hi]);
    }
    if (slide !== 'down') {
      // a lock screw through the hook nearest the open end, into the plate
      const mine = clips.filter((c) => c.side === 'down').sort((a, b) => a.a - b.a);
      const lockC = far === 'lo' ? mine[mine.length - 1] : mine[0];
      if (lockC) {
        lockC.lock = true;
        holes.push({ x: lockC.a, y: oy0 + 2, d: 2.5, head: 0 });
      }
    }
  }
  return { clips, over: { left: false, right: false, down: false, up: false }, slotted: false, thick, plateRect, attach, holes, notches };
}

/**
 * Holes and notches cut through a stacked part's plate.
 * @param {any} wasm @param {{ positions: Float32Array, indices: Uint32Array }} part
 * @param {{ x: number, y: number, d: number, head: number }[]} holes @param {number[][]} notches @param {number} t plate thickness
 */
function cutPlate(wasm, part, holes, notches, t) {
  if (!holes.length && !notches.length) return part;
  const { Manifold } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  try {
    const m = toManifold(wasm, part, keep);
    const cuts = [];
    for (const h of holes) {
      cuts.push(keep(Manifold.cylinder(t + 2, h.d / 2, h.d / 2, 32).translate([h.x, h.y, -1])));
      if (h.head > h.d) {
        const depth = (h.head - h.d) / 2;
        cuts.push(keep(Manifold.cylinder(depth + 0.01, h.d / 2, h.head / 2, 32).translate([h.x, h.y, t - depth])));
      }
    }
    for (const [x0, y0, x1, y1] of notches) cuts.push(keep(Manifold.cube([x1 - x0, y1 - y0, t + 2]).translate([x0, y0, -1])));
    return fromManifold(keep(m.subtract(keep(Manifold.union(cuts)))));
  } finally {
    for (const x of trash) try { x.delete(); } catch { /* freed */ }
  }
}

/**
 * Any number of devices: some flat on the wall on one shared plate, others stacked in front of them on parts that
 * clip, slide or screw on. Anything stacked can carry more stacked in front of it, as deep as you like; a VESA plate
 * carries nothing. Only the four (or more) wall screws hold anything to the wall.
 * @param {any} wasm
 * @param {MountItem[]} items0 item 0 is the main wall device
 * @param {Partial<BracketOptions>} [options]
 * @returns {Assembly}
 */
export function buildLayout(wasm, items0, options = {}) {
  const o = { ...DEFAULTS, ...options };
  // a ball mount's dovetail slot needs a thicker back plate
  if (o.mount === 'ball') o.plate = Math.max(o.plate, 8);
  // keyhole slots need a pocket behind for the screw heads, and plastic over it
  /** @type {string[]} */
  const early = [];
  if ((o.holeType === 'keyhole' || o.holeType === 'double') && (!o.mount || o.mount === 'wall') && o.plate < 6) {
    o.plate = 6;
    early.push('The back plate is 6 mm thick so the screw heads sit down in the recess along each keyhole slot.');
  }
  const { Manifold } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  /** @type {string[]} */
  const notes = [...early];
  try {
    // each stacked item's depth follows the chain of what it stacks on
    const items = items0.map((it) => ({ ...it }));
    items.forEach((it, i) => {
      if (i === 0) { it.level = 1; return; }
      if (it.level === 1 || it.on == null) {
        it.level = 1;
        if (it.kind === 'vesa') { it.skip = true; notes.push('A VESA plate goes in front of a device, so it’s left out of the wall row.'); }
        return;
      }
      const b = items[it.on];
      if (!b || it.on >= i || b.skip || b.kind !== 'device') {
        it.skip = true;
        notes.push(b?.kind === 'vesa' ? `Nothing stacks on a VESA plate, so ${shortName(it)} is left out.` : `${shortName(it)} isn’t stacked on a device, so it’s left out.`);
        return;
      }
      if (b.level === 1 && (b.hold ?? o.hold) === 'shelf') {
        it.skip = true;
        notes.push(`${shortName(b)} sits on a shelf and lifts out from the top, so nothing stacks on it; ${shortName(it)} is left out.`);
        return;
      }
      it.level = b.level + 1;
    });
    const wallIds = items.map((it, i) => (it.level === 1 && it.kind === 'device' && !it.skip ? i : -1)).filter((i) => i >= 0);

    /** @type {Map<number, number[]>} */
    const rects = new Map();
    layOut(items, o, () => null, null, rects, notes);
    const hold1 = holdsFor(wallIds, rects, items, o);
    if (wallIds.some((i) => hold1.get(i) !== (items[i].hold ?? o.hold))) notes.push('A device with another one right above its top end snaps in, since it can’t slide in from the top there.');
    const single = wallIds.length === 1;

    /** @type {Map<number, Placed>} */
    const placed = new Map();
    /** @type {AssemblyPart[]} */
    const topParts = [];
    /** @type {any[]} */
    const allClips = [];

    /**
     * One device's cradle, and everything stacked in front of it (built and added to topParts on the way).
     * @param {number} i the device @param {Placed} P placed in its part's own frame @param {any} bo its bracket options
     * @param {number} lift how far its part sits from the wall @param {string} prefix for its notes
     * @returns {any} its cradle, with clips, hooks or screw tabs if something stacks on it
     */
    const cradleFor = (i, P, bo, lift, prefix) => {
      const it = items[i];
      const stackIds = items.map((s, k) => (!s.skip && s.level > 1 && s.on === i ? k : -1)).filter((k) => k >= 0);
      const vesaIds = stackIds.filter((k) => items[k].kind === 'vesa');
      const devIds = stackIds.filter((k) => items[k].kind === 'device');
      const v0 = vesaIds.length ? items[vesaIds[0]] : null;
      const mode = { attach: v0?.attach ?? 'snap', slide: v0?.slide ?? 'down' };
      let first = buildBracket(wasm, P, bo);
      if (!stackIds.length) {
        notes.push(...first.notes.map((n) => prefix + n));
        return first;
      }
      const outer = first.info.outer;
      layOut(items, o, () => outer, i, rects, notes);
      const T = stackIds.map((k) => /** @type {number[]} */ (rects.get(k))).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      const vesa = vesaIds.length > 0;
      const plateT = vesa ? VESA_PLATE : o.plate;
      let stackNotes = [];
      let cc = chooseClips(P, outer, T, first.max[2] + 0.2, plateT, vesa, 'snap', o, stackNotes, mode);
      if (cc.attach === 'track' && mode.slide !== 'down' && bo.hold === 'wrap') {
        // the track runs across the top end, so the device under it can't slide in there: it snaps in instead
        bo = { ...bo, hold: 'snap' };
        first = buildBracket(wasm, P, bo);
        stackNotes = [];
        cc = chooseClips(P, outer, T, first.max[2] + 0.2, plateT, vesa, 'snap', o, stackNotes, mode);
        notes.push(`${shortName(it)} snaps in rather than sliding in, since the sideways track runs across its top end.`);
      } else if (bo.hold === 'wrap') {
        const sideways = mode.attach === 'track' && mode.slide !== 'down';
        const why = sideways ? stackNotes.filter((n) => /instead/.test(n)) : [];
        stackNotes = [...why];
        cc = chooseClips(P, outer, T, first.max[2] + 0.2, plateT, vesa, bo.hold, o, stackNotes, sideways ? { attach: 'snap', slide: 'down' } : mode);
      }
      notes.push(...first.notes.map((n) => prefix + n));
      const restZ = first.max[2] + 0.2;
      notes.push(...stackNotes.map((n) => prefix + n));
      const withClips = buildBracket(wasm, P, { ...bo, clips: cc.clips });
      allClips.push(...cc.clips);
      const windows = P.zones
        .filter((z) => z.side === 'out')
        .map((z) => [z.min[0] - o.margin, z.min[1] - o.margin, z.max[0] + o.margin, z.max[1] + o.margin]);

      const ms = [];
      const hold2 = holdsFor(devIds, rects, items, o);
      for (const k of devIds) {
        const s = items[k];
        const sr = /** @type {number[]} */ (rects.get(k));
        const at = { wallFace: /** @type {Face} */ (s.wallFace), downFace: /** @type {Face} */ (s.downFace), x: rcx(sr), y: rcy(sr) };
        const Pk = place(/** @type {Device} */ (s.device), { ...at, z0: cc.thick });
        const res = cradleFor(k, Pk, { ...o, hold: /** @type {any} */ (hold2.get(k)), plate: cc.thick, screws: 'none', plateRect: cc.plateRect, windows }, lift + restZ, `${shortName(s)}: `);
        ms.push(toManifold(wasm, res, keep));
        placed.set(k, place(/** @type {Device} */ (s.device), { ...at, z0: lift + restZ + cc.thick }));
      }
      if (vesa) {
        if (!devIds.length) ms.push(toManifold(wasm, vesaPlate(wasm, cc.plateRect, [], [0, 0], [], windows), keep));
        const cuts = vesaIds.map((k) => {
          const vr = /** @type {number[]} */ (rects.get(k));
          return vesaCuts(wasm, items[k].patterns ?? [75, 100], [rcx(vr), rcy(vr)], cc.thick, keep);
        }).flat();
        let m = keep(Manifold.union(ms));
        if (cuts.length) m = keep(m.subtract(keep(Manifold.union(cuts))));
        ms.length = 0;
        ms.push(m);
        notes.push('The VESA plate takes M4 screws; drop an M4 nut into each pocket on its back before it goes on.');
      }
      let part = fromManifold(keep(Manifold.union(ms)));
      const names = stackIds.map((k) => (items[k].kind === 'vesa' ? `VESA ${(items[k].patterns ?? [75, 100]).join(' and ')} plate` : shortName(items[k])));
      const name = devIds.length ? `${names.join(' and ')} stacked cradle` : names.join(' and ');
      const on = shortName(it);
      if (cc.attach === 'snap') {
        if (cc.clips.length) part = slotForClips(wasm, part, cc.clips, cc.over, outer, cc.thick, RECESS, o.snap);
        if (cc.slotted) notes.push(`The stacked part reaches past ${on}’s bracket, so it rests on it and the clips there come up through slots in its plate, hooking into shallow pockets below where its device lies.`);
        if (cc.clips.length) notes.push(`Print the stacked part on its own. It presses onto ${on}’s bracket and ${cc.clips.length} clips snap over it, so it needs no screws.${bo.hold === 'wrap' ? ` The top end stays clear, so ${on} still slides in and out with it on.` : ''}`);
      } else {
        part = cutPlate(wasm, part, cc.holes, cc.notches, cc.thick);
        if (cc.attach === 'track') {
          const from = { down: 'from the top and slides down', left: 'from the right and slides left', right: 'from the left and slides right' }[mode.slide];
          notes.push(`${name} goes on ${from} along ${cc.clips.length} hooks on ${on}’s bracket until it stops at the far hooks.${mode.slide === 'down' ? ' Its own weight keeps it seated.' : ' A short M3 screw down through the hole in the hook at the open end locks it.'}${bo.hold === 'wrap' && mode.slide === 'down' ? ` The top end stays clear, so ${on} still slides in and out under it.` : ''}`);
        } else {
          notes.push(`${name} screws onto ${cc.clips.length} tabs on ${on}’s bracket with M3 flat-head screws about ${Math.round(cc.thick + 8)} mm long, through the countersunk holes near its edges.`);
        }
      }
      topParts.push({ name, positions: part.positions, indices: part.indices, lift: lift + restZ });
      return withClips;
    };

    /** @type {any[]} */
    const cradles = [];
    /** @type {any} */
    let base0 = null;
    for (const i of wallIds) {
      const it = items[i];
      const r = /** @type {number[]} */ (rects.get(i));
      const pose = { wallFace: /** @type {Face} */ (it.wallFace), downFace: /** @type {Face} */ (it.downFace), x: rcx(r), y: rcy(r) };
      let P = place(/** @type {Device} */ (it.device), { ...pose, z0: o.plate });
      // on a shelf, a device with plugs in its back stands off the wall far enough for them
      if ((hold1.get(i) === 'shelf' || (it.device.plugRoom ?? 0) > 0) && P.zones.some((z) => z.side === 'wall' && (z.kind === 'ports' || z.kind === 'power'))) {
        P = place(/** @type {Device} */ (it.device), { ...pose, z0: o.plate + (hold1.get(i) === 'shelf' ? o.plugRoom ?? 30 : /** @type {number} */ (it.device.plugRoom)) });
      }
      placed.set(i, P);
      const mounted = o.mount && o.mount !== 'wall';
      const bo = { ...o, hold: /** @type {'wrap'|'snap'|'shelf'} */ (hold1.get(i)), screws: mounted ? 'frame' : it.screws ?? o.screws, screwCount: it.screwCount ?? o.screwCount, screwRing: it.screwCount != null ? !!it.screwRing : o.screwRing, earAxis: it.earAxis ?? o.earAxis };
      const res = cradleFor(i, P, bo, 0, single || i === wallIds[0] ? '' : `${shortName(it)}: `);
      cradles.push(res);
      if (i === wallIds[0]) base0 = res;
    }

    // the wall part: one cradle on its own, or every cradle on one shared back plate
    /** @type {AssemblyPart} */
    let wallPart;
    /** @type {number[][]} */
    let holes;
    /** @type {AssemblyPart[]} the other wall pieces, when the wall part is split */
    const splitParts = [];
    if (single) {
      wallPart = { name: `${shortName(items[wallIds[0]])} wall bracket`, positions: base0.positions, indices: base0.indices, lift: 0 };
      holes = base0.holes;
    } else {
      const outers = cradles.map((c) => c.info.outer);
      // how each declared pair is joined: 1, 2 or 3 bars, or solid across the gap
      /** @type {Map<string, number|'solid'>} */
      const joins = new Map();
      wallIds.forEach((i, a) => {
        const it = items[i];
        if (it.next == null) return;
        const b = wallIds.indexOf(it.next);
        if (b >= 0) joins.set(`${Math.min(a, b)}-${Math.max(a, b)}`, it.bars ?? 2);
      });
      const mounted = o.mount && o.mount !== 'wall';
      const split = mounted ? 'full' : o.split ?? 'full';
      if (mounted && o.split && o.split !== 'full') notes.push('A VESA mount stays in one piece, since its X ties the brackets together.');
      const shared = sharedPlate(wasm, cradles, outers, o, keep, joins, split);
      notes.push(...shared.notes);
      if (shared.parts.length === 1) {
        wallPart = { name: `${wallIds.map((i) => shortName(items[i])).join(' and ')} wall plate`, positions: shared.parts[0].positions, indices: shared.parts[0].indices, lift: 0 };
      } else {
        wallPart = { name: `${shortName(items[wallIds[0]])} wall bracket`, positions: shared.parts[0].positions, indices: shared.parts[0].indices, lift: 0 };
        for (let k = 1; k < shared.parts.length; k++) splitParts.push({ name: `${shortName(items[wallIds[k]])} wall bracket`, positions: shared.parts[k].positions, indices: shared.parts[k].indices, lift: 0 });
      }
      holes = shared.holes;
    }
    /** @type {AssemblyPart[]} */
    const behind = [];
    let backZ = 0;
    if (o.mount === 'ball') {
      const outers = cradles.map((c) => c.info.outer);
      const bm = ballMount(wasm, wallPart, outers, o);
      wallPart = { ...wallPart, name: wallPart.name.replace(/ wall (bracket|plate)$/, ' ball mount'), positions: bm.positions, indices: bm.indices };
      holes = [];
      notes.push(...bm.notes);
      behind.push(...bm.extra);
      backZ = bm.backZ;
    } else if (o.mount && o.mount !== 'wall') {
      const outers = cradles.map((c) => c.info.outer);
      const vm = vesaMount(wasm, wallPart, outers, o);
      wallPart = { ...wallPart, name: wallPart.name.replace(/ wall (bracket|plate)$/, o.mount === 'arm' ? ' VESA mount' : ' monitor mount'), positions: vm.positions, indices: vm.indices };
      holes = vm.holes;
      notes.push(...vm.notes);
      if (vm.standoff) { behind.push(vm.standoff); backZ = vm.backZ; }
    }
    checkNeighbours(items, placed, rects, notes);
    const wb = bounds2(wallPart.positions);
    const span = Math.max(wb.max[0] - wb.min[0], wb.max[1] - wb.min[1]);
    if (span > 270 && !splitParts.length) notes.push(`The wall part is ${Math.round(span)} mm long, too big for a 270 mm bed in one piece. Choosing a split under the preview prints each device’s bracket on its own.`);

    const parts = [wallPart, ...splitParts, ...topParts, ...behind];
    const min = [Infinity, Infinity, backZ], max = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) {
      const b = bounds2(p.positions);
      for (let k = 0; k < 2; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
      if (!p.flip && p.wallRot == null) max[2] = Math.max(max[2], b.max[2] + p.lift);
    }
    const order = [...placed.keys()].sort((a, b) => a - b);
    return {
      parts,
      placed: order.map((k) => /** @type {Placed} */ (placed.get(k))),
      base: { ...base0, holes },
      posts: [],
      clips: allClips,
      notes: [...new Set(notes)],
      min,
      max,
      backZ,
      rects: items.map((_, k) => rects.get(k) ?? null),
    };
  } finally {
    for (const t of trash) try { t.delete(); } catch { /* freed */ }
  }
}

/** @param {Float32Array} p */
function bounds2(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { const v = p[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max };
}

/**
 * Cut a slot for each clip's arm through the top part's plate, and a shallow pocket for its hook.
 * Coordinates match bracket.js's clip arms.
 * @param {any} wasm
 * @param {{ positions: Float32Array, indices: Uint32Array }} part in its own frame (plate from z = 0)
 * @param {{ side: string, a: number, w: number }[]} clips
 * @param {Record<string, boolean>} over sides where the part reaches past the bracket: those clips get a slot and a
 *   pocket; the others only a notch where their hook would meet a cradle wall
 * @param {number[]} outer the wall bracket's outer edges
 * @param {number} plate the top part's plate thickness
 * @param {number} recess pocket depth
 * @param {number} snap hook reach
 */
function slotForClips(wasm, part, clips, over, outer, plate, recess, snap) {
  const { Manifold, Mesh } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  try {
    const me = new Mesh({ numProp: 3, vertProperties: part.positions, triVerts: part.indices });
    me.merge();
    let m = keep(new Manifold(me));
    const [ox0, oy0, ox1, oy1] = outer;
    const t = 2.4, gap = CLIP_GAP;
    const cuts = [];
    for (const c of clips) {
      const vert = c.side === 'left' || c.side === 'right';
      const e = c.side === 'left' ? ox0 : c.side === 'right' ? ox1 : c.side === 'down' ? oy0 : oy1;
      const sg = c.side === 'left' || c.side === 'down' ? 1 : -1;
      const inner = e - sg * gap, outerN = inner - sg * t;
      const a0 = c.a - c.w / 2, a1 = c.a + c.w / 2;
      const B = (/** @type {number} */ n0, /** @type {number} */ n1, /** @type {number} */ b0, /** @type {number} */ b1, /** @type {number} */ z0, /** @type {number} */ z1) => {
        const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
        const p = vert ? [lo, b0, z0] : [b0, lo, z0], q = vert ? [hi, b1, z1] : [b1, hi, z1];
        return keep(Manifold.cube([q[0] - p[0], q[1] - p[1], q[2] - p[2]]).translate(p));
      };
      if (over[c.side]) {
        cuts.push(B(outerN - sg * 0.4, inner + sg * 0.4, a0 - 0.5, a1 + 0.5, -1, plate + 1));
        cuts.push(B(outerN - sg * 0.5, e + sg * (snap + 0.8), a0 - 0.8, a1 + 0.8, plate - recess, plate + 1));
      } else {
        cuts.push(B(outerN - sg * 0.5, e + sg * (snap + 0.8), a0 - 0.8, a1 + 0.8, plate - 0.01, plate + snap + 2.5));
      }
    }
    m = keep(m.subtract(keep(Manifold.union(cuts))));
    const mesh = m.getMesh();
    const np = mesh.numProp;
    const V = mesh.vertProperties.length / np;
    const positions = new Float32Array(V * 3);
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * np + k];
    return { positions, indices: new Uint32Array(mesh.triVerts) };
  } finally {
    for (const x of trash) try { x.delete(); } catch { /* freed */ }
  }
}

/**
 * Nearest value to `start` in [lo, hi], moving in `dir`, where ok() holds.
 * @param {number} start @param {number} lo @param {number} hi @param {(v: number) => boolean} ok @param {number} dir
 */
function slide(start, lo, hi, ok, dir) {
  for (let v = start; v >= lo - 1e-6 && v <= hi + 1e-6; v += dir) if (ok(v)) return v;
  return null;
}

/** @param {Float32Array} p */
function boundsZ(p) {
  let z = 0;
  for (let i = 2; i < p.length; i += 3) if (p[i] > z) z = p[i];
  return z;
}

/**
 * The cuts for one VESA pattern set: M4 clearance holes, hex pockets on the back for M4 nuts, and a lightening
 * window inside the smallest square.
 * @param {any} wasm @param {number[]} patterns @param {number[]} center @param {number} t plate thickness @param {(m: any) => any} keep
 */
function vesaCuts(wasm, patterns, center, t, keep) {
  const { Manifold } = wasm;
  const cuts = [];
  for (const p of patterns) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = center[0] + (sx * p) / 2, y = center[1] + (sy * p) / 2;
      cuts.push(keep(Manifold.cylinder(t + 2, 2.25, 2.25, 32).translate([x, y, -1])));
      // M4 nut: 7 mm across flats, plus a little room
      cuts.push(keep(Manifold.cylinder(3.6, 7.4 / Math.sqrt(3), 7.4 / Math.sqrt(3), 6).translate([x, y, -0.01])));
    }
  }
  const inner = Math.min(...patterns) - 18;
  if (inner > 20) cuts.push(keep(Manifold.cube([inner, inner, t + 2]).translate([center[0] - inner / 2, center[1] - inner / 2, -1])));
  return cuts;
}

/**
 * A 17 mm ball mount (the ball itself not included): a dovetail slot in a thick hub on the bracket's back, and two
 * parts to print: the socket, whose dovetail slides up into the slot from below, and the lock ring that screws onto it.
 * The socket's fingers snap over the ball; the ring's top lip squeezes their flared tips to lock it. The socket prints
 * on its own tipped 45° so its layers don't run across the fingers.
 * @param {any} wasm @param {{ positions: Float32Array, indices: Uint32Array }} wall @param {number[][]} outers
 * @param {BracketOptions} o
 */
function ballMount(wasm, wall, outers, o) {
  const { Manifold, CrossSection } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  try {
    const U = outers.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const cx = (U[0] + U[2]) / 2, cy = (U[1] + U[3]) / 2;
    const t = o.plate;
    const box = (/** @type {number[]} */ p0, /** @type {number[]} */ p1) => keep(Manifold.cube([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]).translate(p0));
    const hull = (/** @type {any[]} */ ms) => keep(Manifold.hull(ms));
    // ---- the hub on the bracket, tied to its frame by an X, with the dovetail slot cut from the back
    const hw = 23, hh = 25;
    const hubCs = keep(keep(CrossSection.square([2 * hw - 10, 2 * hh - 10])).offset(5, 'Round', 2, 32));
    const add = [keep(keep(hubCs.extrude(t)).translate([cx - hw + 5, cy - hh + 5, 0]))];
    const W = 14;
    const bar = (/** @type {number[]} */ a, /** @type {number[]} */ b) => hull([keep(Manifold.cylinder(t, W / 2, W / 2, 24).translate([a[0], a[1], 0])), keep(Manifold.cylinder(t, W / 2, W / 2, 24).translate([b[0], b[1], 0]))]);
    const arms = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const reach = Math.min(sx > 0 ? U[2] - cx : cx - U[0], sy > 0 ? U[3] - cy : cy - U[1]);
      arms.push(bar([cx, cy], [cx + sx * reach, cy + sy * reach]));
    }
    const onBracket = keep(Manifold.union(outers.map((r) => box([r[0], r[1], 0], [r[2], r[3], t]))));
    add.push(keep(keep(Manifold.union(arms)).intersect(onBracket)));
    const c = 0.2; // clearance per side
    const slotTop = cy + 16, tongueTop = slotTop - 0.5, low = cy - hh;
    const dz = 4; // dovetail depth
    // open all the way out through the bottom of the bracket, so the socket can slide in from below
    const slot = hull([box([cx - W / 2 - c, U[1] - 10, -1], [cx + W / 2 + c, slotTop, 0]), box([cx - 9 - c, U[1] - 10, dz + c - 0.01], [cx + 9 + c, slotTop, dz + c])]);
    // the socket's top end is cut at 45° so it lies flat on the bed when it prints tipped; the slot's closed end follows
    const by1c = tongueTop - 5;
    const n45 = [0, -Math.SQRT1_2, -Math.SQRT1_2];
    const slotCut = keep(slot.trimByPlane(n45, -(by1c + 0.4) * Math.SQRT1_2));
    let m = keep(keep(toManifold(wasm, wall, keep).add(keep(Manifold.union(add)))).subtract(slotCut));

    // ---- the socket, built where it sits: base plate behind the bracket, dovetail into the slot, cup toward the ball
    const by0 = low, by1 = tongueTop, bcy = (by0 + by1) / 2;
    const tongue = hull([box([cx - W / 2, by0, 0], [cx + W / 2, by1, 0.01]), box([cx - 9, by0, dz - 0.01], [cx + 9, by1, dz])]);
    const base = box([cx - 16, by0, -5], [cx + 16, by1, 0]);
    const neck = box([cx - W / 2, by0, -0.01], [cx + W / 2, by1, 0.01]);
    // the cup in its own frame: axis +z from its foot at z = 0
    const pitch = 3, rT = 11.4, e = 0.8, rIn = 8.65, ballZ = 14, top = 18.5;
    const thread = (/** @type {number} */ grow, /** @type {number} */ z0, /** @type {number} */ z1) =>
      keep(keep(keep(CrossSection.circle(rT + grow, 72)).translate([e, 0])).extrude(z1 - z0, Math.ceil((z1 - z0) * 12), ((z1 - z0) / pitch) * 360)).translate([0, 0, z0]);
    // the twist starts at z0, so both threads use z0 = 2 to stay in step
    const cupParts = [
      keep(Manifold.cylinder(2.01, rT + e, rT + e, 72)),
      thread(0, 2, 8),
      keep(Manifold.cylinder(8.6, 9.9, 9.9, 72).translate([0, 0, 7.9])),
      keep(Manifold.cylinder(2, 9.9, 10.4, 72).translate([0, 0, top - 2])),
    ];
    let cup = keep(Manifold.union(cupParts));
    const cupCuts = [keep(Manifold.sphere(rIn, 64).translate([0, 0, ballZ])), keep(Manifold.cylinder(10, 7.6, 7.6, 48).translate([0, 0, top - 0.5]))];
    for (const ang of [0, 90]) cupCuts.push(keep(keep(Manifold.cube([30, 1.6, top - 9 + 1]).translate([-15, -0.8, 9])).rotate([0, 0, ang])));
    cup = keep(cup.subtract(keep(Manifold.union(cupCuts))));
    // the lock ring in the same frame, screwed down: thread inside, then a bore, then a lip that squeezes the tips
    const r0 = 4.5, r1 = 17.5;
    let ring = keep(Manifold.cylinder(r1 - r0, 15.5, 15.5, 12).translate([0, 0, r0]));
    ring = keep(ring.subtract(keep(Manifold.union([
      thread(0.35, 2, 9),
      keep(Manifold.cylinder(15.5 - 8, 10.75, 10.75, 72).translate([0, 0, 8])),
      keep(Manifold.cylinder(2.01, 10.75, 9.95, 72).translate([0, 0, 15.5])),
      keep(Manifold.cylinder(4, 9.95, 9.95, 72).translate([0, 0, 17])),
    ]))));
    // into place: turned over so the cup points away from the device, foot on the base plate's back
    const place = (/** @type {any} */ x) => keep(keep(x.rotate([180, 0, 0])).translate([cx, bcy, -5]));
    const socketW = keep(keep(Manifold.union([base, neck, tongue, place(cup)])).trimByPlane(n45, -by1c * Math.SQRT1_2));
    const ringW = place(ring);

    /**
     * A part to print, with how it sits on the wall: print positions P, wall = Rx(rot)·P + pos.
     * @param {any} w @param {number} deg rotation about X from wall to print @param {string} name
     */
    const printed = (w, deg, name) => {
      const pm = keep(w.rotate([deg, 0, 0]));
      const bb = pm.boundingBox();
      const d = [-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]];
      const out = fromManifold(keep(pm.translate(d)));
      const th = (-deg * Math.PI) / 180;
      const pos = [-d[0], -(d[1] * Math.cos(th) - d[2] * Math.sin(th)), -(d[1] * Math.sin(th) + d[2] * Math.cos(th))];
      return { name, positions: out.positions, indices: out.indices, lift: 0, wallRot: th, wallPos: pos };
    };
    const bbS = socketW.boundingBox();
    const extra = [printed(socketW, -135, '17 mm ball socket'), printed(ringW, 180, '17 mm ball lock ring')];
    let backZ = bbS.min[2] - 8.5;
    const ballNotes = [];
    if (o.ballMake) {
      const ball = ballPart(wasm, o.ballBase ?? 'tripod', o.mountPattern?.length ? o.mountPattern : [75, 100], keep);
      // on the wall: base behind, ball pointing at the device, its center where the socket holds it
      const pos = [cx, bcy, -5 - ballZ - ball.centerZ];
      extra.push({ name: ball.name, positions: ball.positions, indices: ball.indices, lift: 0, wallRot: 0, wallPos: pos });
      backZ = pos[2];
      ballNotes.push(ball.note);
    }
    return {
      ...fromManifold(m),
      extra,
      backZ,
      notes: [
        'A 17 mm ball is small for this much gear, so the mount may be weak, above all with heavy devices or a long arm.',
        `The socket slides up into the dovetail slot on the back of the bracket from below and stops at its closed top; the bracket’s weight keeps it seated. The back plate is ${t} mm thick so the slot has room.`,
        ...ballNotes,
        'The socket prints on its own, tipped 45° so its layers run across the fingers at an angle. Its top end is cut at 45°, so it stands on that face with no supports. The lock ring prints flat. Put the ring over the ball first, press the ball into the socket, then screw the ring down to lock it.',
      ],
    };
  } finally {
    for (const z of trash) try { z.delete(); } catch { /* freed */ }
  }
}

/**
 * The 17 mm ball itself, on a neck, standing on its base, built as it prints: base on the bed, ball up.
 * Bases: a 1/4 in tripod screw (a round foot with a pocket for a 1/4-20 nut), a small 30 mm wall plate with two
 * screws, or a VESA plate.
 * @param {any} wasm @param {'tripod'|'plate'|'vesa'} kind @param {number[]} patterns @param {(m: any) => any} keep
 */
function ballPart(wasm, kind, patterns, keep) {
  const { Manifold, CrossSection } = wasm;
  const R = 8.45; // a hair under 17 mm, since printed balls come out a little fat
  const neckR = 4.5;
  let baseT, base, cuts = [], name, note;
  if (kind === 'vesa') {
    const p = Math.max(...patterns), side = p + 24;
    baseT = 6;
    base = keep(keep(keep(CrossSection.square([side - 10, side - 10])).offset(5, 'Round', 2, 32)).extrude(baseT)).translate([-side / 2 + 5, -side / 2 + 5, 0]);
    for (const q of patterns) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = (sx * q) / 2, y = (sy * q) / 2;
      cuts.push(keep(Manifold.cylinder(baseT + 2, 2.25, 2.25, 32).translate([x, y, -1])));
      cuts.push(keep(Manifold.cylinder(2.01, 2.25, 4.25, 32).translate([x, y, baseT - 2])));
    }
    // ribs from the neck out toward the holes keep the big plate from flexing
    const ribs = [];
    for (const a of [45, 135, 225, 315]) ribs.push(keep(keep(Manifold.cube([p / 2 - 6, 4, 4]).translate([6, -2, baseT - 0.01])).rotate([0, 0, a])));
    base = keep(Manifold.union([base, ...ribs]));
    name = `17 mm ball on a VESA ${patterns.join(' and ')} plate`;
    note = `The ball on its VESA plate takes M4 flat-head screws from the ball side into the monitor or arm.`;
  } else if (kind === 'plate') {
    baseT = 5;
    base = keep(keep(keep(CrossSection.square([22, 22])).offset(4, 'Round', 2, 32)).extrude(baseT)).translate([-11, -11, 0]);
    for (const [x, y] of [[-9.5, -9.5], [9.5, -9.5], [-9.5, 9.5], [9.5, 9.5]]) {
      cuts.push(keep(Manifold.cylinder(baseT + 2, 2, 2, 32).translate([x, y, -1])));
      cuts.push(keep(Manifold.cylinder(1.76, 2, 3.75, 32).translate([x, y, baseT - 1.75])));
    }
    name = '17 mm ball on a 30 mm wall plate';
    note = 'The ball’s 30 × 30 mm wall plate takes four #6 or M3.5 flat-head screws, one in each corner.';
  } else {
    baseT = 12;
    base = keep(Manifold.cylinder(baseT, 13, 13, 64));
    // a 1/4-20 hex nut (7/16 in across flats, 7/32 in thick) drops into a pocket from below; the screw comes up through it
    const af = 11.3, nr = af / Math.sqrt(3);
    cuts.push(keep(Manifold.cylinder(6, nr, nr, 6).translate([0, 0, -0.01])));
    cuts.push(keep(Manifold.cylinder(baseT - 2, 3.4, 3.4, 32).translate([0, 0, -0.01])));
    name = '17 mm ball on a 1/4 in tripod screw base';
    note = 'Press a 1/4-20 hex nut into the pocket under the ball’s base, then it screws onto any 1/4 in tripod or camera screw up to about 9 mm long.';
  }
  const centerOff = 18; // ball center above the base, so the lock ring clears the neck
  const cz = baseT + centerOff;
  const coneZ = cz - R * Math.SQRT1_2; // where the ball's surface reaches 45°, so it prints without supports
  const coneR = R * Math.SQRT1_2;
  const parts = [
    base,
    keep(Manifold.cylinder(3.5, 8, neckR, 48).translate([0, 0, baseT - 0.01])),
    keep(Manifold.cylinder(coneZ - (coneR - neckR) - baseT + 0.02, neckR, neckR, 48).translate([0, 0, baseT])),
    keep(Manifold.cylinder(coneR - neckR, neckR, coneR, 48).translate([0, 0, coneZ - (coneR - neckR)])),
    keep(Manifold.sphere(R, 96).translate([0, 0, cz])),
  ];
  let m = keep(Manifold.union(parts));
  if (cuts.length) m = keep(m.subtract(keep(Manifold.union(cuts))));
  const out = fromManifold(m);
  return { ...out, name, note, centerZ: cz, height: cz + R };
}

/**
 * Mount the wall part on VESA instead of the wall: an X of bars under the devices with a round pad at each corner of
 * the VESA pattern (centered on the whole layout), countersunk for M4 screws from the device side. The wall screw
 * holes are left out. For the back of a monitor it also makes a standoff X: the same X on its own, with a post of its
 * own height at each corner, printed flat with the posts up.
 * @param {any} wasm @param {{ positions: Float32Array, indices: Uint32Array }} wall @param {number[][]} outers
 * @param {BracketOptions & { mount?: string, mountPattern?: number[], standoffs?: { tl: number, tr: number, bl: number, br: number } }} o
 */
function vesaMount(wasm, wall, outers, o) {
  const { Manifold } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  try {
    const pats = o.mountPattern?.length ? o.mountPattern : [100];
    const U = outers.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
    const cx = (U[0] + U[2]) / 2, cy = (U[1] + U[3]) / 2;
    const big = Math.max(...pats) / 2;
    const notes = [];
    if (Math.min(U[2] - U[0], U[3] - U[1]) < 2 * big + 10) notes.push(`The VESA ${Math.max(...pats)} pattern reaches past the bracket on the short side, so its corner pads stick out a little there.`);
    const W = 14, R = 9, t = o.plate;
    const bar = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number} */ th) =>
      keep(Manifold.hull([keep(Manifold.cylinder(th, W / 2, W / 2, 24).translate([a[0], a[1], 0])), keep(Manifold.cylinder(th, W / 2, W / 2, 24).translate([b[0], b[1], 0]))]));
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    // the X under the devices: center to each pattern corner, then on out to the edge of the layout where there's bracket
    const inner = [keep(Manifold.cylinder(t, 14, 14, 32).translate([cx, cy, 0]))];
    const outerBars = [];
    for (const [sx, sy] of corners) {
      const e = [cx + sx * big, cy + sy * big];
      inner.push(bar([cx, cy], e, t));
      for (const p of pats) inner.push(keep(Manifold.cylinder(t, R, R, 32).translate([cx + sx * p / 2, cy + sy * p / 2, 0])));
      const reach = Math.min((sx > 0 ? U[2] - cx : cx - U[0]), (sy > 0 ? U[3] - cy : cy - U[1]));
      if (reach > big) outerBars.push(bar(e, [cx + sx * reach, cy + sy * reach], t));
    }
    let x = keep(Manifold.union(inner));
    if (outerBars.length) {
      const onBracket = keep(Manifold.union(outers.map((r) => keep(Manifold.cube([r[2] - r[0], r[3] - r[1], t]).translate([r[0], r[1], 0])))));
      x = keep(x.add(keep(keep(Manifold.union(outerBars)).intersect(onBracket))));
    }
    const holePts = pats.flatMap((p) => corners.map(([sx, sy]) => [cx + sx * p / 2, cy + sy * p / 2]));
    const cuts = holePts.flatMap(([hx, hy]) => [
      keep(Manifold.cylinder(t + 2, 2.25, 2.25, 32).translate([hx, hy, -1])),
      keep(Manifold.cylinder(2.01, 2.25, 4.25, 32).translate([hx, hy, t - 2])),
    ]);
    let m = keep(toManifold(wasm, wall, keep).add(x));
    m = keep(m.subtract(keep(Manifold.union(cuts))));
    const out = { ...fromManifold(m), holes: holePts, notes, standoff: /** @type {AssemblyPart | null} */ (null), backZ: 0 };
    if (o.mount === 'arm') {
      notes.push(`The back mounts on a VESA ${pats.join(' or ')} arm or plate: M4 flat-head screws go in from the device side through the countersunk pads, with a nut behind the arm’s plate. Put the screws in before the device.`);
      return out;
    }
    // ---- standoff X for the back of a monitor
    const h = o.standoffs ?? { tl: 10, tr: 10, bl: 10, br: 10 };
    const T = 5;
    const sp = [];
    const hOf = (/** @type {number} */ sx, /** @type {number} */ sy) => Math.max(0, sy > 0 ? (sx < 0 ? h.tl : h.tr) : (sx < 0 ? h.bl : h.br));
    // print frame: plate on the bed, posts up; turned over onto the wall it is mirrored top to bottom, so build y mirrored
    sp.push(keep(Manifold.cylinder(T, 14, 14, 32).translate([cx, -cy, 0])));
    const hc = [];
    for (const [sx, sy] of corners) {
      const e = [cx + sx * big, -(cy + sy * big)];
      sp.push(bar([cx, -cy], e, T));
      sp.push(keep(Manifold.cylinder(T, R + 1, R + 1, 32).translate([e[0], e[1], 0])));
      const hh = hOf(sx, sy);
      if (hh > 0) sp.push(keep(Manifold.cylinder(hh, 6.5, 6.5, 32).translate([e[0], e[1], T - 0.01])));
      hc.push(keep(Manifold.cylinder(T + hh + 2, 2.25, 2.25, 32).translate([e[0], e[1], -1])));
    }
    const sm = keep(keep(Manifold.union(sp)).subtract(keep(Manifold.union(hc))));
    const so = fromManifold(sm);
    const hmax = Math.max(...corners.map(([sx, sy]) => hOf(sx, sy)));
    out.standoff = { name: `VESA ${big * 2} standoff X`, positions: so.positions, indices: so.indices, lift: 0, flip: true };
    out.backZ = -(T + hmax);
    const len = (/** @type {number} */ hh) => Math.ceil((t + T + hh + 8) / 2) * 2;
    notes.push(`The standoff X goes between the mount and the monitor, posts toward the monitor. M4 flat-head screws go from the device side through the mount, the X and each post into the monitor: top left about ${len(hOf(-1, 1))} mm, top right ${len(hOf(1, 1))} mm, bottom left ${len(hOf(-1, -1))} mm, bottom right ${len(hOf(1, -1))} mm long, with about 8 mm going into the monitor. Put the screws in before the device.`);
    return out;
  } finally {
    for (const z of trash) try { z.delete(); } catch { /* freed */ }
  }
}

/**
 * A flat VESA plate: M4 clearance holes on each pattern, hex pockets for M4 nuts on the
 * back (the side that prints on the bed), and countersunk holes for the post screws.
 * @param {any} wasm @param {number[]} rect @param {number[]} patterns @param {number[]} center
 * @param {{ x: number, y: number, d: number, head: number }[]} holes countersunk from the front
 * @param {number[][]} windows
 */
export function vesaPlate(wasm, rect, patterns, center, holes, windows) {
  const { Manifold, CrossSection } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  try {
    const t = VESA_PLATE;
    const r = 5;
    const cs = keep(keep(CrossSection.square([rect[2] - rect[0] - 2 * r, rect[3] - rect[1] - 2 * r])).offset(r, 'Round', 2, 48));
    let plate = keep(keep(cs.extrude(t)).translate([rect[0] + r, rect[1] + r, 0]));
    const cuts = patterns.length ? vesaCuts(wasm, patterns, center, t, keep) : [];
    for (const h of holes) {
      cuts.push(keep(Manifold.cylinder(t + 2, h.d / 2, h.d / 2, 32).translate([h.x, h.y, -1])));
      if (h.head > h.d) {
        const depth = (h.head - h.d) / 2;
        cuts.push(keep(Manifold.cylinder(depth + 0.01, h.d / 2, h.head / 2, 32).translate([h.x, h.y, t - depth])));
      }
    }
    for (const [x0, y0, x1, y1] of windows) cuts.push(keep(Manifold.cube([x1 - x0, y1 - y0, t + 2]).translate([x0, y0, -1])));
    if (cuts.length) plate = keep(plate.subtract(keep(Manifold.union(cuts))));
    const mesh = plate.getMesh();
    const np = mesh.numProp;
    const V = mesh.vertProperties.length / np;
    const positions = new Float32Array(V * 3);
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * np + k];
    return { positions, indices: new Uint32Array(mesh.triVerts) };
  } finally {
    for (const x of trash) try { x.delete(); } catch { /* freed */ }
  }
}

/**
 * A VESA plate screwed straight to the wall, for a mini PC's own VESA bracket.
 * @param {any} wasm @param {number[]} patterns @param {BracketOptions} o
 * @returns {Assembly}
 */
function wallVesa(wasm, patterns, o) {
  const p = Math.max(...patterns);
  const side = p + 24;
  const rect = [-side / 2, -side / 2, side / 2, side / 2];
  const q = Math.min(...patterns) / 2;
  const holes = [[0, q], [0, -q], [q, 0], [-q, 0]].map(([x, y]) => ({ x, y, d: o.screwD, head: o.headD }));
  const r = vesaPlate(wasm, rect, patterns, [0, 0], holes, []);
  return {
    parts: [{ name: `VESA ${patterns.join(' and ')} wall plate`, positions: r.positions, indices: r.indices, lift: 0 }],
    placed: [],
    base: { holes: holes.map((h) => [h.x, h.y]) },
    posts: [],
    notes: [
      'Drop an M4 nut into each pocket on the back before you screw the plate to the wall. M4 × 8 mm screws hold the mini PC’s bracket without reaching the wall.',
    ],
    min: [rect[0], rect[1], 0],
    max: [rect[2], rect[3], VESA_PLATE],
  };
}

/**
 * Several wall cradles joined by one back plate that carries the wall screws.
 * @param {any} wasm @param {{ positions: Float32Array, indices: Uint32Array }[]} cradles
 * @param {number[][]} outers each cradle's outer edges @param {BracketOptions} o @param {(m: any) => any} keep
 */
function sharedPlate(wasm, cradles, outers, o, keep, joins = new Map(), split = 'full') {
  const { Manifold } = wasm;
  const notes = [];
  const inside = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number[]} */ r) => x > r[0] - 1 && x < r[2] + 1 && y > r[1] - 1 && y < r[3] + 1;
  const cube = (/** @type {number[]} */ p0, /** @type {number[]} */ p1) => keep(Manifold.cube([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]).translate(p0));
  // for split pieces: where piece i must stop toward each neighbour, the middle of the gap between them
  const sep = (/** @type {number} */ i, /** @type {number} */ j) => {
    const a = outers[i], b = outers[j];
    if (b[0] >= a[2] - 0.5) return cube([(a[2] + b[0]) / 2, b[1] - 30, -100], [b[2] + 200, b[3] + 30, 300]);
    if (b[2] <= a[0] + 0.5) return cube([b[0] - 200, b[1] - 30, -100], [(b[2] + a[0]) / 2, b[3] + 30, 300]);
    if (b[1] >= a[3] - 0.5) return cube([b[0] - 30, (a[3] + b[1]) / 2, -100], [b[2] + 30, b[3] + 200, 300]);
    if (b[3] <= a[1] + 0.5) return cube([b[0] - 30, b[1] - 200, -100], [b[2] + 30, (b[3] + a[1]) / 2, 300]);
    return null;
  };
  // each device keeps the bracket it would have on its own: its screw holes, open frame and vent windows. Only an
  // ear or plate edge that would reach over a neighbour's bracket is trimmed back, along with any hole in it.
  /** @type {any[]} */
  const pieces = [];
  /** @type {number[][][]} holes of each piece */
  const pieceHoles = [];
  let trimmed = 0;
  cradles.forEach((c, i) => {
    let m = toManifold(wasm, c, keep);
    const others = outers.filter((_, j) => j !== i);
    const cut = others.map((r) => cube([r[0] - 0.5, r[1] - 0.5, -100], [r[2] + 0.5, r[3] + 0.5, 300]));
    if (split !== 'full') outers.forEach((_, j) => { if (j !== i) { const h = sep(i, j); if (h) cut.push(h); } });
    if (cut.length) {
      const before = m.volume();
      m = keep(m.subtract(keep(Manifold.union(cut))));
      if (before - m.volume() > 1) trimmed++;
    }
    pieces.push(m);
    pieceHoles.push(c.holes.filter((/** @type {number[]} */ h) => !others.some((r) => inside(h[0], h[1], r))));
  });
  // short bars join brackets that face each other across a gap; the rest of the gap stays open for air and cords
  const W = split === 'lineup' ? 16 : 12;
  /** @type {{ r: number[], i: number, j: number, axis: 'x'|'y', edgeB: number, sg: number }[]} */
  const barList = [];
  for (let i = 0; i < outers.length; i++) for (let j = i + 1; j < outers.length; j++) {
    const a = outers[i], b = outers[j];
    const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    /** @type {number[][]} */
    const add = [];
    const want = joins.get(`${i}-${j}`) ?? 2;
    /** centers for n bars along [s0, s1], or the whole span for a solid join */
    const spots = (/** @type {number} */ s0, /** @type {number} */ s1) => {
      if (want === 'solid') return [[s0, s1]];
      const n = Math.max(1, Math.min(Number(want) || 2, Math.floor((s1 - s0 - 16) / (W + 6))));
      if (n === 1) return [[(s0 + s1) / 2 - W / 2, (s0 + s1) / 2 + W / 2]];
      // kept clear of the corners, where a bar from the other direction can come in
      const a0 = s0 + W / 2 + 10, a1 = s1 - W / 2 - 10;
      return Array.from({ length: n }, (_, k) => a0 + ((a1 - a0) * k) / (n - 1)).map((c) => [c - W / 2, c + W / 2]);
    };
    let axis = /** @type {'x'|'y'} */ ('y'), edgeB = 0, sg = 1;
    if (ox > 8 && oy <= 0) {
      const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
      for (const [x0, x1] of spots(Math.max(a[0], b[0]), Math.min(a[2], b[2]))) add.push([x0, lo[3] - 3, x1, hi[1] + 3]);
      axis = 'y'; sg = b[1] >= a[3] - 0.5 ? 1 : -1; edgeB = sg > 0 ? b[1] : b[3];
    } else if (oy > 8 && ox <= 0) {
      const [lf, rt] = a[0] < b[0] ? [a, b] : [b, a];
      for (const [y0, y1] of spots(Math.max(a[1], b[1]), Math.min(a[3], b[3]))) add.push([lf[2] - 3, y0, rt[0] + 3, y1]);
      axis = 'x'; sg = b[0] >= a[2] - 0.5 ? 1 : -1; edgeB = sg > 0 ? b[0] : b[2];
    }
    // only neighbours: nothing else may sit in the gap, and the gap must be one a bar can span
    const gapLen = ox > 8 ? Math.max(a[1], b[1]) - Math.min(a[3], b[3]) : Math.max(a[0], b[0]) - Math.min(a[2], b[2]);
    if (gapLen > 90) continue;
    const between = (/** @type {number[]} */ r) => outers.some((q, k) => k !== i && k !== j && r[0] < q[2] - 0.5 && q[0] < r[2] - 0.5 && r[1] < q[3] - 0.5 && q[1] < r[3] - 0.5);
    if (add.some(between)) continue;
    for (const r of add) if (r[2] - r[0] >= 0.5 && r[3] - r[1] >= 0.5) barList.push({ r, i, j, axis, edgeB, sg });
  }
  const solidJoin = [...joins.values()].includes('solid');
  const kept = o.mount && o.mount !== 'wall' ? ' and openings' : ', screw holes and openings';
  const trimNote = trimmed ? ' Where an ear or plate edge would have reached over a neighbour’s bracket, it’s trimmed back.' : '';

  if (split === 'full') {
    const solids = [...pieces, ...barList.map(({ r }) => cube([r[0], r[1], 0], [r[2], r[3], o.plate]))];
    /** @type {number[][]} */
    const holes = [];
    for (const h of pieceHoles.flat()) {
      // two plate edges can meet in a gap with holes nearly on top of each other: keep one
      if (holes.some((q) => Math.hypot(q[0] - h[0], q[1] - h[1]) < Math.max(o.headD, o.screwD) + 4)) continue;
      holes.push(h);
    }
    const nb = barList.length;
    notes.push(`Each device keeps its own bracket${kept}${nb ? `; ${solidJoin ? 'the joins you chose' : `${nb} short bars`} tie them together${solidJoin ? '' : ', and the gaps between stay open for air and cords'}` : ''}.${trimNote}`);
    return { parts: [fromManifold(keep(Manifold.union(solids)))], holes, notes };
  }

  // split: each device's bracket is its own piece. With line-up pieces, each bar splits in the middle of the gap and its
  // halves join with a dovetail: the tail on one half drops into the socket on the other from the front, so the pieces
  // line up on the wall. Every other dovetail points the other way, and nothing is cut into either bracket.
  const extra = pieces.map(() => /** @type {any[]} */ ([]));
  const cuts = pieces.map(() => /** @type {any[]} */ ([]));
  let tails = 0, skipped = 0;
  if (split === 'lineup') {
    const { CrossSection } = wasm;
    const neck = 6, tip = 10, cl = 0.2;
    /** a prism over a polygon given in (along, across) coordinates */
    const prism = (/** @type {number[][]} */ pts, /** @type {'x'|'y'} */ axis) => {
      const xy = pts.map(([t, u]) => (axis === 'y' ? [u, t] : [t, u]));
      // keep the winding counterclockwise
      let area = 0;
      for (let k = 0; k < xy.length; k++) { const [x0, y0] = xy[k], [x1, y1] = xy[(k + 1) % xy.length]; area += x0 * y1 - x1 * y0; }
      if (area < 0) xy.reverse();
      return keep(keep(new CrossSection([xy])).extrude(o.plate));
    };
    const pairs = new Map();
    for (const bar of barList) { const key = `${bar.i}-${bar.j}`; if (!pairs.has(key)) pairs.set(key, []); pairs.get(key).push(bar); }
    for (const list of pairs.values()) {
      const { i, j, axis } = list[0];
      const a = outers[i], b = outers[j];
      // low and high pieces along the gap's axis
      const k = axis === 'y' ? 1 : 0;
      const [lo, hi] = a[k] < b[k] ? [i, j] : [j, i];
      const loEdge = outers[lo][k + 2], hiEdge = outers[hi][k];
      const m = (loEdge + hiEdge) / 2;
      const depth = Math.min(6, (hiEdge - loEdge) / 2 - 1.5);
      let n = 0;
      for (const { r } of list.sort((p, q) => (axis === 'y' ? p.r[0] - q.r[0] : p.r[1] - q.r[1]))) {
        const [u0, u1] = axis === 'y' ? [r[0], r[2]] : [r[1], r[3]];
        const lowHalf = axis === 'y' ? cube([u0, loEdge - 3, 0], [u1, m - 0.1, o.plate]) : cube([loEdge - 3, u0, 0], [m - 0.1, u1, o.plate]);
        const highHalf = axis === 'y' ? cube([u0, m + 0.1, 0], [u1, hiEdge + 3, o.plate]) : cube([m + 0.1, u0, 0], [hiEdge + 3, u1, o.plate]);
        extra[lo].push(lowHalf);
        extra[hi].push(highHalf);
        if (depth < 3) { skipped++; continue; }
        // one dovetail on a bar; a solid join gets one about every 40 mm
        const count = u1 - u0 > 3 * W ? Math.max(1, Math.floor((u1 - u0) / 40)) : 1;
        for (let c = 0; c < count; c++) {
          const uc = u0 + ((u1 - u0) * (c + 0.5)) / count;
          const dir = n % 2 === 0 ? 1 : -1; // +1: the low piece owns the tail, pointing up the gap
          n++;
          const own = dir > 0 ? lo : hi, other = dir > 0 ? hi : lo;
          const tail = prism([[m - dir * 0.1, uc - neck / 2], [m + dir * depth, uc - tip / 2], [m + dir * depth, uc + tip / 2], [m - dir * 0.1, uc + neck / 2]], axis);
          const sock = prism([[m - dir * 0.2, uc - neck / 2 - cl], [m + dir * (depth + cl), uc - tip / 2 - cl], [m + dir * (depth + cl), uc + tip / 2 + cl], [m - dir * 0.2, uc + neck / 2 + cl]], axis);
          extra[own].push(tail);
          cuts[other].push(sock);
          tails++;
        }
      }
    }
  }
  const parts = pieces.map((m, k) => {
    let p = extra[k].length ? keep(Manifold.union([m, ...extra[k]])) : m;
    if (cuts[k].length) p = keep(p.subtract(keep(Manifold.union(cuts[k]))));
    return fromManifold(p);
  });
  const holes = pieceHoles.flat();
  notes.push(split === 'lineup'
    ? `Each device’s bracket prints as its own piece with its own screws${tails ? `. The bars split in the middle of each gap and join with ${tails} dovetail${tails > 1 ? 's' : ''}, every other one pointing the opposite way, so the pieces line up on the wall and can’t pull apart. Screw up one piece, then drop the next one onto its dovetails from the front` : ''}.${skipped ? ' Some gaps are too narrow for a dovetail, so those bars just meet in the middle.' : ''}${trimNote}`
    : `Each device’s bracket prints as its own piece with its own screws, with nothing joining them; space them as the preview shows.${trimNote}`);
  return { parts, holes, notes };
}
