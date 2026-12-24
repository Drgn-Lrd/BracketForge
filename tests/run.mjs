/**
 * BracketForge tests that run without a browser:  node tests/run.mjs
 */
import Module from '../vendor/mesh-kit/lib/manifold.js';
import { PRESETS, customDevice } from '../js/devices.js';
import { place } from '../js/layout.js';
import { buildBracket } from '../js/bracket.js';
import { layoutOnBed, write3mf } from '../js/export3mf.js';
import { unzipSync, strFromU8 } from '../vendor/mesh-kit/lib/fflate.js';

const wasm = await Module();
wasm.setup();
let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e instanceof Error ? e.stack : e)); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }

/** Bracket material inside a box, mm3. */
function materialIn(res, a, b) {
  const { Manifold, Mesh } = wasm;
  const mesh = new Mesh({ numProp: 3, vertProperties: res.positions, triVerts: res.indices });
  mesh.merge();
  const m = new Manifold(mesh);
  const c = Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]]).translate(a);
  const i = m.intersect(c);
  const v = i.volume();
  m.delete(); c.delete(); i.delete();
  return v;
}

const devices = [...PRESETS, customDevice()];
for (const dev of devices) {
  for (const screws of ['hidden', 'outside', 'plate']) {
    for (const hold of ['wrap', 'snap']) {
      test(`${dev.id} ${screws} ${hold}`, () => {
        const P = place(dev, { wallFace: dev.wallFace, downFace: dev.downFace, z0: 4 });
        const r = buildBracket(wasm, P, { screws, hold });
        assert(r.indices.length > 0, 'empty mesh');
        assert(r.min[2] > -0.01 && r.min[2] < 0.01, 'does not sit on the bed');
        const sx = r.max[0] - r.min[0], sy = r.max[1] - r.min[1];
        if (dev.size.w < 200) assert(sx <= 270 && sy <= 270, `too big for the bed: ${sx.toFixed(1)} x ${sy.toFixed(1)}`);
        assert(r.holes.length >= 2, 'fewer than two screws');
        // the device fits: no material inside its own box
        const inside = materialIn(r, P.min.map((v, k) => v + (k === 2 ? 0.05 : 0.05)), P.max.map((v) => v - 0.05));
        assert(inside < 0.5, `material inside the device space: ${inside.toFixed(2)} mm3`);
        // every perimeter feature has a clear path straight out
        for (const z of P.zones) {
          let a, b;
          const reach = 30;
          if (z.side === 'left') { a = [z.min[0] - reach, z.min[1], P.min[2] + 0.1]; b = [z.min[0], z.max[1], P.max[2]]; }
          else if (z.side === 'right') { a = [z.max[0], z.min[1], P.min[2] + 0.1]; b = [z.max[0] + reach, z.max[1], P.max[2]]; }
          else if (z.side === 'down') { a = [z.min[0], z.min[1] - reach, P.min[2] + 0.1]; b = [z.max[0], z.min[1], P.max[2]]; }
          else if (z.side === 'up') { a = [z.min[0], z.max[1], P.min[2] + 0.1]; b = [z.max[0], z.max[1] + reach, P.max[2]]; }
          else if (z.side === 'out') { a = [z.min[0], z.min[1], z.max[2]]; b = [z.max[0], z.max[1], z.max[2] + reach]; }
          else continue;
          const v = materialIn(r, a, b);
          assert(v < 0.5, `${z.label} on the ${z.side} side is blocked (${v.toFixed(1)} mm3)`);
        }
        // the device is held: something over its front face, unless every edge is a port
        // the device is held: lips over its front face near both the bottom and the top edge
        const band = (y0, y1) => materialIn(r, [P.min[0] - 1, y0, P.max[2]], [P.max[0] + 1, y1, P.max[2] + 6]);
        const h = P.max[1] - P.min[1];
        const low = band(P.min[1] - 1, P.min[1] + h * 0.35), high = band(P.max[1] - h * 0.35, P.max[1] + 1);
        assert(low > 1, 'nothing holds the lower part of the device');
        if (hold === 'snap') assert(high > 1, 'nothing holds the upper part of the device');
        else assert(high > 1 || P.zones.some((z) => z.side === 'up'), 'nothing holds the upper part of the device');
      });
    }
  }
}
test('Slate 7 antennas end up on the left and right with ports down', () => {
  const s7 = PRESETS.find((d) => d.id === 'glinet-slate7');
  const P = place(s7, { wallFace: 'bottom', downFace: 'back', z0: 4 });
  const sides = P.zones.map((z) => z.kind + ':' + z.side).sort();
  assert(sides.includes('antenna:left') && sides.includes('antenna:right') && sides.includes('ports:down') && sides.includes('screen:up'), sides.join(','));
});
await (async () => {
  const dev = PRESETS[1];
  const P = place(dev, { wallFace: dev.wallFace, downFace: dev.downFace, z0: 4 });
  const r = buildBracket(wasm, P, { screws: 'plate', hold: 'wrap' });
  const { parts, fits } = layoutOnBed([{ name: 'GS308 bracket', positions: r.positions, indices: r.indices }], { bedX: 270, bedY: 270 });
  const blob = write3mf(parts, 'GS308 bracket');
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const xml = strFromU8(files['3D/3dmodel.model']);
  test('3MF has the part, sits on the bed and fits', () => {
    assert(fits, 'does not fit');
    assert(files['[Content_Types].xml'] && files['_rels/.rels'], 'package files missing');
    assert((xml.match(/<triangle /g) || []).length === r.indices.length / 3, 'triangle count');
    const zs = [...xml.matchAll(/ z="([-0-9.e]+)"/g)].map((m) => +m[1]);
    assert(Math.min(...zs) === 0, 'min z ' + Math.min(...zs));
    const xs = [...xml.matchAll(/ x="([-0-9.e]+)"/g)].map((m) => +m[1]);
    assert(Math.min(...xs) >= 0 && Math.max(...xs) <= 270, 'x out of bed');
  });
})();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
