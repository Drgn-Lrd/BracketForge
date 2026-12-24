/**
 * Puts a device on the wall. Wall coordinates: X to the right, Y up, Z out of the wall.
 * The device's chosen wall face goes against the wall and its chosen down face points down.
 * Every feature becomes a box in wall coordinates on one side of the device, so the bracket
 * code can keep it open without knowing anything about the device.
 */

/** @typedef {import('./devices.js').Device} Device */
/** @typedef {import('./devices.js').Face} Face */
/** @typedef {'wall'|'out'|'left'|'right'|'down'|'up'} Side */

/** @type {Record<Face, number[]>} */
export const NORMAL = {
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, 0, 1],
  bottom: [0, 0, -1],
};

/** @type {Record<Face, Face>} */
export const OPPOSITE = { front: 'back', back: 'front', left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

/** @param {number[]} a @param {number[]} b */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Faces that can point down when `wall` is against the wall.
 * @param {Face} wall
 * @returns {Face[]}
 */
export function downChoices(wall) {
  return /** @type {Face[]} */ (Object.keys(NORMAL)).filter((f) => f !== wall && f !== OPPOSITE[wall]);
}

/**
 * Rotation (row-major 3x3) taking device directions to wall directions.
 * @param {Face} wallFace
 * @param {Face} downFace
 * @param {number} [spin] extra quarter turns about the wall normal (0-3), for stacked devices
 * @returns {number[][]}
 */
export function rotationFor(wallFace, downFace, spin = 0) {
  const a = NORMAL[wallFace];
  const b = NORMAL[downFace];
  const c = cross(a, b);
  // device basis a, b, c goes to wall basis -Z, -Y, -X
  const A = [0, 0, -1], B = [0, -1, 0], C = [-1, 0, 0];
  /** @type {number[][]} */
  const R = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i][j] = A[i] * a[j] + B[i] * b[j] + C[i] * c[j];
  for (let s = 0; s < ((spin % 4) + 4) % 4; s++) {
    // turn 90 degrees about +Z: (x, y) -> (-y, x)
    const r0 = R[0].slice();
    R[0] = R[1].map((v) => -v);
    R[1] = r0;
  }
  return R;
}

/** @param {number[][]} R @param {number[]} v */
const mul = (R, v) => [0, 1, 2].map((i) => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]);

/** @param {number[]} n @returns {Side} */
function sideOf(n) {
  if (n[2] < -0.5) return 'wall';
  if (n[2] > 0.5) return 'out';
  if (n[0] < -0.5) return 'left';
  if (n[0] > 0.5) return 'right';
  if (n[1] < -0.5) return 'down';
  return 'up';
}

/**
 * Corner of the face (origin), its u direction and v direction, and their lengths, in device coords.
 * @param {Face} f
 * @param {{w:number,d:number,h:number}} s
 */
export function faceFrame(f, s) {
  switch (f) {
    case 'front': return { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], lu: s.w, lv: s.h };
    case 'back': return { o: [s.w, s.d, 0], u: [-1, 0, 0], v: [0, 0, 1], lu: s.w, lv: s.h };
    case 'left': return { o: [0, s.d, 0], u: [0, -1, 0], v: [0, 0, 1], lu: s.d, lv: s.h };
    case 'right': return { o: [s.w, 0, 0], u: [0, 1, 0], v: [0, 0, 1], lu: s.d, lv: s.h };
    case 'top': return { o: [0, 0, s.h], u: [1, 0, 0], v: [0, 1, 0], lu: s.w, lv: s.d };
    default: return { o: [0, 0, 0], u: [1, 0, 0], v: [0, 1, 0], lu: s.w, lv: s.d };
  }
}

/**
 * @typedef {object} Zone
 * @property {Side} side
 * @property {string} kind
 * @property {string} label
 * @property {number[]} min wall coords
 * @property {number[]} max
 * @property {import('./devices.js').Feature} feature
 */

/**
 * @typedef {object} Placed
 * @property {Device} device
 * @property {number[][]} R device -> wall rotation
 * @property {number[]} t translation applied after rotating the device's centered box
 * @property {number[]} min bounding box in wall coords
 * @property {number[]} max
 * @property {Record<Side, Face>} faceOn which device face is on each side
 * @property {Zone[]} zones
 */

/**
 * @param {Device} device
 * @param {{ wallFace: Face, downFace: Face, spin?: number, x?: number, y?: number, z0: number }} pose
 * @returns {Placed}
 */
export function place(device, pose) {
  const s = device.size;
  const R = rotationFor(pose.wallFace, pose.downFace, pose.spin ?? 0);
  const half = [s.w / 2, s.d / 2, s.h / 2];
  const ext = [0, 1, 2].map((i) => Math.abs(R[i][0]) * half[0] + Math.abs(R[i][1]) * half[1] + Math.abs(R[i][2]) * half[2]);
  const t = [pose.x ?? 0, pose.y ?? 0, pose.z0 + ext[2]];
  const min = [t[0] - ext[0], t[1] - ext[1], t[2] - ext[2]];
  const max = [t[0] + ext[0], t[1] + ext[1], t[2] + ext[2]];
  /** @param {number[]} p device point */
  const toWall = (p) => {
    const q = mul(R, [p[0] - half[0], p[1] - half[1], p[2] - half[2]]);
    return [q[0] + t[0], q[1] + t[1], q[2] + t[2]];
  };
  /** @type {Record<string, Face>} */
  const faceOn = {};
  for (const f of /** @type {Face[]} */ (Object.keys(NORMAL))) faceOn[sideOf(mul(R, NORMAL[f]))] = f;
  /** @type {Zone[]} */
  const zones = [];
  for (const ft of device.features) {
    const fr = faceFrame(ft.face, s);
    let u0 = (Math.min(ft.from, ft.to) / 100) * fr.lu;
    let u1 = (Math.max(ft.from, ft.to) / 100) * fr.lu;
    // flat antennas kept raised only need room where they stand, at the hinge; the bracket can hold the rest of that side
    if (ft.kind === 'antenna' && ft.width && device.antennas === 'raised') {
      const room = ft.width + 3;
      if (hingeAtStart(ft, fr)) u1 = Math.min(u1, u0 + room);
      else u0 = Math.max(u0, u1 - room);
    }
    const flat = ft.face === 'top' || ft.face === 'bottom';
    const vf = ft.vfrom ?? ft.from, vt = ft.vto ?? ft.to;
    const v0 = flat ? (Math.min(vf, vt) / 100) * fr.lv : 0;
    const v1 = flat ? (Math.max(vf, vt) / 100) * fr.lv : fr.lv;
    const pts = [
      [u0, v0], [u1, v0], [u0, v1], [u1, v1],
    ].map(([u, v]) => toWall([0, 1, 2].map((k) => fr.o[k] + fr.u[k] * u + fr.v[k] * v)));
    const zmin = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])));
    const zmax = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
    zones.push({ side: sideOf(mul(R, NORMAL[ft.face])), kind: ft.kind, label: ft.label ?? ft.kind, min: zmin, max: zmax, feature: ft });
  }
  return { device, R, t, min, max, faceOn: /** @type {Record<Side, Face>} */ (faceOn), zones };
}

/**
 * Whether a folded antenna hinges at the start of its span along the face (else at the end).
 * @param {{ hinge?: string }} ft @param {{ u: number[] }} fr
 */
export function hingeAtStart(ft, fr) {
  const axis = { back: [0, 1, 0], front: [0, -1, 0], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1] }[ft.hinge ?? 'back'] ?? [0, 1, 0];
  return fr.u[0] * axis[0] + fr.u[1] * axis[1] + fr.u[2] * axis[2] < 0;
}

/** Wall-side names for people. */
export const SIDE_LABEL = { wall: 'against the wall', out: 'facing out', left: 'left', right: 'right', down: 'down', up: 'up' };
