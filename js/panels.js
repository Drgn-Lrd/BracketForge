/**
 * Panel models: the real connectors on a device's faces, in order, at their real size,
 * so the preview looks like the device and the bracket's openings match the ports.
 *
 * A panel is a list of groups. Each group sits at `at` percent along the face (left to right
 * as you look at that face) and `v` percent up it (front to back for top and bottom faces),
 * and lays its items out side by side with `gap` mm between them.
 * `source` says how the layout was worked out.
 */

/** @typedef {import('./devices.js').Device} Device */
/** @typedef {import('./devices.js').Face} Face */

/**
 * Connector openings, width × height in mm, and how to draw them.
 * @type {Record<string, { w: number, h: number, shape: 'rect'|'round'|'trap'|'pill'|'chamfer', port: boolean, label: string }>}
 */
export const ITEMS = {
  rj45: { w: 12.2, h: 10.6, shape: 'rect', port: true, label: 'RJ45' },
  usba: { w: 13.2, h: 5.9, shape: 'rect', port: true, label: 'USB-A' },
  usbc: { w: 9.0, h: 3.4, shape: 'pill', port: true, label: 'USB-C' },
  hdmi: { w: 15.0, h: 5.6, shape: 'trap', port: true, label: 'HDMI' },
  dp: { w: 16.2, h: 4.8, shape: 'chamfer', port: true, label: 'DisplayPort' },
  oculink: { w: 11.0, h: 3.8, shape: 'pill', port: true, label: 'OCuLink' },
  dc: { w: 8.0, h: 8.0, shape: 'round', port: true, label: 'DC power' },
  ac: { w: 14.0, h: 8.0, shape: 'pill', port: true, label: 'AC power' },
  audio: { w: 6.0, h: 6.0, shape: 'round', port: true, label: 'Audio' },
  button: { w: 8.0, h: 8.0, shape: 'round', port: false, label: 'Button' },
  reset: { w: 1.6, h: 1.6, shape: 'round', port: false, label: 'Reset' },
  led: { w: 2.4, h: 2.4, shape: 'round', port: false, label: 'LED' },
  mic: { w: 1.4, h: 1.4, shape: 'round', port: false, label: 'Mic' },
  slider: { w: 10.0, h: 4.5, shape: 'pill', port: false, label: 'Switch' },
};

/** @typedef {{ at: number, v?: number, items: string[], gap?: number }} Group */
/** @typedef {{ source: string, faces: Partial<Record<Face, Group[]>> }} Panel */

const n = (/** @type {string} */ t, /** @type {number} */ k) => Array(k).fill(t);

/** @type {Record<string, Panel>} */
export const PANELS = {
  'ugreen-cm953': {
    source: 'measured off UGREEN’s product photos',
    faces: {
      back: [{ at: 33.5, items: n('rj45', 5), gap: 1.6 }, { at: 84, items: ['dc'] }],
      top: [{ at: 83, v: 12, items: n('led', 6), gap: 4.5 }],
    },
  },
  'netgear-gs308': {
    source: 'port order from Netgear’s description; spots estimated',
    faces: {
      front: [{ at: 8, items: ['led'] }, { at: 55, items: n('rj45', 8), gap: 2.2 }],
      back: [{ at: 85, items: ['dc'] }],
    },
  },
  'netgear-gs305': {
    source: 'port order from Netgear’s description; spots estimated',
    faces: {
      front: [{ at: 12, items: ['led'] }, { at: 57, items: n('rj45', 5), gap: 2.2 }],
      back: [{ at: 80, items: ['dc'] }],
    },
  },
  'tplink-tl-sg108': {
    source: 'layout estimated; check yours',
    faces: {
      back: [{ at: 10, items: ['dc'] }, { at: 57, items: n('rj45', 8), gap: 2.2 }],
      front: [{ at: 50, items: n('led', 9), gap: 9 }],
    },
  },
  'glinet-slate7': {
    source: 'back measured off your photos; the left side’s switch and button spots are estimated from them',
    faces: {
      back: [{ at: 11, items: ['usbc'] }, { at: 45.5, items: ['rj45', 'rj45'], gap: 1.2 }, { at: 74, items: ['usba'] }],
      left: [{ at: 42, v: 22, items: ['slider'] }, { at: 57, v: 22, items: ['button'] }],
    },
  },
  'beelink-eqi12': {
    source: 'ports from Beelink’s list; their order and spots are estimated',
    faces: {
      front: [{ at: 50, items: ['button', 'usba', 'usba', 'usbc', 'audio'], gap: 6 }],
      back: [{ at: 50, items: ['ac', 'hdmi', 'hdmi', 'rj45', 'rj45', 'usba', 'usba'], gap: 2 }],
    },
  },
  'minisforum-m1-pro': {
    source: 'front from Minisforum’s photo; back from its spec list, order estimated',
    faces: {
      front: [
        { at: 4, items: ['mic'] },
        { at: 12, items: ['button'] },
        { at: 30.5, items: ['usba', 'usba'], gap: 6 },
        { at: 47, items: ['usbc'] },
        { at: 56, items: ['audio'] },
        { at: 62, items: ['mic', 'mic'], gap: 4 },
      ],
      back: [{ at: 50, items: ['dc', 'usba', 'rj45', 'oculink', 'usbc', 'dp', 'hdmi'], gap: 4 }],
    },
  },
  'beelink-ser8': {
    source: 'port order from Notebookcheck’s review; spots estimated',
    faces: {
      front: [{ at: 50, items: ['button', 'reset', 'audio', 'usbc', 'usba'], gap: 7 }],
      back: [{ at: 50, items: ['usba', 'usba', 'rj45', 'dp', 'usba', 'hdmi', 'audio', 'usbc', 'dc'], gap: 1.6 }],
    },
  },
};

/** Face width (along) and height (up), in mm. @param {Face} f @param {{w:number,d:number,h:number}} s */
function faceSize(f, s) {
  if (f === 'front' || f === 'back') return [s.w, s.h];
  if (f === 'left' || f === 'right') return [s.d, s.h];
  return [s.w, s.d];
}

/**
 * Where each item sits on a face, in mm from the face's left and bottom edges.
 * @param {Device} device @param {Face} face
 * @returns {{ t: string, u: number, v: number, w: number, h: number, group: number }[]}
 */
export function layoutFace(device, face) {
  const groups = device.panel?.faces?.[face];
  if (!groups) return [];
  const [lu, lv] = faceSize(face, device.size);
  const out = [];
  groups.forEach((g, gi) => {
    const gap = g.gap ?? 3;
    const widths = g.items.map((t) => ITEMS[t]?.w ?? 8);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (g.items.length - 1);
    let u = (g.at / 100) * lu - total / 2;
    const v = ((g.v ?? 50) / 100) * lv;
    g.items.forEach((t, i) => {
      const it = ITEMS[t] ?? ITEMS.button;
      out.push({ t, u: u + widths[i] / 2, v, w: it.w, h: it.h, group: gi });
      u += widths[i] + gap;
    });
  });
  return out;
}

/**
 * Gives a preset its panel and makes the keep-open spans on those faces match the connectors:
 * one span per group of real ports, with room for the plugs.
 * @param {Device} device
 * @returns {Device}
 */
export function withPanel(device) {
  const panel = PANELS[device.id];
  if (!panel) return device;
  device.panel = panel;
  const plug = 4; // plugs and boots are wider than the socket
  /** @type {import('./devices.js').Feature[]} */
  const derived = [];
  for (const face of /** @type {Face[]} */ (Object.keys(panel.faces))) {
    if (face === 'top' || face === 'bottom') continue;
    const items = layoutFace(device, face).filter((x) => ITEMS[x.t].port);
    if (!items.length) continue;
    const [lu] = faceSize(face, device.size);
    // spans per group, joined when they nearly touch
    /** @type {{ a: number, b: number, g: typeof items }[]} */
    const spans = [];
    for (const gi of [...new Set(items.map((x) => x.group))]) {
      const g = items.filter((x) => x.group === gi);
      spans.push({ a: Math.min(...g.map((x) => x.u - x.w / 2)) - plug, b: Math.max(...g.map((x) => x.u + x.w / 2)) + plug, g });
    }
    spans.sort((x, y) => x.a - y.a);
    const merged = [];
    for (const sp of spans) {
      const last = merged[merged.length - 1];
      if (last && sp.a - last.b < 6) { last.b = Math.max(last.b, sp.b); last.g = [...last.g, ...sp.g]; }
      else merged.push({ ...sp });
    }
    for (const { a, b, g } of merged) {
      const labels = [...new Set(g.map((x) => ITEMS[x.t].label))];
      derived.push({
        face,
        kind: g.every((x) => x.t === 'dc' || x.t === 'ac') ? 'power' : 'ports',
        from: Math.max(0, Math.round((a / lu) * 1000) / 10),
        to: Math.min(100, Math.round((b / lu) * 1000) / 10),
        label: labels.join(', '),
        count: g.length,
      });
    }
    device.features = device.features.filter((f) => !(f.face === face && (f.kind === 'ports' || f.kind === 'power')));
  }
  device.features.push(...derived);
  return device;
}
