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
 * @property {1|2} level 1 = on the wall, 2 = stacked in front of a level-1 device
 * @property {number | null} [on] for level 2: the level-1 item it stacks on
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
  if (top?.kind === 'device') items.push({ kind: 'device', device: top.device, wallFace: top.wallFace, downFace: top.downFace, level: 2, on: 0, next: null, align: 'center', alignY: 'center', dx: top.dx, dy: top.dy });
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
 * @param {number} level @param {number | null} on
 * @param {Map<number, number[]>} rects filled in
 * @param {string[]} notes
 */
function layOut(items, o, baseRect, level, on, rects, notes) {
  items.forEach((it, i) => {
    if (it.level !== level || (level === 2 && it.on !== on)) return;
    const { w, h } = footprint(it, o);
    const dx = it.dx ?? 0, dy = it.dy ?? 0;
    let r;
    const ref = it.next != null ? rects.get(it.next) : null;
    if (ref) {
      r = rectBeside(ref, w, h, it.side ?? 'right', it.align ?? 'center', it.gap ?? 10);
    } else if (level === 2) {
      r = rectOn(/** @type {number[]} */ (baseRect(/** @type {number} */ (on))), w, h, it.align ?? 'center', it.alignY ?? 'center');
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
    const blocked = o.hold === 'wrap' && ids.some((j) => {
      if (j === i) return false;
      const q = /** @type {number[]} */ (rects.get(j));
      return q[1] >= r[3] - 0.5 && q[1] - r[3] < slide && q[0] < r[2] - 3 && r[0] < q[2] - 3;
    });
    hold.set(i, blocked ? 'snap' : o.hold);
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
function chooseClips(P0, outer, T, restZ, plate, vesa, hold, o, notes) {
  const [ox0, oy0, ox1, oy1] = outer;
  const over = { left: T[0] < ox0 - 0.01, right: T[2] > ox1 + 0.01, down: T[1] < oy0 - 0.01, up: T[3] > oy1 + 0.01 };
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
  const allowed = ['left', 'right', 'down'];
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
  return { clips, over, slotted, thick, plateRect };
}

/**
 * Any number of devices: some flat on the wall on one shared plate, others stacked in front of them on clip-on
 * parts. A wall device can carry several stacked ones. Only the four (or more) wall screws hold anything.
 * @param {any} wasm
 * @param {MountItem[]} items item 0 is the main wall device
 * @param {Partial<BracketOptions>} [options]
 * @returns {Assembly}
 */
export function buildLayout(wasm, items, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const { Manifold } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  /** @type {string[]} */
  const notes = [];
  try {
    const wallIds = items.map((it, i) => (it.level === 1 && it.kind === 'device' ? i : -1)).filter((i) => i >= 0);
    // level-2 items need a level-1 device to stand on
    items.forEach((it, i) => {
      if (it.level === 2 && (it.on == null || items[it.on]?.level !== 1)) notes.push(`${shortName(it)} isn’t stacked on a wall device, so it’s left out.`);
      if (it.level === 1 && it.kind === 'vesa' && i !== 0) notes.push('A VESA plate goes in front of a device, so it’s left out of the wall row.');
    });

    /** @type {Map<number, number[]>} */
    const rects = new Map();
    layOut(items, o, () => null, 1, null, rects, notes);
    const hold1 = holdsFor(wallIds, rects, items, o);
    if ([...hold1.values()].some((h) => h !== o.hold)) notes.push('A device with another one right above its top end snaps in, since it can’t slide in from the top there.');
    const single = wallIds.length === 1;

    /** @type {Map<number, Placed>} */
    const placed = new Map();
    /** @type {AssemblyPart[]} */
    const topParts = [];
    /** @type {any[]} */
    const allClips = [];
    /** @type {any[]} */
    const cradles = [];
    /** @type {any} */
    let base0 = null;
    for (const i of wallIds) {
      const it = items[i];
      const r = /** @type {number[]} */ (rects.get(i));
      const P = place(/** @type {Device} */ (it.device), { wallFace: /** @type {Face} */ (it.wallFace), downFace: /** @type {Face} */ (it.downFace), z0: o.plate, x: rcx(r), y: rcy(r) });
      placed.set(i, P);
      const hold = /** @type {'wrap'|'snap'} */ (hold1.get(i));
      const bo = { ...o, hold, screws: single ? o.screws : 'none' };
      const first = buildBracket(wasm, P, bo);
      const who = single ? '' : `${shortName(it)}: `;
      if (i === wallIds[0]) notes.push(...first.notes);
      else notes.push(...first.notes.map((n) => who + n));
      // what stacks on this one
      const stackIds = items.map((s, k) => (s.level === 2 && s.on === i ? k : -1)).filter((k) => k >= 0);
      if (!stackIds.length) {
        cradles.push(first);
        if (i === wallIds[0]) base0 = first;
        continue;
      }
      const outer = first.info.outer;
      layOut(items, o, () => outer, 2, i, rects, notes);
      const vesaIds = stackIds.filter((k) => items[k].kind === 'vesa');
      const useIds = vesaIds.length ? [vesaIds[0]] : stackIds;
      if (vesaIds.length && stackIds.length > 1) notes.push(`A VESA plate takes the whole front of ${shortName(it)}, so the other devices stacked there are left out.`);
      const T = useIds.map((k) => /** @type {number[]} */ (rects.get(k))).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      const restZ = first.max[2] + 0.2;
      const vesa = vesaIds.length > 0;
      const stackNotes = [];
      const cc = chooseClips(P, outer, T, restZ, vesa ? VESA_PLATE : o.plate, vesa, hold, o, stackNotes);
      notes.push(...stackNotes.map((n) => (single ? n : who + n)));
      const withClips = buildBracket(wasm, P, { ...bo, clips: cc.clips });
      cradles.push(withClips);
      if (i === wallIds[0]) base0 = withClips;
      allClips.push(...cc.clips);
      const windows = P.zones
        .filter((z) => z.side === 'out')
        .map((z) => [z.min[0] - o.margin, z.min[1] - o.margin, z.max[0] + o.margin, z.max[1] + o.margin]);
      /** @type {{ positions: Float32Array, indices: Uint32Array }} */
      let part;
      let name;
      if (vesa) {
        const v = items[vesaIds[0]];
        const vr = /** @type {number[]} */ (rects.get(vesaIds[0]));
        part = vesaPlate(wasm, cc.plateRect, v.patterns ?? [75, 100], [rcx(vr), rcy(vr)], [], windows);
        name = `VESA ${(v.patterns ?? [75, 100]).join(' and ')} plate`;
        notes.push('The VESA plate takes M4 screws; drop an M4 nut into each pocket on the back before it goes on.');
      } else {
        const hold2 = holdsFor(useIds, rects, items, o);
        const ms = [];
        for (const k of useIds) {
          const s = items[k];
          const sr = /** @type {number[]} */ (rects.get(k));
          const at = { wallFace: /** @type {Face} */ (s.wallFace), downFace: /** @type {Face} */ (s.downFace), x: rcx(sr), y: rcy(sr) };
          const res = buildBracket(wasm, place(/** @type {Device} */ (s.device), { ...at, z0: cc.thick }), { ...o, hold: /** @type {any} */ (hold2.get(k)), plate: cc.thick, screws: 'none', plateRect: cc.plateRect, windows });
          ms.push(toManifold(wasm, res, keep));
          placed.set(k, place(/** @type {Device} */ (s.device), { ...at, z0: restZ + cc.thick }));
          notes.push(...res.notes.map((n) => `${shortName(s)}: ${n}`));
        }
        part = fromManifold(keep(Manifold.union(ms)));
        name = useIds.length === 1 ? `${shortName(items[useIds[0]])} stacked cradle` : `${useIds.map((k) => shortName(items[k])).join(' and ')} stacked cradle`;
      }
      if (cc.clips.length) part = slotForClips(wasm, part, cc.clips, cc.over, outer, cc.thick, RECESS, o.snap);
      if (cc.slotted) {
        notes.push(`The stacked part reaches past ${shortName(it)}’s bracket, so it rests on it and the clips there come up through slots in its plate, hooking into shallow pockets below where its device lies.`);
      }
      if (cc.clips.length) notes.push(`Print the stacked part on its own. It presses onto ${shortName(it)}’s bracket and ${cc.clips.length} clips snap over it, so it needs no screws.${hold === 'wrap' ? ' The top end stays clear, so the device under it still slides in and out with it on.' : ''}`);
      topParts.push({ name, positions: part.positions, indices: part.indices, lift: restZ });
    }

    // the wall part: one cradle on its own, or every cradle on one shared back plate
    /** @type {AssemblyPart} */
    let wallPart;
    /** @type {number[][]} */
    let holes;
    if (single) {
      wallPart = { name: `${shortName(items[wallIds[0]])} wall bracket`, positions: base0.positions, indices: base0.indices, lift: 0 };
      holes = base0.holes;
    } else {
      const outers = cradles.map((c) => c.info.outer);
      const shared = sharedPlate(wasm, cradles, outers, o, keep);
      notes.push(...shared.notes);
      wallPart = { name: `${wallIds.map((i) => shortName(items[i])).join(' and ')} wall plate`, positions: shared.positions, indices: shared.indices, lift: 0 };
      holes = shared.holes;
    }
    checkNeighbours(items, placed, rects, notes);
    const wb = bounds2(wallPart.positions);
    const span = Math.max(wb.max[0] - wb.min[0], wb.max[1] - wb.min[1]);
    if (span > 270) notes.push(`The wall part is ${Math.round(span)} mm long, too big for a 270 mm bed in one piece; try smaller gaps or another arrangement.`);

    const parts = [wallPart, ...topParts];
    const min = [Infinity, Infinity, 0], max = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) {
      const b = bounds2(p.positions);
      for (let k = 0; k < 2; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
      max[2] = Math.max(max[2], b.max[2] + p.lift);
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
    const cuts = [];
    for (const p of patterns) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const x = center[0] + (sx * p) / 2, y = center[1] + (sy * p) / 2;
        cuts.push(keep(Manifold.cylinder(t + 2, 2.25, 2.25, 32).translate([x, y, -1])));
        // M4 nut: 7 mm across flats, plus a little room
        cuts.push(keep(Manifold.cylinder(3.6, 7.4 / Math.sqrt(3), 7.4 / Math.sqrt(3), 6).translate([x, y, -0.01])));
      }
    }
    // lighten the middle, inside the smallest pattern, leaving a ring around the holes
    const inner = Math.min(...patterns) - 18;
    if (inner > 20) cuts.push(keep(Manifold.cube([inner, inner, t + 2]).translate([center[0] - inner / 2, center[1] - inner / 2, -1])));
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
function sharedPlate(wasm, cradles, outers, o, keep) {
  const { Manifold, CrossSection } = wasm;
  const notes = [];
  const U = outers.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  let px0 = U[0], py0 = U[1], px1 = U[2], py1 = U[3];
  if (o.screws === 'plate') {
    if (o.earAxis === 'x') { px0 -= o.extend; px1 += o.extend; } else { py1 += o.extend; if (o.earAxis !== 'top') py0 -= o.extend; }
  }
  const rr = 5;
  const slab = (/** @type {number[]} */ r) => {
    const cs = keep(keep(CrossSection.square([r[2] - r[0] - 2 * rr, r[3] - r[1] - 2 * rr])).offset(rr, 'Round', 2, 48));
    return keep(keep(cs.extrude(o.plate)).translate([r[0] + rr, r[1] + rr, 0]));
  };
  /** @type {any[]} */
  const solids = [];
  if (o.screws === 'plate') solids.push(slab([px0, py0, px1, py1]));
  else {
    // each cradle's own back, and a bridge across each gap between two that face each other; empty corners stay open
    for (const r of outers) solids.push(slab(r));
    for (let i = 0; i < outers.length; i++) for (let j = i + 1; j < outers.length; j++) {
      const a = outers[i], b = outers[j];
      const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (ox > 10 && oy <= 0) {
        const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
        solids.push(slab([Math.max(a[0], b[0]), lo[3] - 2 * rr, Math.min(a[2], b[2]), hi[1] + 2 * rr]));
      } else if (oy > 10 && ox <= 0) {
        const [lf, rt] = a[0] < b[0] ? [a, b] : [b, a];
        solids.push(slab([lf[2] - 2 * rr, Math.max(a[1], b[1]), rt[0] + 2 * rr, Math.min(a[3], b[3])]));
      }
    }
  }
  /** @type {number[][]} */
  const holes = [];
  const earLen = Math.max(12, o.headD / 2 + 8), earW = Math.max(16, o.headD + 7);
  if (o.screws === 'outside') {
    const ear = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number[]} */ box) => {
      solids.push(keep(keep(Manifold.cylinder(o.plate, earW / 2, earW / 2, 48)).translate([x, y, 0])));
      solids.push(keep(keep(Manifold.cube([box[2] - box[0], box[3] - box[1], o.plate])).translate([box[0], box[1], 0])));
      holes.push([x, y]);
    };
    const reach = earLen - earW / 2;
    // each ear goes on the cradle nearest that corner of the whole layout, so none floats over an empty corner
    const near = (/** @type {number} */ cx, /** @type {number} */ cy) => outers.reduce((best, r) => {
      const d = Math.hypot((cx === 0 ? r[0] - U[0] : r[2] - U[2]), (cy === 0 ? r[1] - U[1] : r[3] - U[3]));
      return d < best.d ? { d, r } : best;
    }, { d: Infinity, r: outers[0] }).r;
    for (const cx of [0, 1]) for (const cy of [0, 1]) {
      const R = near(cx, cy);
      if (o.earAxis === 'x') {
        const y = cy === 0 ? R[1] + earW / 2 + 2 : R[3] - earW / 2 - 2;
        if (cx === 0) ear(R[0] - reach, y, [R[0] - reach, y - earW / 2, R[0] + 1, y + earW / 2]);
        else ear(R[2] + reach, y, [R[2] - 1, y - earW / 2, R[2] + reach, y + earW / 2]);
      } else {
        if (cy === 0 && o.earAxis === 'top') continue;
        const x = cx === 0 ? R[0] + earW / 2 + 2 : R[2] - earW / 2 - 2;
        if (cy === 1) ear(x, R[3] + reach, [x - earW / 2, R[3] - 1, x + earW / 2, R[3] + reach]);
        else ear(x, R[1] - reach, [x - earW / 2, R[1] - reach, x + earW / 2, R[1] + 1]);
      }
    }
  } else if (o.screws === 'plate') {
    if (o.earAxis === 'x') {
      for (const x of [(px0 + U[0]) / 2, (px1 + U[2]) / 2]) for (const f of [0.25, 0.75]) holes.push([x, U[1] + (U[3] - U[1]) * f, 0]);
    } else {
      for (const y of o.earAxis === 'top' ? [(py1 + U[3]) / 2] : [(py0 + U[1]) / 2, (py1 + U[3]) / 2]) for (const f of [0.22, 0.78]) holes.push([U[0] + (U[2] - U[0]) * f, y, 6]);
    }
  } else {
    // hidden or ears inside: two screws under each device, at opposite corners
    const e = o.fit + o.wall;
    for (const R of outers) {
      const ins = Math.max(o.headD / 2 + 4, 12) + e;
      holes.push([R[0] + ins, R[1] + ins], [R[2] - ins, R[3] - ins]);
    }
    notes.push('With several devices on one plate, the back plate stays solid and carries two screws under each device.');
  }
  let part = keep(Manifold.union([...solids, ...cradles.map((c) => toManifold(wasm, c, keep))]));
  const cuts = [];
  for (const [x, y, slot = 0] of holes) {
    const at = slot > 0 ? [[x - slot / 2, y], [x + slot / 2, y]] : [[x, y]];
    const shape = (/** @type {(cx: number, cy: number) => any} */ make) => (at.length === 1 ? make(at[0][0], at[0][1]) : keep(Manifold.hull(at.map(([cx, cy]) => make(cx, cy)))));
    cuts.push(shape((cx, cy) => keep(keep(Manifold.cylinder(o.plate + 2, o.screwD / 2, o.screwD / 2, 48)).translate([cx, cy, -1]))));
    if (o.headD > 0) {
      const depth = (o.headD - o.screwD) / 2;
      cuts.push(shape((cx, cy) => keep(keep(Manifold.cylinder(depth + 0.01, o.screwD / 2, o.headD / 2, 48)).translate([cx, cy, o.plate - depth]))));
    }
  }
  if (cuts.length) part = keep(part.subtract(keep(Manifold.union(cuts))));
  return { ...fromManifold(part), holes, notes };
}
