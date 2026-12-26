/**
 * Writes the finished parts as a plain 3MF: one object per part, laid out on the
 * printer's bed and sitting on it. No slicer settings are included, so the slicer
 * uses your own profile (Snapmaker Orca, OrcaSlicer, Bambu Studio and PrusaSlicer all open it).
 */
import { zipSync, strToU8 } from '../../mesh-kit/v0.7.1/lib/fflate.js';

/**
 * @typedef {object} Part
 * @property {string} name
 * @property {Float32Array} positions
 * @property {Uint32Array} indices
 */

/** @param {number} v */
const f = (v) => {
  const s = (Math.round(v * 10000) / 10000).toString();
  return s === '-0' ? '0' : s;
};
/** @param {string} s */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Lays parts out left to right on the bed, each sitting at z = 0.
 * @param {Part[]} parts
 * @param {{ bedX: number, bedY: number }} bed
 * @returns {{ parts: Part[], fits: boolean }}
 */
export function layoutOnBed(parts, bed) {
  const row = layoutLine(parts, bed, 0);
  if (row.fits || parts.length < 2) return row;
  const col = layoutLine(parts, bed, 1);
  return col.fits ? col : row;
}

/**
 * @param {Part[]} parts @param {{ bedX: number, bedY: number }} bed @param {0|1} axis 0 = side by side, 1 = one behind another
 */
function layoutLine(parts, bed, axis) {
  if (axis === 1) {
    // swap X and Y, lay out in a row, swap back
    const sw = (/** @type {Float32Array} */ p) => { const q = new Float32Array(p); for (let i = 0; i < q.length; i += 3) { q[i] = p[i + 1]; q[i + 1] = p[i]; } return q; };
    const flip = (/** @type {Uint32Array} */ ix) => { const j = new Uint32Array(ix); for (let i = 0; i < j.length; i += 3) { j[i + 1] = ix[i + 2]; j[i + 2] = ix[i + 1]; } return j; };
    const r = layoutLine(parts.map((p) => ({ name: p.name, positions: sw(p.positions), indices: flip(p.indices) })), { bedX: bed.bedY, bedY: bed.bedX }, 0);
    return { fits: r.fits, parts: r.parts.map((p) => ({ name: p.name, positions: sw(p.positions), indices: flip(p.indices) })) };
  }
  const gap = 8;
  const boxes = parts.map((p) => bounds(p.positions));
  const totalW = boxes.reduce((s, b) => s + (b.max[0] - b.min[0]), 0) + gap * (parts.length - 1);
  let x = (bed.bedX - totalW) / 2;
  let fits = totalW <= bed.bedX;
  const out = parts.map((p, i) => {
    const b = boxes[i];
    const w = b.max[0] - b.min[0], d = b.max[1] - b.min[1];
    if (d > bed.bedY) fits = false;
    const dx = x - b.min[0], dy = (bed.bedY - d) / 2 - b.min[1], dz = -b.min[2];
    x += w + gap;
    const pos = new Float32Array(p.positions.length);
    for (let k = 0; k < pos.length; k += 3) {
      pos[k] = p.positions[k] + dx;
      pos[k + 1] = p.positions[k + 1] + dy;
      pos[k + 2] = p.positions[k + 2] + dz;
    }
    return { name: p.name, positions: pos, indices: p.indices };
  });
  return { parts: out, fits };
}

/** @param {Float32Array} p */
export function bounds(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
    if (p[i + k] < min[k]) min[k] = p[i + k];
    if (p[i + k] > max[k]) max[k] = p[i + k];
  }
  return { min, max };
}

/**
 * @param {Part[]} parts already laid out on the bed
 * @param {string} title
 * @returns {Blob}
 */
export function write3mf(parts, title) {
  const chunks = [];
  chunks.push(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n' +
      ' <metadata name="Application">BracketForge</metadata>\n' +
      ` <metadata name="Title">${esc(title)}</metadata>\n` +
      ' <resources>\n',
  );
  parts.forEach((p, i) => {
    chunks.push(`  <object id="${i + 1}" name="${esc(p.name)}" type="model">\n   <mesh>\n    <vertices>\n`);
    const P = p.positions;
    const vs = [];
    for (let k = 0; k < P.length; k += 3) vs.push(`     <vertex x="${f(P[k])}" y="${f(P[k + 1])}" z="${f(P[k + 2])}"/>\n`);
    chunks.push(vs.join(''));
    chunks.push('    </vertices>\n    <triangles>\n');
    const I = p.indices;
    const ts = [];
    for (let k = 0; k < I.length; k += 3) ts.push(`     <triangle v1="${I[k]}" v2="${I[k + 1]}" v3="${I[k + 2]}"/>\n`);
    chunks.push(ts.join(''));
    chunks.push('    </triangles>\n   </mesh>\n  </object>\n');
  });
  chunks.push(' </resources>\n <build>\n');
  parts.forEach((_p, i) => chunks.push(`  <item objectid="${i + 1}" printable="1"/>\n`));
  chunks.push(' </build>\n</model>\n');
  const files = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': [strToU8(chunks.join('')), { level: 6 }],
  };
  const zipped = zipSync(/** @type {any} */ (files));
  return new Blob([zipped], { type: 'model/3mf' });
}
