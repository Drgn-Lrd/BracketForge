/**
 * Builds the bracket as one solid with Manifold. Coordinates are wall coordinates
 * (X right, Y up, Z out of the wall), which is also how it prints: the wall side
 * goes on the bed, so the plate and the screw holes need no supports.
 *
 * Every part of a device face that has ports, power, antennas, vents or a screen
 * is cut out of the walls and lips that would cover it, so the bracket can't
 * block a cable, an antenna or the air flow.
 */

/** @typedef {import('./layout.js').Placed} Placed */
/** @typedef {import('./layout.js').Side} Side */

/**
 * @typedef {object} BracketOptions
 * @property {'hidden'|'inside'|'outside'|'plate'|'both'|'frame'|'none'} screws where the screws go: open frame with two bars under the device,
 *   round ears inside under the device on an open frame, ears outside, or a solid plate past the device
 * @property {'wrap'|'snap'|'shelf'} hold full wrap (slide in from the top), snap in, or sitting on a shelf with a low rim
 * @property {number} [plugRoom] shelf: how far the device stands off the wall, for plugs in its back (the layout places it there)
 * @property {number} [screwCount] screws to the wall: 4 (default), 6 or 8; half on each of two edges
 * @property {'round'|'slot'|'keyhole'|'double'} [holeType] the screw holes: countersunk, level-adjust slots, keyhole slots, or double keyhole slots
 * @property {'up'|'side'} [keyholeDir] keyhole slots run up and down (default) or side to side
 * @property {boolean} [screwRing] with 8: a screw at each corner and one in the middle of every side instead
 * @property {'auto'|'top'|'x'|'y'} earAxis where ears or the extended plate go: top (default), top and bottom (y), or left and right (x)
 * @property {number} fit gap around the device, each side
 * @property {number} wall wall thickness
 * @property {number} plate plate thickness
 * @property {number} lip how far a wrap lip reaches over the device's face
 * @property {number} snap how far a snap lip reaches over it
 * @property {number} margin extra room around ports and antennas
 * @property {number} screwD screw clearance hole
 * @property {number} headD countersink diameter at the surface (0 = plain hole)
 * @property {number} extend how far the extended plate reaches past the walls
 * @property {number[]} [plateRect] plate outline [x0, y0, x1, y1] in place of the usual one (stacked parts)
 * @property {{ x: number, y: number, size: number, top: number }[]} [posts] columns from the plate up to `top`,
 *   each with a pilot hole in its top for an M3 or #4 screw
 * @property {number[][]} [topHoles] countersunk M3 holes through the plate, from the device side
 * @property {boolean} [ventWindows] open the plate under vents on the face against the wall (default off: solid)
 * @property {number[][]} [windows] extra openings through the plate [x0, y0, x1, y1]
 * @property {{ side: 'left'|'right'|'down'|'up', a: number, w: number, plateTop: number, type?: 'snap'|'hook'|'screw', z0?: number, stop?: 'lo'|'hi', lock?: boolean }[]} [clips]
 *   flexing arms just outside the walls that hook over the edge of a stacked part's plate
 */

/** @type {BracketOptions} */
export const DEFAULTS = {
  screws: 'hidden',
  hold: 'wrap',
  earAxis: 'auto',
  fit: 0.4,
  wall: 3,
  plate: 4,
  lip: 2.5,
  snap: 1.2,
  margin: 2,
  screwD: 4.5,
  headD: 8.5,
  extend: 22,
};

export const SCREWS = {
  m4: { label: '#8 or M4 flat head', screwD: 4.5, headD: 8.5 },
  m35: { label: '#6 or M3.5 flat head', screwD: 4, headD: 7.5 },
  m5: { label: '#10 or M5 flat head', screwD: 5.5, headD: 10 },
  pan4: { label: '#8 or M4 pan head (no countersink)', screwD: 4.5, headD: 0 },
};

const SEG = 48;
/** Gap between a wall and a clip arm standing just outside it. */
export const CLIP_GAP = 0.6;
const EPS = 0.01;

/**
 * @typedef {object} BracketResult
 * @property {Float32Array} positions
 * @property {Uint32Array} indices
 * @property {number[][]} holes screw positions [x, y] in wall coords
 * @property {number[]} min
 * @property {number[]} max
 * @property {number} volume mm3
 * @property {string[]} notes plain-language notes about the result
 * @property {{ cavity: number[], outer: number[], top: number, lipTop: number, open: Side[] }} info
 */

/**
 * @param {any} wasm loaded Manifold module
 * @param {Placed} placed
 * @param {Partial<BracketOptions>} [options]
 * @returns {BracketResult}
 */
export function buildBracket(wasm, placed, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const { Manifold, CrossSection } = wasm;
  /** @type {any[]} */
  const trash = [];
  /** @template T @param {T} m @returns {T} */
  const keep = (m) => (trash.push(m), m);
  /** @param {number[]} a @param {number[]} b */
  const box = (a, b) => keep(Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a));
  /** rounded rectangle, extruded from z0 to z1 */
  const rbox = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ r) => {
    const rr = Math.max(0.01, Math.min(r, (x1 - x0) / 2 - 0.01, (y1 - y0) / 2 - 0.01));
    const cs = keep(CrossSection.square([x1 - x0 - 2 * rr, y1 - y0 - 2 * rr]));
    const off = keep(cs.offset(rr, 'Round', 2, SEG));
    const ex = keep(off.extrude(z1 - z0));
    return keep(ex.translate([x0 + rr, y0 + rr, z0]));
  };
  /** @param {number[][]} pts */
  const hull = (pts) => keep(Manifold.hull(pts));
  const notes = [];
  // folded flat antennas take both sides end to end, so nothing could hold a device sliding in: it snaps in instead
  const sideLen = (/** @type {string} */ side) => (side === 'left' || side === 'right' ? placed.max[1] - placed.min[1] : placed.max[0] - placed.min[0]);
  const foldedSides = placed.zones.filter((z) => z.kind === 'antenna' && z.feature?.width && placed.device.antennas !== 'raised' &&
    ((z.side === 'left' || z.side === 'right') ? z.max[1] - z.min[1] : z.max[0] - z.min[0]) > 0.8 * sideLen(z.side));
  if (o.hold === 'wrap' && foldedSides.length >= 2) {
    o.hold = 'snap';
    notes.push('With the antennas folded flat, both sides have to stay open, so it can’t slide in; it snaps in instead. Keep the antennas raised to slide it in with side holders under them.');
  }

  try {
    const P = placed;
    const cx0 = P.min[0] - o.fit, cx1 = P.max[0] + o.fit;
    const cy0 = P.min[1] - o.fit, cy1 = P.max[1] + o.fit;
    const zt = P.max[2] + o.fit; // underside of the lips
    const lipT = 2;
    const lipTop = zt + lipT;
    const ox0 = cx0 - o.wall, ox1 = cx1 + o.wall, oy0 = cy0 - o.wall;
    let oy1 = cy1 + o.wall;
    // on a shelf: a floor under the device and a low rim round its footprint; the back plate reaches high enough
    // for two rows of screws above the rim, even for a short device
    const shelf = o.hold === 'shelf';
    const RIM = 10, FLOOR = o.wall + 1;
    // a round, flat device lying flat on the wall: a round cradle instead of the box walls
    const roundOn = !shelf && placed.device.shape === 'puck' && (placed.faceOn.wall === 'top' || placed.faceOn.wall === 'bottom');
    if (shelf && !o.plateRect) oy1 = Math.max(oy1, cy0 + RIM + 50);

    // How much of each side must stay open, to choose ear sides and snap sides.
    /** @type {Record<string, number>} */
    const blocked = { left: 0, right: 0, down: 0, up: 0 };
    for (const z of P.zones) {
      if (z.side === 'left' || z.side === 'right') blocked[z.side] += z.max[1] - z.min[1];
      if (z.side === 'down' || z.side === 'up') blocked[z.side] += z.max[0] - z.min[0];
    }
    const lenX = cx1 - cx0, lenY = cy1 - cy0;
    const fracX = (blocked.left + blocked.right) / (2 * lenY); // share of the left and right sides that's open
    const fracY = (blocked.down + blocked.up) / (2 * lenX);
    // Ears and the extended plate go along the top by default, where they stay clear of
    // cables that hang down; 'y' is top and bottom, 'x' is left and right.
    void fracX; void fracY;
    // a shelf has braces under it, so its ears and plate strip go along the top only (or the sides)
    const earAxis0 = o.earAxis === 'auto' ? 'y' : o.earAxis;
    const earAxis = shelf && earAxis0 === 'y' ? 'top' : earAxis0;
    if (shelf && earAxis0 === 'y' && (o.screws === 'outside' || o.screws === 'plate' || o.screws === 'both')) notes.push('On a shelf, the ears go along the top (braces hold the shelf up from underneath), all four screws above the load.');
    /** @type {number[]} */
    const ySides = earAxis === 'top' ? [1] : [-1, 1];
    // keyhole slots: a head hole and a narrow slot; khSpan is the whole length, centered on the screw's spot
    const holeType = o.holeType ?? 'round';
    const kh = holeType === 'keyhole' || holeType === 'double';
    const khHeadR = Math.max(o.headD, o.screwD + 3) / 2 + 0.3, khL = khHeadR + 4;
    const khSpan = holeType === 'double' ? 2 * (khL + khHeadR) : khL + 2 * khHeadR;
    const extend = kh ? Math.max(o.extend, khSpan + 5) : o.extend;
    // which way the narrow slot runs: up and down (default), or side to side
    const khH = kh && o.keyholeDir === 'side', khV = kh && !khH;
    const stepX = khH ? khSpan + 3 : o.headD + 3, stepY = khV ? khSpan + 3 : o.headD + 3;

    // ---- plate outline
    let px0 = ox0, px1 = ox1, py0 = oy0, py1 = oy1;
    if (o.plateRect) [px0, py0, px1, py1] = o.plateRect;
    else if (o.screws === 'plate') {
      // a full-width strip past the walls (the whole plate is one piece with the bracket)
      if (o.screwRing && (o.screwCount ?? 4) >= 8) { px0 -= extend; px1 += extend; py0 -= extend; py1 += extend; }
      else if (earAxis === 'x') { px0 -= extend; px1 += extend; }
      else { if (ySides.includes(-1)) py0 -= extend; py1 += extend; }
    }
    /** @type {any[]} */
    const solids = [];
    /** @type {any[]} pieces added after the openings are cut */
    const late = [];
    let toLate = false;
    solids.push(rbox(px0, py0, px1, py1, 0, o.plate, o.screws === 'plate' ? 5 : 3));

    // ---- ears: small round tabs flat on the wall, near the corners
    /** @type {number[][]} [x, y, slot length along the edge] */
    const holes = [];
    /**
     * The cuts for one screw hole. Round: a countersunk hole. Slot: the same, stretched left and right so the bracket
     * can be leveled. Keyhole: a hole the screw head passes through, a narrow slot above it, and a recess on the device
     * side along the slot, like a counterbore, so the head ends up flush once the screw is tightened. Double keyhole: the head hole in the
     * middle with a narrow slot both up and down, so it hangs whichever way up the bracket goes.
     * @param {number} x @param {number} y @param {number} slot0 a slot length the screw style asks for @param {boolean} room clear the head's way up to the lips
     */
    const holeCuts = (x, y, slot0, room) => {
      const out = [];
      const cyl = (/** @type {number} */ h, /** @type {number} */ r0, /** @type {number} */ r1, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ z) => keep(Manifold.cylinder(h, r0, r1, SEG).translate([cx, cy, z]));
      const hullOf = (/** @type {number[][]} */ at, /** @type {(cx: number, cy: number) => any} */ make) => (at.length === 1 ? make(at[0][0], at[0][1]) : keep(Manifold.hull(at.map(([cx, cy]) => make(cx, cy)))));
      if (holeType === 'keyhole' || holeType === 'double') {
        const headR = khHeadR, shankR = o.screwD / 2, L = khL;
        const headT = 3.4; // pocket depth for a pan or flat head standing off the wall
        // the head hole below the slot (so the bracket drops onto the screws), the whole thing centered on (x, y)
        // side to side: the same, turned so the slot runs right of the head hole (or both ways for a double)
        const d = holeType === 'double' ? 0 : L / 2;
        const [hx, hy] = khH ? [x - d, y] : [x, y - d];
        const ends = holeType === 'double'
          ? (khH ? [[x - L, y], [x + L, y]] : [[x, y - L], [x, y + L]])
          : (khH ? [[hx, y], [hx + L, y]] : [[x, hy], [x, hy + L]]);
        out.push(cyl(o.plate + 2, headR, headR, hx, hy, -1));
        out.push(hullOf(ends, (cx, cy) => cyl(o.plate + 2, shankR, shankR, cx, cy, -1)));
        // the recess for the head is on the device side, like a counterbore, running the length of the slot
        out.push(hullOf(ends, (cx, cy) => cyl(headT + 1, headR, headR, cx, cy, o.plate - headT)));
        if (room) out.push(hullOf(ends, (cx, cy) => cyl(lipTop + 1, headR, headR, cx, cy, o.plate)));
        return out;
      }
      const slot = holeType === 'slot' ? Math.max(slot0, 6) : slot0;
      const at = slot > 0 ? [[x - slot / 2, y], [x + slot / 2, y]] : [[x, y]];
      out.push(hullOf(at, (cx, cy) => cyl(o.plate + 2, o.screwD / 2, o.screwD / 2, cx, cy, -1)));
      if (o.headD > 0) {
        const depth = (o.headD - o.screwD) / 2;
        out.push(hullOf(at, (cx, cy) => cyl(depth + EPS, o.screwD / 2, o.headD / 2, cx, cy, o.plate - depth)));
        if (room) out.push(hullOf(at, (cx, cy) => cyl(lipTop + 1, o.headD / 2, o.headD / 2, cx, cy, o.plate)));
      }
      return out;
    };
    if ((holeType === 'keyhole' || holeType === 'double') && o.plate < 5.8) notes.push('Keyhole slots need room for the screw heads in their recess; make the plate at least 6 mm thick.');
    const earLen0 = Math.max(12, o.headD / 2 + 8);
    const earW = Math.max(16, o.headD + 7);
    // ears on the top and bottom run long enough for a keyhole along them; ears on the sides get wide enough
    const earLenY = khV ? khSpan + 4.5 : earLen0, holeOffY = khV ? khSpan / 2 + 1.5 : earLen0 - earW / 2;
    const earWY = khH ? Math.max(earW, khSpan + 6) : earW;
    const earLen = khH ? khSpan + 4.5 : earLen0, holeOffX = khH ? khSpan / 2 + 1.5 : earLen0 - earW / 2;
    const earWX = khV ? Math.max(earW, khSpan + 6) : earW;
    // two spots along an edge, as far apart as fits but never so close that the screw heads meet
    const pairAlong = (/** @type {number} */ a, /** @type {number} */ b) => {
      const half = Math.max((b - a) / 2 - earW / 2 - 2, (o.headD + 3) / 2);
      return [(a + b) / 2 - half, (a + b) / 2 + half];
    };
    // k spots spread between two ends, never so close that the screw heads meet
    const spread = (/** @type {number} */ p0, /** @type {number} */ p1, /** @type {number} */ k, minStep = o.headD + 3) => {
      if (k <= 1) return [(p0 + p1) / 2];
      const step = Math.max((p1 - p0) / (k - 1), minStep);
      const mid = (p0 + p1) / 2;
      return Array.from({ length: k }, (_, i) => mid + (i - (k - 1) / 2) * step);
    };
    const nScrews = Math.max(4, Math.round((o.screwCount ?? 4) / 2) * 2);
    const perSide = nScrews / 2;
    // spots along one edge of the bracket: half the screws on each of two edges, or all of them when only the top carries screws
    const along = (/** @type {number} */ a, /** @type {number} */ b) => {
      const [p0, p1] = pairAlong(a, b);
      return spread(p0, p1, ySides.length === 1 && earAxis !== 'x' ? nScrews : perSide, stepX);
    };
    // eight in a ring: a screw at each corner and one in the middle of every side
    const ring = !!o.screwRing && nScrews === 8 && !shelf;
    const outsideEars = o.screws === 'outside' || o.screws === 'both';
    /** grooves across the roots of ears that snap off */
    const snapLines = [];
    if (outsideEars && ring) {
      // three ears along the top and bottom (corners and middle), and one in the middle of each side
      for (const sgn of [-1, 1]) {
        const ye = sgn < 0 ? oy0 : oy1;
        for (const xc of spread(...pairAlong(ox0, ox1), 3, stepX)) {
          const ya = sgn < 0 ? ye - earLenY : ye - 4, yb = sgn < 0 ? ye + 4 : ye + earLenY;
          solids.push(rbox(xc - earWY / 2, ya, xc + earWY / 2, yb, 0, o.plate, earW / 2 - 0.5));
          holes.push([xc, ye + sgn * holeOffY]);
          if (o.screws === 'both') snapLines.push([xc - earWY / 2 - 1, Math.min(ye + sgn * 0.4, ye + sgn * 1.4), xc + earWY / 2 + 1, Math.max(ye + sgn * 0.4, ye + sgn * 1.4)]);
        }
        const xe = sgn < 0 ? ox0 : ox1, yc = (oy0 + oy1) / 2;
        const xa = sgn < 0 ? xe - earLen : xe - 4, xb = sgn < 0 ? xe + 4 : xe + earLen;
        solids.push(rbox(xa, yc - earWX / 2, xb, yc + earWX / 2, 0, o.plate, earW / 2 - 0.5));
        holes.push([xe + sgn * holeOffX, yc]);
        if (o.screws === 'both') snapLines.push([Math.min(xe + sgn * 0.4, xe + sgn * 1.4), yc - earWX / 2 - 1, Math.max(xe + sgn * 0.4, xe + sgn * 1.4), yc + earWX / 2 + 1]);
      }
    } else if (outsideEars) {
      if (earAxis === 'x') {
        for (const sgn of [-1, 1]) {
          const xe = sgn < 0 ? ox0 : ox1;
          // never fewer than two ears per side, so the bracket has at least four screws and can't twist
          for (const yc of spread(...pairAlong(oy0, oy1), perSide, stepY)) {
            const xa = sgn < 0 ? xe - earLen : xe - 4, xb = sgn < 0 ? xe + 4 : xe + earLen;
            solids.push(rbox(xa, yc - earWX / 2, xb, yc + earWX / 2, 0, o.plate, earW / 2 - 0.5));
            holes.push([xe + sgn * holeOffX, yc]);
            if (o.screws === 'both') snapLines.push([Math.min(xe + sgn * 0.4, xe + sgn * 1.4), yc - earWX / 2 - 1, Math.max(xe + sgn * 0.4, xe + sgn * 1.4), yc + earWX / 2 + 1]);
          }
        }
      } else {
        for (const sgn of ySides) {
          const ye = sgn < 0 ? oy0 : oy1;
          for (const xc of along(ox0, ox1)) {
            const ya = sgn < 0 ? ye - earLenY : ye - 4, yb = sgn < 0 ? ye + 4 : ye + earLenY;
            solids.push(rbox(xc - earWY / 2, ya, xc + earWY / 2, yb, 0, o.plate, earW / 2 - 0.5));
            holes.push([xc, ye + sgn * holeOffY]);
            if (o.screws === 'both') snapLines.push([xc - earWY / 2 - 1, Math.min(ye + sgn * 0.4, ye + sgn * 1.4), xc + earWY / 2 + 1, Math.max(ye + sgn * 0.4, ye + sgn * 1.4)]);
          }
        }
      }
    }
    if (o.screws === 'plate' && !o.plateRect && ring) {
      // the plate reaches past every side: a screw in each corner square and one in the middle of each strip
      const xl = (px0 + ox0) / 2, xr = (px1 + ox1) / 2, yb = (py0 + oy0) / 2, yt = (py1 + oy1) / 2;
      const xm = (ox0 + ox1) / 2, ym = (oy0 + oy1) / 2;
      holes.push([xl, yb], [xr, yb], [xl, yt], [xr, yt], [xm, yb], [xm, yt], [xl, ym], [xr, ym]);
    } else if (o.screws === 'plate' && !o.plateRect) {
      // slotted holes along the middle of each strip, so the bracket can be leveled
      const slot = 6;
      if (earAxis === 'x') {
        for (const x of [(px0 + ox0) / 2, (px1 + ox1) / 2]) {
          const ys = perSide === 2 ? [oy0 + (oy1 - oy0) * 0.25, oy0 + (oy1 - oy0) * 0.75] : spread(oy0 + 10, oy1 - 10, perSide, stepY);
          for (const y of ys) holes.push([x, y, 0]);
        }
      } else {
        for (const sgn of ySides) {
          const y = sgn < 0 ? (py0 + oy0) / 2 : (py1 + oy1) / 2;
          const k = ySides.length === 1 ? nScrews : perSide;
          const xs = k === 2 ? [ox0 + (ox1 - ox0) * 0.22, ox0 + (ox1 - ox0) * 0.78] : spread(ox0 + (ox1 - ox0) * 0.1, ox1 - (ox1 - ox0) * 0.1, k, stepX);
          for (const x of xs) holes.push([x, y, k === 2 ? slot : 0]);
        }
      }
    }

    // ---- plate windows for vents on the wall face
    const windows = o.ventWindows ? P.zones.filter((z) => z.side === 'wall') : [];
    const inWindow = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ pad) =>
      windows.some((w) => x > w.min[0] - pad && x < w.max[0] + pad && y > w.min[1] - pad && y < w.max[1] + pad);

    // ---- posts in the corners when the device stands off the plate for a plug in its back (see below): the screws
    // under the device move in along the bars or the frame to keep clear of them
    const POST = 9;
    const postsIn = !shelf && P.min[2] - o.fit - o.plate > 3;
    const holeR = kh ? khSpan / 2 + 2 : Math.max(o.headD, o.screwD + 3) / 2 + 1.5;
    const postRoom = postsIn ? POST + holeR + 0.5 : 0;

    // ---- hidden screws under the device
    /** @type {number[][]} ears inside: round tabs at the inner corners, under the device */
    const insideTabs = [];
    const tabR = Math.max(8, o.headD / 2 + 3.5, kh ? khSpan / 2 + 2 : 0);
    if (roundOn && (o.screws === 'inside' || o.screws === 'hidden' || o.screws === 'both' || o.screws === 'frame')) {
      // behind the device, evenly round a circle inside its outline, starting on the diagonals
      const R = placed.device.size.w / 2 + o.fit, hr = kh ? khSpan / 2 + 2 : Math.max(o.headD, o.screwD + 3) / 2 + 1.5;
      const rh = Math.max(10, R - hr - 3), xm = (cx0 + cx1) / 2, ym = (cy0 + cy1) / 2;
      for (let k = 0; k < nScrews; k++) {
        const a = Math.PI / 4 + (k * 2 * Math.PI) / nScrews;
        holes.push([xm + rh * Math.cos(a), ym + rh * Math.sin(a)]);
      }
    } else if (shelf && (o.screws === 'inside' || o.screws === 'hidden' || o.screws === 'both' || o.screws === 'frame')) {
      // behind the device: a row just above the rim and a row near the top, reached before the device goes on
      for (const y of [cy0 + RIM + 10, oy1 - o.wall - 8]) {
        for (const x of spread(...pairAlong(cx0, cx1), perSide, stepX)) holes.push([x, y]);
      }
    } else if (o.screws === 'inside' && ring) {
      const xm = (cx0 + cx1) / 2, ym = (cy0 + cy1) / 2;
      for (const [x, y] of [[cx0 + tabR, cy0 + tabR], [cx1 - tabR, cy0 + tabR], [cx0 + tabR, cy1 - tabR], [cx1 - tabR, cy1 - tabR],
        [xm, cy0 + tabR], [xm, cy1 - tabR], [cx0 + tabR, ym], [cx1 - tabR, ym]]) { insideTabs.push([x, y]); holes.push([x, y]); }
    } else if (o.screws === 'inside') {
      // a tab at each inner corner, and with more than four screws, more tabs along the two long sides between them
      const alongX = lenX >= lenY;
      for (const sgn of [-1, 1]) {
        const tin = postsIn ? POST + tabR + 0.5 : tabR;
        const pts = alongX ? spread(cx0 + tin, cx1 - tin, perSide, Math.max(stepX, 2 * tabR + 1)).map((x) => [x, sgn < 0 ? cy0 + tabR : cy1 - tabR])
          : spread(cy0 + tin, cy1 - tin, perSide, Math.max(stepY, 2 * tabR + 1)).map((y) => [sgn < 0 ? cx0 + tabR : cx1 - tabR, y]);
        for (const [x, y] of pts) { insideTabs.push([x, y]); holes.push([x, y]); }
      }
    }
    // hidden: an open frame with two solid bars inside it, each carrying two screws, under the device
    /** @type {number[][]} [x0, y0, x1, y1] of each bar */
    const bars = [];
    /** @type {number[][]} screws on the bars, under the device */
    const barHoles = [];
    if (!shelf && !roundOn && (o.screws === 'hidden' || o.screws === 'both')) {
      const alongX = lenX >= lenY;
      const barW = (khV && alongX) || (khH && !alongX) ? Math.max(o.headD + 8, khSpan + 4) : o.headD + 8;
      const inset = Math.max(barW / 2 + 1, 9);
      const k = ring ? 3 : perSide;
      if (alongX) {
        for (const y of [cy0 + inset, cy1 - inset]) {
          bars.push([cx0, y - barW / 2, cx1, y + barW / 2]);
          for (const x of spread(cx0 + Math.max(inset, 12, postRoom), cx1 - Math.max(inset, 12, postRoom), k, stepX)) barHoles.push([x, y]);
        }
        // ring: one more in the middle of each short side, on a tab off the frame
        if (ring) for (const x of [cx0 + tabR, cx1 - tabR]) insideTabs.push([x, (cy0 + cy1) / 2]);
      } else {
        for (const x of [cx0 + inset, cx1 - inset]) {
          bars.push([x - barW / 2, cy0, x + barW / 2, cy1]);
          for (const y of spread(cy0 + Math.max(inset, 12, postRoom), cy1 - Math.max(inset, 12, postRoom), k, stepY)) barHoles.push([x, y]);
        }
        if (ring) for (const y of [cy0 + tabR, cy1 - tabR]) insideTabs.push([(cx0 + cx1) / 2, y]);
      }
      holes.push(...barHoles);
      if (ring) holes.push(...insideTabs);
    }

    /**
     * The shelf: a floor under the device and a low rim round where it stands, open at the back for the plugs. A round
     * device's rim follows the circle with a 45° point at the front; a boxy one gets 45° stops at its front corners
     * instead of a front rim, so nothing hangs over thin air when it prints on its back.
     */
    function shelfParts() {
      const circ = (/** @type {number} */ r, /** @type {number} */ x, /** @type {number} */ z) => keep(keep(CrossSection.circle(r, SEG)).translate([x, z]));
      const rect = (/** @type {number} */ x0, /** @type {number} */ z0, /** @type {number} */ x1, /** @type {number} */ z1) => keep(keep(CrossSection.square([x1 - x0, z1 - z0])).translate([x0, z0]));
      const poly = (/** @type {number[][]} */ pts) => keep(new CrossSection([pts]));
      const prism = (/** @type {any} */ cs, /** @type {number} */ ya, /** @type {number} */ yb) => keep(keep(keep(cs.extrude(yb - ya)).rotate([90, 0, 0])).translate([0, yb, 0]));
      const dev = P.device;
      const fz0 = P.min[2] - o.fit, fz1 = P.max[2] + o.fit;
      const down = P.faceOn.down;
      const round = !!dev.shape && (down === 'bottom' || down === 'top');
      let outer, rim, xMid = (cx0 + cx1) / 2, halfW = (cx1 - cx0) / 2 + o.wall;
      if (round) {
        const R0 = dev.size.w / 2;
        const xc = (P.min[0] + P.max[0]) / 2, zc = P.min[2] + R0;
        // a ball is narrower near its base: the rim hugs it at the rim's own height
        const above = dev.size.h - R0 - RIM;
        const r = (dev.shape === 'sphere' && above > 0 ? Math.sqrt(Math.max(R0 * R0 - above * above, (R0 * 0.4) ** 2)) : R0) + o.fit;
        const Ro = r + o.wall;
        xMid = xc; halfW = Ro;
        outer = keep(keep(CrossSection.hull([circ(Ro, xc, zc), circ(0.5, xc, zc + Ro * Math.SQRT2 - 0.5)])).add(rect(xc - Ro, 0, xc + Ro, zc)));
        const inner = keep(keep(CrossSection.hull([circ(r, xc, zc), circ(0.5, xc, zc + r * Math.SQRT2 - 0.5)])).add(rect(xc - r, o.plate, xc + r, zc)));
        rim = keep(outer.subtract(inner));
      } else {
        const G = 10;
        outer = rect(cx0 - o.wall, 0, cx1 + o.wall, fz1 + G);
        const stops = [poly([[cx0, fz1], [cx0, fz1 + G], [cx0 + G, fz1 + G]]), poly([[cx1, fz1], [cx1 - G, fz1 + G], [cx1, fz1 + G]])];
        rim = keep(keep(outer.subtract(rect(cx0, o.plate, cx1, fz1 + G + 1))).add(keep(CrossSection.union(stops))));
      }
      let sh = keep(Manifold.union([prism(outer, cy0 - FLOOR, cy0), prism(rim, cy0 - FLOOR, cy0 + RIM)]));
      const cuts = [];
      /** @type {number[][]} x spans of the cord slots */
      const slots = [];
      const room = P.min[2] - o.plate;
      for (const z of P.zones) {
        if (z.kind !== 'ports' && z.kind !== 'power') continue;
        const c = (z.min[0] + z.max[0]) / 2, half = Math.max(7, (z.max[0] - z.min[0]) / 2 + o.margin);
        // the cord from a plug in the back drops through a slot in the shelf behind the device
        if (z.side === 'wall' && room >= 5) slots.push([c - half, c + half]);
        if (z.side === 'wall' && room >= 5) cuts.push(box([c - half, cy0 - FLOOR - 1, o.plate], [c + half, cy0 + 1, Math.max(o.plate + 6, fz0 + 2)]));
        else if (z.side === 'out') cuts.push(box([c - half, cy0, fz1 - 1], [c + half, cy0 + RIM + 1, fz1 + 200]));
        else if (z.side === 'left' || z.side === 'right') {
          const zc2 = (z.min[2] + z.max[2]) / 2, hz = Math.max(7, (z.max[2] - z.min[2]) / 2 + o.margin);
          cuts.push(z.side === 'left' ? box([cx0 - 200, cy0, zc2 - hz], [cx0 + 1, cy0 + RIM + 1, zc2 + hz]) : box([cx1 - 1, cy0, zc2 - hz], [cx1 + 200, cy0 + RIM + 1, zc2 + hz]));
        }
      }
      if (cuts.length) sh = keep(sh.subtract(keep(Manifold.union(cuts))));
      // braces under the shelf, from the wall out along its underside, so the load isn't all on the joint
      const yb = cy0 - FLOOR;
      const G = Math.min(40, Math.max(15, (round ? (P.min[2] + dev.size.w / 2) : fz1) * 0.45));
      const braceX = [xMid - halfW + 4, xMid, xMid + halfW - 4].filter((x) => !slots.some(([a, b]) => x > a - 4 && x < b + 4));
      const braces = braceX.map((x) => hull([[x - 2, yb + 0.5, 0], [x + 2, yb + 0.5, 0], [x - 2, yb - G, 0], [x + 2, yb - G, 0], [x - 2, yb + 0.5, G], [x + 2, yb + 0.5, G]]));
      return [sh, ...braces];
    }

    /**
     * The round cradle: a wall round the lower half of the device with a lip over its front edge, so it slides down in
     * from the top. Snapping in, the lips stay only round the bottom and a flexing arm at the top clicks over the edge.
     * Ports, power and the like on its edge get a gap cut through the ring.
     */
    function roundParts() {
      const R = placed.device.size.w / 2 + o.fit, Ro = R + o.wall;
      const xc = (cx0 + cx1) / 2, yc = (cy0 + cy1) / 2;
      const circ = (/** @type {number} */ r) => keep(keep(CrossSection.circle(r, 96)).translate([xc, yc]));
      const lower = keep(keep(CrossSection.square([2 * Ro + 2, Ro + 1])).translate([xc - Ro - 1, yc - Ro - 1]));
      const wallCS = keep(keep(circ(Ro).subtract(circ(R))).intersect(lower));
      let lipArea = lower;
      if (o.hold !== 'wrap') {
        // round the bottom only, 50 degrees either side, so the device tilts in under them
        const pts = [[xc, yc]];
        for (let i = 0; i <= 20; i++) { const a = -Math.PI / 2 - 0.87 + (1.74 * i) / 20; pts.push([xc + (Ro + 2) * Math.cos(a), yc + (Ro + 2) * Math.sin(a)]); }
        lipArea = keep(new CrossSection([pts]));
      }
      const lipCS = keep(keep(circ(R).subtract(circ(R - o.lip))).intersect(lipArea));
      let ring = keep(Manifold.union([keep(wallCS.extrude(lipTop)), keep(keep(lipCS.extrude(lipTop - zt)).translate([0, 0, zt]))]));
      const out = [];
      if (o.hold !== 'wrap') {
        // a flexing arm at the top, with a lead-in, where the circle meets the top edge
        const t = o.wall - 0.6, e = yc + R, s0 = o.snap, a0 = xc - 8, a1 = xc + 8;
        out.push(box([a0, e, 0], [a1, e + t, lipTop]));
        const pts = [];
        for (const a of [a0, a1]) for (const [n, z] of [[e + t, zt], [e - s0, zt], [e - s0, zt + 0.6], [e + t, zt + 0.6 + s0 + 0.6], [e, zt + 0.6 + s0]]) pts.push([a, n, z]);
        out.push(hull(pts));
      }
      const gaps = [];
      for (const z of P.zones) {
        if (z.side === 'down' || z.side === 'up') gaps.push(box([z.min[0] - o.margin, z.side === 'down' ? yc - Ro - 1 : yc, o.plate], [z.max[0] + o.margin, z.side === 'down' ? yc : yc + Ro + 1, lipTop + 1]));
        else if (z.side === 'left' || z.side === 'right') gaps.push(box([z.side === 'left' ? xc - Ro - 1 : xc, z.min[1] - o.margin, o.plate], [z.side === 'left' ? xc : xc + Ro + 1, z.max[1] + o.margin, lipTop + 1]));
      }
      if (gaps.length) ring = keep(ring.subtract(keep(Manifold.union(gaps))));
      return [ring, ...out];
    }

    // ---- walls and lips
    const hold = o.hold;

    if (hold === 'shelf') {
      late.push(...shelfParts());
    } else if (roundOn) {
      late.push(...roundParts());
    } else if (hold === 'wrap') {
      const body = rbox(ox0, oy0, ox1, oy1, 0, lipTop, 3);
      solids.push(body);
    } else {
      // Snap in: rigid hooks along the bottom catch the lower edge, flexing arms at the top
      // click over the upper edge. Tilt the device in bottom first, then press the top.
      // Hooks and arms only go where that side is free of ports, antennas and vents.
      /** @param {Side} side @returns {number[][]} free stretches, in X for down/up and Y for left/right */
      const freeOn = (side, overVents = false) => {
        const k = side === 'left' || side === 'right' ? 1 : 0;
        let free = [k ? [cy0, cy1] : [cx0, cx1]];
        for (const z of P.zones) {
          if (z.side !== side || (overVents && z.kind === 'vent')) continue;
          const b0 = z.min[k] - o.margin - 0.5, b1 = z.max[k] + o.margin + 0.5;
          free = free.flatMap(([f0, f1]) => {
            const r = [];
            if (b0 > f0) r.push([f0, Math.min(f1, b0)]);
            if (b1 < f1) r.push([Math.max(f0, b1), f1]);
            return r;
          });
        }
        return free;
      };
      /**
       * One clip: a wall rising from the plate with a lip over the device's front edge.
       * @param {Side} side @param {number} a0 @param {number} a1 along-side span @param {number} reach lip reach
       * @param {boolean} flex thinner wall and a lead-in chamfer, so it bends out as the device goes in
       */
      const clip = (side, a0, a1, reach, flex) => {
        const out = toLate ? late : solids;
        const t = flex ? o.wall - 0.6 : o.wall;
        const zb = zt;
        const ch = flex ? reach : 0.4;
        const vert = side === 'left' || side === 'right';
        const e = side === 'left' ? cx0 : side === 'right' ? cx1 : side === 'down' ? cy0 : cy1;
        const sg = side === 'left' || side === 'down' ? 1 : -1; // inward
        const outer = e - sg * t;
        const lo = Math.min(outer, e), hi = Math.max(outer, e);
        out.push(vert ? box([lo, a0, 0], [hi, a1, lipTop]) : box([a0, lo, 0], [a1, hi, lipTop]));
        const pts = [];
        for (const a of [a0, a1]) {
          for (const [n, z] of [[outer, zb], [e + sg * reach, zb], [e + sg * reach, zb + 0.6], [outer, zb + 0.6 + ch + 0.6], [e, zb + 0.6 + ch]]) {
            pts.push(vert ? [n, a, z] : [a, n, z]);
          }
        }
        out.push(hull(pts));
      };
      /** @param {Side} side @param {number[][]} spans @param {boolean} flex @param {number} minLen */
      const clipsIn = (side, spans, flex, minLen) => {
        let n = 0;
        for (const [f0, f1] of spans) {
          const len = f1 - f0;
          if (len < minLen) continue;
          const count = Math.max(1, Math.min(3, Math.round(len / 60)));
          const w = Math.min(flex ? 16 : 14, len / count - 2);
          for (let i = 0; i < count; i++) {
            const c = f0 + len * ((i + 0.5) / count);
            clip(side, c - w / 2, c + w / 2, flex ? o.snap : o.lip, flex);
            n++;
          }
        }
        return n;
      };
      const midY = (cy0 + cy1) / 2;
      /** stretches of a left or right side in its lower or upper half */
      const half = (/** @type {Side} */ side, /** @type {boolean} */ upper, overVents = false) =>
        freeOn(side, overVents).map(([f0, f1]) => (upper ? [Math.max(f0, midY), f1] : [f0, Math.min(f1, midY)])).filter(([f0, f1]) => f1 > f0);
      // hooks: along the bottom, plus short legs up the sides at the bottom corners
      let hooks = clipsIn('down', freeOn('down'), false, 6);
      for (const side of /** @type {Side[]} */ (['left', 'right'])) {
        const low = half(side, false);
        if (low.length && low[0][0] <= cy0 + 0.01) {
          const len = Math.min(hooks ? 8 : 16, low[0][1] - low[0][0]);
          if (len >= 3) { clip(side, cy0, cy0 + len, o.lip, false); hooks++; }
        }
      }
      if (!hooks) {
        hooks += clipsIn('left', half('left', false), false, 6) + clipsIn('right', half('right', false), false, 6);
      }
      // arms: along the top, or high on the sides if the top is all ports
      let arms = clipsIn('up', freeOn('up'), true, 10);
      if (!arms) arms = clipsIn('left', half('left', true), true, 8) + clipsIn('right', half('right', true), true, 8);
      if (!arms) {
        // these stand where the vent openings get cut, so they go on after the cuts
        toLate = true;
        arms = clipsIn('left', half('left', true, true), true, 8) + clipsIn('right', half('right', true, true), true, 8);
        toLate = false;
        if (arms) notes.push('The snap arms sit over part of the side vents, since the top end and the rest of the sides are busy; each arm covers only a thin strip.');
      }
      if (!hooks || !arms) notes.push('There’s too little free edge for snap clips on this device, so the full wrap holds it better.');
      void lenX; void lenY;
    }

    let part = keep(Manifold.union(solids));

    // ---- hollow out the pocket
    const cut = [];
    if (roundOn) {
      notes.push(hold === 'wrap' ? 'It slides down into the round cradle from the top and rests in its lower half, under the lips.' : 'Tilt its bottom edge in under the lower lips, then press the top in until the arm at the top clicks.');
    } else if (hold === 'wrap') {
      cut.push(box([cx0, cy0, o.plate], [cx1, cy1, zt]));
      cut.push(box([cx0 + o.lip, cy0 + o.lip, o.plate], [cx1 - o.lip, oy1 + 1, lipTop + 1]));
      // open top: the device slides in from above
      cut.push(box([cx0, cy1 - EPS, o.plate], [cx1, oy1 + 1, lipTop + 1]));
      notes.push('The device slides in from the top, under the side lips, and rests on the bottom.');
    } else if (hold === 'shelf') {
      const room = Math.round(P.min[2] - o.plate);
      notes.push(`It sits on the shelf and lifts straight out; the low rim keeps it from sliding off.${room >= 5 ? ` It stands ${room} mm off the wall so the plug in its back fits, and the cord drops through the slot in the shelf.` : ''}`);
    } else {
      notes.push(`Hook the bottom edge under the bottom hooks, then press the top in until the arms click (they flex ${o.snap} mm).`);
    }

    // ---- keep features open
    const top = lipTop + 1;
    const m = o.margin;
    /** @type {Set<Side>} */
    const open = new Set();
    const END_WALL = 10;
    const HOLDER = 10;
    /** @type {Set<string>} */
    const holderVents = new Set();
    /** @type {Record<string, number[][]>} openings along each side, cut once merged */
    const spans = { left: [], right: [], down: [], up: [] };
    for (const z of shelf || roundOn ? [] : P.zones) {
      const vert = z.side === 'left' || z.side === 'right';
      if (vert || z.side === 'down' || z.side === 'up') {
        const lo = vert ? cy0 : cx0, hi = vert ? cy1 : cx1;
        let a0 = (vert ? z.min[1] : z.min[0]) - m, b0 = (vert ? z.max[1] : z.max[0]) + m;
        if (hold === 'wrap' && z.kind === 'vent') {
          // vents along a side keep wide holders, like the clips at the corners: a solid stretch of wall rising from
          // the plate with the lip over the device's edge, at each end of the side and spaced along the vents, with
          // the vents open between them
          a0 = Math.max(a0, lo + END_WALL);
          b0 = Math.min(b0, hi - END_WALL);
          // a holder goes right up against an antenna's spot on the same side, where it grips best
          let byAntenna = 0;
          for (const az of P.zones) {
            if (az.side !== z.side || az.kind !== 'antenna') continue;
            const aa = (vert ? az.min[1] : az.min[0]) - m, ab = (vert ? az.max[1] : az.max[0]) + m;
            if (aa >= b0 - 5 && aa <= b0 + 25) { b0 = Math.min(b0, aa - HOLDER); byAntenna++; }
            if (ab <= a0 + 5 && ab >= a0 - 25) { a0 = Math.max(a0, ab + HOLDER); byAntenna++; }
          }
          const L = b0 - a0;
          // the sides of a wrap only keep their end holders (see below), so no holders are spaced along side vents
          const k = vert ? 0 : Math.max(0, (L >= 40 ? Math.max(1, Math.floor((L + 10) / 45)) : 0) - byAntenna);
          const clipped = (vert ? z.min[1] : z.min[0]) - m < a0 - 0.5 || (vert ? z.max[1] : z.max[0]) + m > b0 + 0.5;
          if (k || byAntenna || clipped) holderVents.add(z.side);
          let start = a0;
          for (let i = 1; i <= k; i++) {
            const c = a0 + (i * L) / (k + 1);
            if (c - HOLDER / 2 - start >= 8) spans[z.side].push([start, c - HOLDER / 2]);
            start = c + HOLDER / 2;
          }
          if (b0 - start >= 8) spans[z.side].push([start, b0]);
        } else spans[z.side].push([a0, b0]);
        open.add(z.side);
        continue;
      }
      if (z.side === 'out') cut.push(box([Math.max(z.min[0] - m, cx0), Math.max(z.min[1] - m, cy0), zt - EPS], [Math.min(z.max[0] + m, cx1), Math.min(z.max[1] + m, cy1), top]));
      else if (z.side === 'wall') { if (o.ventWindows) cut.push(box([z.min[0], z.min[1], -1], [z.max[0], z.max[1], o.plate + 1])); }
      open.add(z.side);
    }
    // A wrap only needs the bottom and a holder at the top of each side: the rest of each side is left open, so
    // the device isn't boxed in. The top holder sits right below an antenna's spot when there is one.
    if (hold === 'wrap' && !roundOn) {
      for (const side of /** @type {const} */ (['left', 'right'])) {
        let b = cy1 - END_WALL;
        for (const az of P.zones) {
          if (az.side !== side || az.kind !== 'antenna') continue;
          const aa = az.min[1] - m;
          if (aa > cy0 + END_WALL + HOLDER && aa - HOLDER < b + END_WALL) b = Math.min(b, aa - HOLDER);
        }
        if (b - (cy0 + END_WALL) >= 8) { spans[side].push([cy0 + END_WALL, b]); open.add(side); }
      }
    }
    // A piece of wall left between two openings, or between an opening and the end of a side, that's too short to
    // stand on its own would only snap off, so it goes too. Nothing is left that doesn't rise solidly from the plate.
    const MIN_WALL = 8;
    /** @type {Record<string, number[][]>} */
    const merged = {};
    for (const side of /** @type {const} */ (['left', 'right', 'down', 'up'])) {
      merged[side] = [];
      for (const [a, b] of spans[side].sort((p, q) => p[0] - q[0])) {
        const last = merged[side][merged[side].length - 1];
        if (last && a - last[1] < MIN_WALL) last[1] = Math.max(last[1], b);
        else merged[side].push([a, b]);
      }
    }
    // a corner piece stands firm when the wall round the corner is there; with a wrap the top end is open
    const ends = { left: [cy0, cy1], right: [cy0, cy1], down: [cx0, cx1], up: [cx0, cx1] };
    const across = { left: ['down', 'up'], right: ['down', 'up'], down: ['left', 'right'], up: ['left', 'right'] };
    const cornerAt = { left: 0, right: 1, down: 0, up: 1 }; // which end of the perpendicular side this side meets
    // only the open top end of a wrap leaves a corner piece standing alone; any other corner is an L with the wall
    // round the corner, which stands firm
    const wallGoneNear = (/** @type {string} */ side, /** @type {number} */ endIdx) => side === 'up' && hold === 'wrap' && endIdx >= 0;
    for (const side of /** @type {const} */ (['left', 'right', 'down', 'up'])) {
      const [lo, hi] = ends[side];
      const vert = side === 'left' || side === 'right';
      const outerLo = vert ? oy0 - 1 : ox0 - 1, outerHi = vert ? oy1 + 1 : ox1 + 1;
      for (const sp of merged[side]) {
        if (sp[0] - lo < MIN_WALL && wallGoneNear(across[side][0], cornerAt[side])) sp[0] = outerLo;
        if (hi - sp[1] < MIN_WALL && wallGoneNear(across[side][1], cornerAt[side])) sp[1] = outerHi;
        if (sp[0] - lo < 2) sp[0] = Math.min(sp[0], outerLo);
        if (hi - sp[1] < 2) sp[1] = Math.max(sp[1], outerHi);
        if (side === 'left') cut.push(box([ox0 - 1, sp[0], o.plate], [cx0 + o.lip + 1, sp[1], top]));
        else if (side === 'right') cut.push(box([cx1 - o.lip - 1, sp[0], o.plate], [ox1 + 1, sp[1], top]));
        else if (side === 'down') cut.push(box([sp[0], oy0 - 1, o.plate], [sp[1], cy0 + o.lip + 1, top]));
        else cut.push(box([sp[0], cy1 - o.lip - 1, o.plate], [sp[1], oy1 + 1, top]));
      }
    }
    if (holderVents.size) notes.push(`Wide holders rise from the plate over the ends of the ${[...holderVents].map((sd) => (sd === 'left' || sd === 'right' ? sd + ' side' : sd === 'down' ? 'bottom' : 'top')).join(' and ')} vents to grip the device; the rest of the vents stay open.`);

    // ---- screw holes (countersunk from the side the screw goes in)
    for (const h of holes) cut.push(...holeCuts(h[0], h[1], h[2] ?? 0, true));

    // snap-off lines: a groove across each outside ear's root, from the device side, leaving 1 mm to break
    for (const [x0, y0, x1, y1] of snapLines) cut.push(box([x0, y0, 1], [x1, y1, o.plate + 1]));
    if (snapLines.length) notes.push('The outside ears have a groove across their roots: if you screw it up by the inside screws, bend each ear back and forth along the groove and it snaps off.');

    for (const [x, y] of o.topHoles ?? []) {
      cut.push(keep(Manifold.cylinder(o.plate + 2, 1.7, 1.7, SEG).translate([x, y, -1])));
      cut.push(keep(Manifold.cylinder(1.6 + EPS, 1.7, 3.3, SEG).translate([x, y, o.plate - 1.6])));
      cut.push(keep(Manifold.cylinder(lipTop + 1, 3.3, 3.3, SEG).translate([x, y, o.plate])));
    }
    for (const [x0, y0, x1, y1] of o.windows ?? []) cut.push(box([x0, y0, -1], [x1, y1, o.plate + 1]));
    const ledge = 4;
    if (!shelf && !roundOn && (o.screws === 'inside' || o.screws === 'hidden' || o.screws === 'both' || o.screws === 'frame') && cx1 - cx0 > 2 * ledge + 10 && cy1 - cy0 > 2 * ledge + 10) {
      cut.push(box([cx0 + ledge, cy0 + ledge, -1], [cx1 - ledge, cy1 - ledge, o.plate + 1]));
    }

    // standing off the wall for plugs in its back: posts in the corners carry the device's back, the plugs go between them
    const standOff = P.min[2] - o.fit - o.plate;
    /** @type {any[]} the cord grooves, cut from the bars and tabs under the device too */
    const cordCuts = [];
    if (!shelf && standOff > 3) {
      const S = POST;
      const wallZones = P.zones.filter((z) => z.side === 'wall');
      // the cord goes out through a hole in the bottom wall just bigger than a USB-C plug's end: push the plug through
      // first, plug it into the device, then slide the device in (or the cord leaves out either side)
      /** @type {number[][]} */
      const cords = [];
      for (const z of wallZones) {
        if (z.kind !== 'ports' && z.kind !== 'power') continue;
        const c = (z.min[0] + z.max[0]) / 2, half = 7;
        cords.push([c - half, oy0 - 1, c + half, cy0 + 1]);
        cordCuts.push(box([c - half, oy0 - 1, o.plate], [c + half, cy0 + 1, Math.min(o.plate + 8.5, lipTop - 1.5)]));
        cut.push(cordCuts[cordCuts.length - 1]);
      }
      if (cords.length) notes.push('Push the cord’s plug end through the hole in the bottom wall (14 × 8.5 mm), plug it into the device, then slide the device in; the cord can also leave out either side.');
      // posts sit in the corners so the device slides in square; the screws under the device keep clear of them
      const clear = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) =>
        !wallZones.some((z) => x0 < z.max[0] + o.margin && x1 > z.min[0] - o.margin && y0 < z.max[1] + o.margin && y1 > z.min[1] - o.margin) &&
        !cords.some((q) => x0 < q[2] && x1 > q[0] && y0 < q[3] && y1 > q[1]);
      const spots = [[cx0, cy0], [cx1 - S, cy0], [cx0, cy1 - S], [cx1 - S, cy1 - S], [(cx0 + cx1 - S) / 2, cy0], [(cx0 + cx1 - S) / 2, cy1 - S], [cx0, (cy0 + cy1 - S) / 2], [cx1 - S, (cy0 + cy1 - S) / 2]];
      let n = 0;
      for (const [x, y] of spots) {
        if (n >= 4 || !clear(x, y, x + S, y + S)) continue;
        late.push(box([x - EPS - (x <= cx0 ? o.wall : 0), y - EPS - (y <= cy0 ? o.wall : 0), 0], [x + S + EPS + (x >= cx1 - S ? o.wall : 0), y + S + EPS + (y >= cy1 - S ? o.wall : 0), o.plate + standOff]));
        n++;
      }
      notes.push(`It stands ${Math.round(standOff)} mm off the plate on ${n} posts, so the plug in its back fits between them.`);
    }

    if (cut.length) part = keep(part.subtract(keep(Manifold.union(cut))));
    if (late.length) part = keep(Manifold.union([part, ...late]));
    // ears and lip pieces can end up as loose islands after cutting; keep only pieces that touch the plate
    const pieces = keep(part.decompose());
    /** @type {any[]} */
    const kept = [];
    let dropped = 0;
    for (let i = 0; i < pieces.length; i++) {
      const pc = pieces[i];
      keep(pc);
      const bb = pc.boundingBox();
      if (bb.min[2] < 0.5 && pc.volume() > 1) kept.push(pc);
      else dropped++;
    }
    if (dropped) notes.push(`${dropped} small loose piece${dropped > 1 ? 's were' : ' was'} left after cutting the openings and removed.`);
    part = kept.length === 1 ? kept[0] : keep(Manifold.union(kept));

    // ---- ears inside: round tabs reaching in from the corners of the open frame
    if (insideTabs.length || bars.length) {
      const barSolids = bars.map(([x0, y0, x1, y1]) => box([x0, y0, 0], [x1, y1, o.plate]));
      const tabs = [...barSolids, ...insideTabs.map(([x, y]) => {
        const sx = x < (cx0 + cx1) / 2 ? -1 : 1, sy = y < (cy0 + cy1) / 2 ? -1 : 1;
        // a round pad joined to the corner by a square, so it reads as an ear growing out of the frame
        const disc = keep(Manifold.cylinder(o.plate, tabR, tabR, SEG).translate([x, y, 0]));
        const corner = box([Math.min(x, x + sx * (tabR + 1)), Math.min(y, y + sy * (tabR + 1)), 0], [Math.max(x, x + sx * (tabR + 1)), Math.max(y, y + sy * (tabR + 1)), o.plate]);
        return keep(disc.add(corner));
      })];
      let t = keep(Manifold.union(tabs));
      const hc = [];
      for (const [x, y] of [...barHoles, ...insideTabs]) hc.push(...holeCuts(x, y, 0, false));
      t = keep(t.subtract(keep(Manifold.union(hc))));
      part = keep(part.add(t));
    }

    // ---- posts for a stacked part (added after the openings are cut, so they stay whole)
    if (o.posts?.length) {
      const cols = o.posts.map((q) => rbox(q.x - q.size / 2, q.y - q.size / 2, q.x + q.size / 2, q.y + q.size / 2, 0, q.top, 1.5));
      part = keep(Manifold.union([part, ...cols]));
      const pilots = o.posts.map((q) => keep(Manifold.cylinder(15, 1.3, 1.3, SEG).translate([q.x, q.y, q.top - 14])));
      part = keep(part.subtract(keep(Manifold.union(pilots))));
    }

    // ---- clips for a stacked part: thin arms rising from the plate just outside the walls,
    // free to flex, each with a hook that snaps over the top part's plate
    if (o.clips?.length) {
      const arms = [];
      const t = 2.4, gap = CLIP_GAP, s = o.snap;
      const pilots = [];
      for (const c of o.clips) {
        const vert = c.side === 'left' || c.side === 'right';
        const e = c.side === 'left' ? ox0 : c.side === 'right' ? ox1 : c.side === 'down' ? oy0 : oy1;
        const sg = c.side === 'left' || c.side === 'down' ? 1 : -1; // inward
        if (c.type === 'screw' || c.type === 'hook') {
          const a0 = c.a - c.w / 2, a1 = c.a + c.w / 2;
          const B = (/** @type {number} */ n0, /** @type {number} */ n1, /** @type {number} */ z0, /** @type {number} */ z1, b0 = a0, b1 = a1) => {
            const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
            return vert ? box([lo, b0, z0], [hi, b1, z1]) : box([b0, lo, z0], [b1, hi, z1]);
          };
          const at = (/** @type {number} */ n) => (vert ? [n, c.a] : [c.a, n]);
          if (c.type === 'screw') {
            // a solid tab against the outside of the wall, up to where the stacked plate rests, with a pilot hole for an M3
            arms.push(B(e + sg * 0.5, e - sg * 7.6, 0, c.z0 - 0.2));
            const [px, py] = at(e - sg * 3.8);
            pilots.push(keep(Manifold.cylinder(14, 1.25, 1.25, SEG).translate([px, py, c.z0 - 14.1])));
          } else {
            // a rigid hook: the stacked plate's edge slides under its lip
            const t3 = 3, reach = gap + 4, lipT = 2;
            const inner = e - sg * gap, outer = inner - sg * t3;
            const zh = c.plateTop + 0.25, top = zh + lipT;
            arms.push(B(inner, outer, 0, top));
            arms.push(B(outer, e + sg * 1, 0, o.plate));
            arms.push(B(outer, inner + sg * reach, zh, top));
            if (c.stop) {
              const [s0, s1] = c.stop === 'lo' ? [a0, a0 + 2.5] : [a1 - 2.5, a1];
              arms.push(B(inner, inner + sg * reach, c.z0 - 0.4, top, s0, s1));
            }
            if (c.lock) {
              const [px, py] = at(e + sg * 2);
              pilots.push(keep(Manifold.cylinder(lipT + 2, 1.7, 1.7, SEG).translate([px, py, zh - 1])));
            }
          }
          continue;
        }
        const inner = e - sg * gap, outer = inner - sg * t;
        const zh = c.plateTop + 0.15; // underside of the hook
        const top = zh + 0.6 + s + 0.8;
        const lo = Math.min(inner, outer), hi = Math.max(inner, outer);
        const a0 = c.a - c.w / 2, a1 = c.a + c.w / 2;
        const B = (/** @type {number} */ n0, /** @type {number} */ n1, /** @type {number} */ z0, /** @type {number} */ z1) =>
          vert ? box([n0, a0, z0], [n1, a1, z1]) : box([a0, n0, z0], [a1, n1, z1]);
        arms.push(B(lo, hi, 0, top));
        // foot joining the arm to the plate
        arms.push(B(Math.min(outer, e + sg * 1), Math.max(outer, e + sg * 1), 0, o.plate));
        const pts = [];
        const reach = gap + s;
        for (const a of [a0, a1]) {
          for (const [n, z] of [[outer, zh], [inner + sg * reach, zh], [inner + sg * reach, zh + 0.6], [outer, top], [inner, zh + 0.6 + s]]) {
            pts.push(vert ? [n, a, z] : [a, n, z]);
          }
        }
        arms.push(hull(pts));
      }
      part = keep(Manifold.union([part, ...arms]));
      if (pilots.length) part = keep(part.subtract(keep(Manifold.union(pilots))));
    }

    const mesh = part.getMesh();
    const np = mesh.numProp;
    const V = mesh.vertProperties.length / np;
    const positions = new Float32Array(V * 3);
    for (let v = 0; v < V; v++) for (let k = 0; k < 3; k++) positions[v * 3 + k] = mesh.vertProperties[v * np + k];
    const bb = part.boundingBox();
    return {
      positions,
      indices: new Uint32Array(mesh.triVerts),
      holes,
      min: [bb.min[0], bb.min[1], bb.min[2]],
      max: [bb.max[0], bb.max[1], bb.max[2]],
      volume: part.volume(),
      notes,
      info: { cavity: [cx0, cy0, cx1, cy1], outer: [ox0, oy0, ox1, oy1], top: zt, lipTop, open: [...open] },
    };
  } finally {
    for (const t of trash) {
      try {
        if (Array.isArray(t)) continue;
        t.delete();
      } catch {
        /* already freed */
      }
    }
  }
}
