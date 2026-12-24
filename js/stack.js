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

const VESA_PLATE = 6;

/**
 * @param {any} wasm
 * @param {{ device: Device | null, wallFace: Face, downFace: Face, patterns?: number[] }} base   device null = a VESA plate straight on the wall
 * @param {TopDevice | TopVesa | TopBeside | null} top
 * @param {Partial<BracketOptions>} [options]
 * @returns {Assembly}
 */
export function buildAssembly(wasm, base, top, options = {}) {
  const o = { ...DEFAULTS, ...options };
  if (!base.device) return wallVesa(wasm, base.patterns ?? [75, 100], o);
  if (top && top.kind === 'beside') return besideOnOnePlate(wasm, base, /** @type {TopBeside} */ (top), o);
  const P0 = place(base.device, { wallFace: base.wallFace, downFace: base.downFace, z0: o.plate });
  const first = buildBracket(wasm, P0, o);
  const name0 = `${base.device.name.replace(/ \(edited\)$/, '')} wall bracket`;
  if (!top) {
    return { parts: [{ name: name0, positions: first.positions, indices: first.indices, lift: 0 }], placed: [P0], base: first, posts: [], notes: first.notes, min: first.min, max: first.max };
  }

  const notes = [...first.notes];
  const [ox0, oy0, ox1, oy1] = first.info.outer;
  const tpTop = top.kind === 'vesa' ? VESA_PLATE : o.plate;
  const cxA = (ox0 + ox1) / 2, cyA = (oy0 + oy1) / 2;

  // footprint of the second level
  /** @type {Placed | null} */
  let PB = null;
  /** @type {number[]} */
  let T;
  if (top.kind === 'device') {
    PB = place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: tpTop, x: cxA + top.dx, y: cyA + top.dy });
    const e = o.fit + o.wall;
    T = [PB.min[0] - e, PB.min[1] - e, PB.max[0] + e, PB.max[1] + e];
  } else {
    const side = Math.max(...top.patterns) + 24;
    T = [cxA + top.dx - side / 2, cyA + top.dy - side / 2, cxA + top.dx + side / 2, cyA + top.dy + side / 2];
  }

  // The second level rests on the wall bracket and thin clips rising beside the bracket's walls hold it: no posts,
  // no screws, and the four wall screws carry everything. Where the second level reaches past the bracket, those
  // clips come up through slots in its plate and hook into shallow pockets below where its device lies.
  // overhangs: the top part reaches past the wall bracket on that side, so a clip there goes through a slot
  const over = { left: T[0] < ox0 - 0.01, right: T[2] > ox1 + 0.01, down: T[1] < oy0 - 0.01, up: T[3] > oy1 + 0.01 };
  const RECESS = 3.2;
  const zr = first.max[2] + 0.2; // the top part rests on the walls
  const plateTop = 0; // set once the clips are chosen
  /**
   * @param {'left'|'right'|'down'|'up'} side
   * @param {boolean} [overVents] vents don't count as busy
   * @param {boolean} [corner] narrow clips pushed right to the corners, for edges that are busy almost end to end
   */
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
    return out.map((a) => ({ side, a, w, plateTop }));
  };
  // Nothing stands at the top end: with a wrap the first device slides in there, and a hook there would only
  // act as a hard latch over it.
  /** @type {('left'|'right'|'down'|'up')[]} */
  const allowed = [];
  allowed.push('left', 'right', 'down');
  /** @param {boolean} overVents */
  const pick = (overVents, corner = false) => allowed.flatMap((sd) => placeOn(sd, overVents, corner));
  const paired = (/** @type {{ side: string }[]} */ c) => {
    const sd = new Set(c.map((x) => x.side));
    return (sd.has('left') && sd.has('right')) || (sd.has('down') && sd.has('up'));
  };
  let clips = pick(false);
  if (!paired(clips)) {
    const more = pick(true);
    if (paired(more) || more.length > clips.length) {
      clips = more;
      notes.push('Some clips stand beside the first device’s side vents, since those sides have no free spot; each arm covers only a thin strip of them.');
    }
  }
  if (!paired(clips)) {
    const narrow = pick(true, true);
    if (paired(narrow)) {
      clips = narrow;
      notes.push('The first device’s edges are busy almost end to end, so narrow clips sit right at the corners of the wall bracket.');
    }
  }
  // With snap-in holding the first device presses in from the front, so the top end is free for clips as a last resort.
  if (!paired(clips) && o.hold === 'snap') {
    const up = [...pick(true, true), ...placeOn('up', true, true)];
    if (paired(up)) clips = up;
  }
  if (!clips.length) notes.push(o.hold === 'wrap'
    ? 'Every free edge of the first device is ports or antennas, and the top end has to stay open for it to slide in, so there’s nowhere for clips. Choose snap in, shift the top part, or turn a device.'
    : 'Every edge of the first device is ports or antennas, so there’s nowhere for clips. Shift the top part or turn a device.');
  else if (!paired(clips)) notes.push('Only one side of the first device has room for clips, so the top part is held on that side alone. Shift it, or turn a device, to free another side.');
  const slotted = clips.some((c) => over[c.side]);
  const tpTopC = slotted && top.kind !== 'vesa' ? o.plate + 3 : tpTop;
  for (const c of clips) c.plateTop = zr + tpTopC - (over[c.side] ? RECESS : 0);
  const sides = new Set(clips.filter((c) => !over[c.side]).map((c) => c.side));
  const withClips = buildBracket(wasm, P0, { ...o, clips });
  const g = CLIP_GAP - 0.2;
  /** @type {number[]} */
  let plateRect;
  {
    const xs = [sides.has('left') ? ox0 - g : Math.min(T[0], ox0 - (over.left || clips.some((c) => c.side === 'left') ? 5 : 0)),
      sides.has('right') ? ox1 + g : Math.max(T[2], ox1 + (over.right || clips.some((c) => c.side === 'right') ? 5 : 0))];
    const ys = [sides.has('down') ? oy0 - g : Math.min(T[1], oy0 - (over.down || clips.some((c) => c.side === 'down') ? 5 : 0)),
      sides.has('up') ? oy1 + g : Math.max(T[3], oy1)];
    plateRect = [xs[0], ys[0], xs[1], ys[1]];
  }
  const windows = P0.zones
    .filter((z) => z.side === 'out')
    .map((z) => [z.min[0] - o.margin, z.min[1] - o.margin, z.max[0] + o.margin, z.max[1] + o.margin]);
  const placed = [P0];
  /** @type {AssemblyPart} */
  let topPart;
  if (top.kind === 'device' && PB) {
    const PBl = place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: tpTopC, x: cxA + top.dx, y: cyA + top.dy });
    const r = buildBracket(wasm, PBl, { ...o, plate: tpTopC, screws: 'none', plateRect, windows });
    topPart = { name: `${top.device.name.replace(/ \(edited\)$/, '')} top cradle`, positions: r.positions, indices: r.indices, lift: zr };
    placed.push(place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: zr + tpTopC, x: cxA + top.dx, y: cyA + top.dy }));
    notes.push(...r.notes.map((n) => 'Top: ' + n));
  } else {
    const vt = /** @type {TopVesa} */ (top);
    topPart = { ...vesaPlate(wasm, plateRect, vt.patterns, [cxA + vt.dx, cyA + vt.dy], [], windows), name: `VESA ${vt.patterns.join(' and ')} plate`, lift: zr };
    notes.push('The VESA plate takes M4 screws; drop an M4 nut into each pocket on the back before it goes on.');
  }
  if (slotted) topPart = { ...topPart, ...slotForClips(wasm, topPart, clips.filter((c) => over[c.side]), [ox0, oy0, ox1, oy1], tpTopC, RECESS, o.snap) };
  notes.splice(0, first.notes.length, ...withClips.notes);
  if (slotted) notes.push('The top part reaches past the wall bracket, so it rests on it and the clips there come up through slots in its plate, hooking into shallow pockets below where its device lies.');
  notes.push(`Print the top as its own part. It presses straight onto the wall bracket and the ${clips.length} clips snap over it, so it needs no screws.${o.hold === 'wrap' ? ' The top end stays clear, so the first device still slides in and out with the top part on.' : ''}`);
  const tz = boundsZ(topPart.positions);
  return {
    parts: [{ name: name0, positions: withClips.positions, indices: withClips.indices, lift: 0 }, topPart],
    placed,
    base: withClips,
    posts: [],
    clips,
    notes,
    min: [Math.min(withClips.min[0], plateRect[0]), Math.min(withClips.min[1], plateRect[1]), 0],
    max: [Math.max(withClips.max[0], plateRect[2]), Math.max(withClips.max[1], plateRect[3]), zr + tz],
  };
}

/**
 * Cut a slot for each clip's arm through the top part's plate, and a shallow pocket for its hook.
 * Coordinates match bracket.js's clip arms.
 * @param {any} wasm
 * @param {{ positions: Float32Array, indices: Uint32Array }} part in its own frame (plate from z = 0)
 * @param {{ side: string, a: number, w: number }[]} clips
 * @param {number[]} outer the wall bracket's outer edges
 * @param {number} plate the top part's plate thickness
 * @param {number} recess pocket depth
 * @param {number} snap hook reach
 */
function slotForClips(wasm, part, clips, outer, plate, recess, snap) {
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
      cuts.push(B(outerN - sg * 0.4, inner + sg * 0.4, a0 - 0.5, a1 + 0.5, -1, plate + 1));
      cuts.push(B(outerN - sg * 0.5, e + sg * (snap + 0.8), a0 - 0.8, a1 + 0.8, plate - recess, plate + 1));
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
 * Two devices flat on the wall, side by side, in one printed piece: each in its own cradle,
 * joined by one back plate that carries the wall screws.
 * @param {any} wasm
 * @param {{ device: Device, wallFace: Face, downFace: Face }} base
 * @param {TopBeside} top
 * @param {BracketOptions} o
 * @returns {Assembly}
 */
function besideOnOnePlate(wasm, base, top, o) {
  const { Manifold, Mesh, CrossSection } = wasm;
  const trash = [];
  const keep = (/** @type {any} */ m) => (trash.push(m), m);
  const notes = [];
  try {
    const e = o.fit + o.wall;
    const P0 = place(base.device, { wallFace: base.wallFace, downFace: base.downFace, z0: o.plate });
    const probe = place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: o.plate });
    const hb = [(probe.max[0] - probe.min[0]) / 2 + e, (probe.max[1] - probe.min[1]) / 2 + e];
    const A = [P0.min[0] - e, P0.min[1] - e, P0.max[0] + e, P0.max[1] + e];
    const cA = [(A[0] + A[2]) / 2, (A[1] + A[3]) / 2];
    const g = top.gap;
    let bx = cA[0] + top.dx, by = cA[1] + top.dy;
    if (top.side === 'above') by = A[3] + g + hb[1];
    else if (top.side === 'below') by = A[1] - g - hb[1];
    else if (top.side === 'right') bx = A[2] + g + hb[0];
    else bx = A[0] - g - hb[0];
    const PB = place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: o.plate, x: bx, y: by });
    const B = [PB.min[0] - e, PB.min[1] - e, PB.max[0] + e, PB.max[1] + e];

    // A full wrap opens at the top; the lower device can't slide in if the other one sits right above it.
    const lowerIsA = top.side === 'above', lowerIsB = top.side === 'below';
    const holdA = lowerIsA && o.hold === 'wrap' ? 'snap' : o.hold;
    const holdB = lowerIsB && o.hold === 'wrap' ? 'snap' : o.hold;
    if (holdA !== o.hold || holdB !== o.hold) notes.push('The lower device snaps in, since the upper cradle sits where it would slide in from the top.');

    const rA = buildBracket(wasm, P0, { ...o, hold: holdA, screws: 'none' });
    const rB = buildBracket(wasm, PB, { ...o, hold: holdB, screws: 'none' });
    notes.push(...rA.notes, ...rB.notes.map((n) => 'Second device: ' + n));

    // ports facing the other device
    const facing = { above: ['up', 'down'], below: ['down', 'up'], right: ['right', 'left'], left: ['left', 'right'] }[top.side];
    if (P0.zones.some((z) => z.side === facing[0] && (z.kind === 'ports' || z.kind === 'power')) && g < 45) notes.push(`The first device has ports facing the second one; widen the gap to about 45 mm so plugs fit.`);
    if (PB.zones.some((z) => z.side === facing[1] && (z.kind === 'ports' || z.kind === 'power')) && g < 45) notes.push(`The second device has ports facing the first one; widen the gap to about 45 mm so plugs fit.`);

    // back plate: everything between and around the two cradles
    const U = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])];
    const vertical = top.side === 'above' || top.side === 'below';
    let px0 = U[0], py0 = U[1], px1 = U[2], py1 = U[3];
    if (o.screws === 'plate') {
      if (o.earAxis === 'x') { px0 -= o.extend; px1 += o.extend; } else { py1 += o.extend; if (o.earAxis !== 'top') py0 -= o.extend; }
    }
    const rr = 5;
    const plateCS = keep(keep(CrossSection.square([px1 - px0 - 2 * rr, py1 - py0 - 2 * rr])).offset(rr, 'Round', 2, 48));
    const solids = [keep(keep(plateCS.extrude(o.plate)).translate([px0 + rr, py0 + rr, 0]))];
    /** @type {number[][]} */
    const holes = [];
    const earLen = Math.max(12, o.headD / 2 + 8), earW = Math.max(16, o.headD + 7);
    if (o.screws === 'outside') {
      const sidesY = o.earAxis === 'top' ? [1] : [-1, 1];
      if (o.earAxis === 'x') {
        for (const sx of [-1, 1]) for (const y of [U[1] + earW / 2 + 2, U[3] - earW / 2 - 2]) {
          const xe = sx < 0 ? U[0] : U[2];
          solids.push(keep(Manifold.cylinder(o.plate, earW / 2, earW / 2, 48).translate([xe + sx * (earLen - earW / 2), y, 0])));
          solids.push(keep(Manifold.cube([earLen, earW, o.plate]).translate([sx < 0 ? xe - earLen + earW / 2 : xe - earW / 2, y - earW / 2, 0])));
          holes.push([xe + sx * (earLen - earW / 2), y]);
        }
      } else {
        for (const sy of sidesY) for (const x of [U[0] + earW / 2 + 2, U[2] - earW / 2 - 2]) {
          const ye = sy < 0 ? U[1] : U[3];
          solids.push(keep(Manifold.cylinder(o.plate, earW / 2, earW / 2, 48).translate([x, ye + sy * (earLen - earW / 2), 0])));
          solids.push(keep(Manifold.cube([earW, earLen, o.plate]).translate([x - earW / 2, sy < 0 ? ye - earLen + earW / 2 : ye - earW / 2, 0])));
          holes.push([x, ye + sy * (earLen - earW / 2)]);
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
      for (const [P, R] of [[P0, A], [PB, B]]) {
        const ins = Math.max(o.headD / 2 + 4, 12) + e;
        holes.push([R[0] + ins, R[1] + ins], [R[2] - ins, R[3] - ins]);
        void P;
      }
      notes.push('With two devices on one plate, the back plate stays solid and carries two screws under each device.');
    }
    void vertical;

    const fromMesh = (/** @type {{ positions: Float32Array, indices: Uint32Array }} */ r) => {
      const me = new Mesh({ numProp: 3, vertProperties: r.positions, triVerts: r.indices });
      me.merge();
      return keep(new Manifold(me));
    };
    let part = keep(Manifold.union([...solids, fromMesh(rA), fromMesh(rB)]));
    const cuts = [];
    for (const [x, y, slot = 0] of holes) {
      const at = slot > 0 ? [[x - slot / 2, y], [x + slot / 2, y]] : [[x, y]];
      const shape = (/** @type {(cx: number, cy: number) => any} */ make) => (at.length === 1 ? make(at[0][0], at[0][1]) : keep(Manifold.hull(at.map(([cx, cy]) => make(cx, cy)))));
      cuts.push(shape((cx, cy) => keep(Manifold.cylinder(o.plate + 2, o.screwD / 2, o.screwD / 2, 48).translate([cx, cy, -1]))));
      if (o.headD > 0) {
        const depth = (o.headD - o.screwD) / 2;
        cuts.push(shape((cx, cy) => keep(Manifold.cylinder(depth + 0.01, o.screwD / 2, o.headD / 2, 48).translate([cx, cy, o.plate - depth]))));
      }
    }
    if (cuts.length) part = keep(part.subtract(keep(Manifold.union(cuts))));
    const mesh = part.getMesh();
    const np = mesh.numProp;
    const V = mesh.vertProperties.length / np;
    const positions = new Float32Array(V * 3);
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * np + k];
    const bb = part.boundingBox();
    const span = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]];
    if (Math.max(...span) > 270 && !(top.side === 'above' || top.side === 'below')) notes.push(`At ${Math.round(Math.max(...span))} mm long it won’t fit a 270 mm bed; putting the second device above or below may fit.`);
    else if (Math.max(...span) > 270) notes.push(`At ${Math.round(Math.max(...span))} mm long it won’t fit a 270 mm bed; try a smaller gap or putting the second device to the side.`);
    const name = `${base.device.name.replace(/ \(edited\)$/, '')} and ${top.device.name.replace(/ \(edited\)$/, '')} wall plate`;
    return {
      parts: [{ name, positions, indices: new Uint32Array(mesh.triVerts), lift: 0 }],
      placed: [P0, PB],
      base: { holes, info: rA.info },
      posts: [],
      notes,
      min: [bb.min[0], bb.min[1], bb.min[2]],
      max: [bb.max[0], bb.max[1], bb.max[2]],
    };
  } finally {
    for (const t of trash) try { t.delete(); } catch { /* freed */ }
  }
}
