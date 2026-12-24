/**
 * The whole mount: the wall bracket, and optionally a second level in front of it,
 * either another device's cradle or a VESA plate. The second level prints as its own
 * part (printing it in place would leave a wide bridge in mid-air) and screws onto
 * four posts that rise from the wall bracket, outside the first device and clear of
 * its ports, antennas and vents.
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
 * @property {number[][]} posts [x, y] of each post (bigger second levels only)
 * @property {any[]} [clips] snap clips holding the second level, when it fits across the first bracket
 * @property {string[]} notes
 * @property {number[]} min bounds of everything on the wall
 * @property {number[]} max
 */

const POST = 9;
const GAP = 1;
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
  const zb = first.info.lipTop + GAP; // underside of the second level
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

  // When the second level fits across the first bracket in one direction, it snaps onto
  // thin clips that rise beside the bracket's walls: no posts, no screws, and the wall
  // screws stay under the first device.
  const inX = T[0] >= ox0 - 0.01 && T[2] <= ox1 + 0.01;
  const inY = T[1] >= oy0 - 0.01 && T[3] <= oy1 + 0.01;
  if (inX || inY) {
    const zr = first.max[2] + 0.2; // the top part rests on the walls
    const plateTop = zr + tpTop;
    const clipW = 12;
    const m2 = o.margin + clipW / 2 + 1;
    /** @param {'left'|'right'|'down'|'up'} side @param {number} a @param {boolean} [overVents] */
    const clear = (side, a, overVents = false) =>
      !P0.zones.some((z) => z.side === side && !(overVents && z.kind === 'vent') && (side === 'left' || side === 'right' ? a > z.min[1] - m2 && a < z.max[1] + m2 : a > z.min[0] - m2 && a < z.max[0] + m2));
    /** @param {'left'|'right'|'down'|'up'} side @param {boolean} [overVents] */
    const placeOn = (side, overVents = false) => {
      const vert = side === 'left' || side === 'right';
      const lo = (vert ? oy0 : ox0) + clipW / 2 + 3, hi = (vert ? oy1 : ox1) - clipW / 2 - 3;
      const out = [];
      for (const [want, dir] of [[lo + (hi - lo) * 0.12, 1], [hi - (hi - lo) * 0.12, -1]]) {
        const a = slide(want, lo, hi, (v) => clear(side, v, overVents), dir);
        if (a !== null && !out.some((b) => Math.abs(b - a) < clipW + 4)) out.push(a);
      }
      return out.map((a) => ({ side, a, w: clipW, plateTop }));
    };
    // Nothing stands at the top end: with a wrap the first device slides in there, and a hook there would only
    // act as a hard latch over it.
    /** @type {('left'|'right'|'down'|'up')[]} */
    const allowed = [];
    if (inX) allowed.push('left', 'right');
    if (inY) allowed.push('down');
    /** @param {boolean} overVents */
    const pick = (overVents) => allowed.flatMap((sd) => placeOn(sd, overVents));
    const paired = (/** @type {{ side: string }[]} */ c) => {
      const sd = new Set(c.map((x) => x.side));
      return (sd.has('left') && sd.has('right')) || (sd.has('down') && sd.has('up'));
    };
    let clips = pick(false);
    if (!paired(clips)) {
      clips = pick(true);
      if (paired(clips)) notes.push('Some clips stand beside the first device’s side vents, since those sides have no free spot; each arm covers only a thin strip of them.');
    }
    const sides = new Set(clips.map((c) => c.side));
    const opposite = paired(clips);
    if (opposite) {
      const withClips = buildBracket(wasm, P0, { ...o, clips });
      const g = CLIP_GAP - 0.2;
      const xs = sides.has('left') ? [ox0 - g, ox1 + g] : [Math.min(T[0], ox0), Math.max(T[2], ox1)];
      const ys = sides.has('down') ? [oy0 - g, oy1 + g] : [Math.min(T[1], oy0), Math.max(T[3], oy1)];
      const plateRect = [xs[0], ys[0], xs[1], ys[1]];
      const windows = P0.zones
        .filter((z) => z.side === 'out')
        .map((z) => [z.min[0] - o.margin, z.min[1] - o.margin, z.max[0] + o.margin, z.max[1] + o.margin]);
      const placed = [P0];
      /** @type {AssemblyPart} */
      let topPart;
      if (top.kind === 'device' && PB) {
        const PBl = place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: tpTop, x: cxA + top.dx, y: cyA + top.dy });
        const r = buildBracket(wasm, PBl, { ...o, screws: 'none', plateRect, windows });
        topPart = { name: `${top.device.name.replace(/ \(edited\)$/, '')} top cradle`, positions: r.positions, indices: r.indices, lift: zr };
        placed.push(place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: zr + tpTop, x: cxA + top.dx, y: cyA + top.dy }));
        notes.push(...r.notes.map((n) => 'Top: ' + n));
      } else {
        const vt = /** @type {TopVesa} */ (top);
        topPart = { ...vesaPlate(wasm, plateRect, vt.patterns, [cxA + vt.dx, cyA + vt.dy], [], windows), name: `VESA ${vt.patterns.join(' and ')} plate`, lift: zr };
        notes.push('The VESA plate takes M4 screws; drop an M4 nut into each pocket on the back before it goes on.');
      }
      notes.splice(0, first.notes.length, ...withClips.notes);
      notes.push(`Print the top as its own part. It presses straight onto the wall bracket and the ${clips.length} clips snap over its edges, so it needs no screws.${o.hold === 'wrap' ? ' The top end stays clear, so the first device still slides in and out with the top part on.' : ''}`);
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
  }

  // posts: just outside the first bracket's walls, clear of its openings and screws
  const m = o.margin + POST / 2 + 1;
  const holeClear = o.headD / 2 + POST / 2 + 1.5;
  /** @param {number} x @param {number} y */
  const blockedAt = (x, y) => {
    for (const z of P0.zones) {
      if ((z.side === 'left' && x < ox0 + 1) || (z.side === 'right' && x > ox1 - 1)) {
        if (y > z.min[1] - m && y < z.max[1] + m) return true;
      }
      if ((z.side === 'down' && y < oy0 + 1) || (z.side === 'up' && y > oy1 - 1)) {
        if (x > z.min[0] - m && x < z.max[0] + m) return true;
      }
    }
    return first.holes.some(([hx, hy]) => Math.hypot(hx - x, hy - y) < holeClear);
  };
  /** @param {'x'|'y'} axis @returns {number[][] | null} */
  const tryAxis = (axis) => {
    const out = [];
    if (axis === 'x') {
      const s0 = Math.min(T[1], oy0) + POST / 2, s1 = Math.max(T[3], oy1) - POST / 2;
      for (const x of [ox0 - POST / 2, ox1 + POST / 2]) {
        for (const want of [s0, s1]) {
          const y = slide(want, s0, s1, (v) => !blockedAt(x, v), want === s0 ? 1 : -1);
          if (y === null) return null;
          out.push([x, y]);
        }
      }
    } else {
      const s0 = Math.min(T[0], ox0) + POST / 2, s1 = Math.max(T[2], ox1) - POST / 2;
      for (const y of [oy0 - POST / 2, oy1 + POST / 2]) {
        for (const want of [s0, s1]) {
          const x = slide(want, s0, s1, (v) => !blockedAt(v, y), want === s0 ? 1 : -1);
          if (x === null) return null;
          out.push([x, y]);
        }
      }
    }
    // the two posts on a side must be far enough apart to hold the plate square
    const spread = axis === 'x' ? Math.abs(out[1][1] - out[0][1]) : Math.abs(out[1][0] - out[0][0]);
    return spread >= 25 ? out : null;
  };
  const sideLenX = oy1 - oy0, sideLenY = ox1 - ox0;
  const openX = P0.zones.filter((z) => z.side === 'left' || z.side === 'right').reduce((s, z) => s + z.max[1] - z.min[1], 0) / sideLenX;
  const openY = P0.zones.filter((z) => z.side === 'down' || z.side === 'up').reduce((s, z) => s + z.max[0] - z.min[0], 0) / sideLenY;
  const order = /** @type {('x'|'y')[]} */ (openX <= openY ? ['x', 'y'] : ['y', 'x']);
  let posts = tryAxis(order[0]) ?? tryAxis(order[1]);
  if (!posts) {
    notes.push('Every side of the first device is busy with ports or antennas, so the posts sit at the corners and may be close to a cable.');
    posts = [[ox0 - POST / 2, oy0 - POST / 2], [ox1 + POST / 2, oy0 - POST / 2], [ox0 - POST / 2, oy1 + POST / 2], [ox1 + POST / 2, oy1 + POST / 2]];
  }

  // the wall bracket again, now with posts
  const withPosts = buildBracket(wasm, P0, { ...o, posts: posts.map(([x, y]) => ({ x, y, size: POST, top: zb })) });
  notes.splice(0, first.notes.length, ...withPosts.notes);

  // second level's plate covers its own footprint and reaches the posts
  const pad = POST / 2 + 2.5;
  const plateRect = [
    Math.min(T[0], ...posts.map((p) => p[0] - pad)),
    Math.min(T[1], ...posts.map((p) => p[1] - pad)),
    Math.max(T[2], ...posts.map((p) => p[0] + pad)),
    Math.max(T[3], ...posts.map((p) => p[1] + pad)),
  ];
  // keep the first device's screen or LEDs visible through the second level
  const windows = P0.zones
    .filter((z) => z.side === 'out')
    .map((z) => [z.min[0] - o.margin, z.min[1] - o.margin, z.max[0] + o.margin, z.max[1] + o.margin]);

  /** @type {AssemblyPart} */
  let topPart;
  const placed = [P0];
  if (top.kind === 'device' && PB) {
    const r = buildBracket(wasm, PB, { ...o, screws: 'none', plateRect, topHoles: posts, windows });
    topPart = { name: `${top.device.name.replace(/ \(edited\)$/, '')} top cradle`, positions: r.positions, indices: r.indices, lift: zb };
    notes.push(...r.notes.map((n) => 'Top: ' + n));
    placed.push(place(top.device, { wallFace: top.wallFace, downFace: top.downFace, z0: zb + tpTop, x: cxA + top.dx, y: cyA + top.dy }));
  } else {
    const vt = /** @type {TopVesa} */ (top);
    topPart = { ...vesaPlate(wasm, plateRect, vt.patterns, [cxA + vt.dx, cyA + vt.dy], posts.map(([x, y]) => ({ x, y, d: 3.4, head: 6.6 })), windows), name: `VESA ${vt.patterns.join(' and ')} plate`, lift: zb };
    notes.push(`The VESA plate takes M4 screws; drop an M4 nut into each pocket on the back before you screw it to the posts.`);
  }
  notes.push('The second level is wider than the first bracket both ways, so it stands on posts. Shift it or pick a smaller device to use clips instead.');
  notes.push(`Print the top as its own part. It fastens to the ${posts.length} posts with M3 × 12 mm or #4 × 1/2 in self-tapping screws.`);
  if (P0.faceOn.out === 'top' && P0.zones.some((z) => z.kind === 'antenna')) notes.push('The first device’s antennas swing out from the wall when raised, and the top part is in their way.');

  const min = [Math.min(withPosts.min[0], plateRect[0]), Math.min(withPosts.min[1], plateRect[1]), 0];
  const max = [Math.max(withPosts.max[0], plateRect[2]), Math.max(withPosts.max[1], plateRect[3]), zb + boundsZ(topPart.positions)];
  return {
    parts: [{ name: name0, positions: withPosts.positions, indices: withPosts.indices, lift: 0 }, topPart],
    placed,
    base: withPosts,
    posts,
    notes,
    min,
    max,
  };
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
