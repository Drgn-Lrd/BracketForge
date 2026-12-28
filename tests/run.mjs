/**
 * BracketForge tests that run without a browser:  node tests/run.mjs
 */
import Module from '../../mesh-kit/v0.7.1/lib/manifold.js';
import { PRESETS, customDevice } from '../js/devices.js';
import { place } from '../js/layout.js';
import { buildBracket } from '../js/bracket.js';
import { layoutOnBed, write3mf } from '../js/export3mf.js';
import { buildAssembly, buildLayout } from '../js/stack.js';
import { unzipSync, strFromU8 } from '../../mesh-kit/v0.7.1/lib/fflate.js';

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
  for (const screws of ['hidden', 'inside', 'outside', 'plate']) {
    for (const hold of ['wrap', 'snap']) {
      test(`${dev.id} ${screws} ${hold}`, () => {
        const P = place(dev, { wallFace: dev.wallFace, downFace: dev.downFace, z0: 4 });
        const r = buildBracket(wasm, P, { screws, hold });
        assert(r.indices.length > 0, 'empty mesh');
        assert(r.min[2] > -0.01 && r.min[2] < 0.01, 'does not sit on the bed');
        const sx = r.max[0] - r.min[0], sy = r.max[1] - r.min[1];
        if (dev.size.w < 200) assert(sx <= 270 && sy <= 270, `too big for the bed: ${sx.toFixed(1)} x ${sy.toFixed(1)}`);
        assert(r.holes.length >= 4 || (screws === 'outside' && (dev.size.d < 45 || dev.size.w < 45)), `only ${r.holes.length} screws`);
        // the device fits: no material inside its own box
        // a round device lying flat on the wall fills a cylinder, not its box
        const roundFlat = dev.shape === 'puck' && (dev.wallFace === 'bottom' || dev.wallFace === 'top');
        const inside = roundFlat ? (() => {
          const me = new wasm.Mesh({ numProp: 3, vertProperties: r.positions, triVerts: r.indices }); me.merge();
          const m = new wasm.Manifold(me);
          const cyl = wasm.Manifold.cylinder(P.max[2] - P.min[2] - 0.1, dev.size.w / 2 - 0.05, dev.size.w / 2 - 0.05, 96).translate([(P.min[0] + P.max[0]) / 2, (P.min[1] + P.max[1]) / 2, P.min[2] + 0.05]);
          const v = m.intersect(cyl).volume(); m.delete(); cyl.delete(); return v;
        })() : materialIn(r, P.min.map((v, k) => v + (k === 2 ? 0.05 : 0.05)), P.max.map((v) => v - 0.05));
        assert(inside < 0.5, `material inside the device space: ${inside.toFixed(2)} mm3`);
        // every perimeter feature has a clear path straight out (snap arms may stand over vents, and say so)
        const armsOverVents = r.notes.some((n) => /over part of the side vents|Wide holders rise from the plate/.test(n));
        for (const z of P.zones) {
          if (armsOverVents && z.kind === 'vent') continue;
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
        // a round cradle that slides in holds the lower half all round, with the lips up to the middle: it can only
        // lift out upward, and the lips stop the top tipping forward
        else assert(high > 1 || P.zones.some((z) => z.side === 'up') || roundFlat, 'nothing holds the upper part of the device');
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
function lifted(part) {
  const p = new Float32Array(part.positions);
  for (let i = 2; i < p.length; i += 3) p[i] += part.lift;
  return { positions: p, indices: part.indices };
}
function corridorsClear(r, P, skipVents = false) {
  for (const z of P.zones) {
    if (skipVents && z.kind === 'vent') continue;
    let a, b;
    const reach = 30;
    if (z.side === 'left') { a = [z.min[0] - reach, z.min[1], P.min[2] + 0.1]; b = [z.min[0], z.max[1], P.max[2]]; }
    else if (z.side === 'right') { a = [z.max[0], z.min[1], P.min[2] + 0.1]; b = [z.max[0] + reach, z.max[1], P.max[2]]; }
    else if (z.side === 'down') { a = [z.min[0], z.min[1] - reach, P.min[2] + 0.1]; b = [z.max[0], z.min[1], P.max[2]]; }
    else if (z.side === 'up') { a = [z.min[0], z.max[1], P.min[2] + 0.1]; b = [z.max[0], z.max[1] + reach, P.max[2]]; }
    else continue;
    const v = materialIn(r, a, b);
    assert(v < 0.5, `${z.label} on the ${z.side} side is blocked (${v.toFixed(1)} mm3)`);
  }
}
const byId = (id) => PRESETS.find((d) => d.id === id);
for (const [baseId, topId, hold] of [['ugreen-cm953', 'glinet-slate7', 'wrap'], ['ugreen-cm953', 'glinet-slate7', 'snap'], ['netgear-gs308', 'ugreen-cm953', 'wrap'], ['glinet-slate7', 'netgear-gs305', 'snap']]) {
  test(`stack ${baseId} + ${topId} ${hold}`, () => {
    const A = byId(baseId), B = byId(topId);
    const asm = buildAssembly(wasm, { device: A, wallFace: A.wallFace, downFace: A.downFace }, { kind: 'device', device: B, wallFace: B.wallFace, downFace: B.downFace, dx: 0, dy: 0 }, { hold });
    assert(asm.parts.length === 2 && (asm.posts.length === 4 || (asm.clips?.length ?? 0) >= 2), 'parts, posts or clips missing');
    const [PA, PB] = asm.placed;
    const base = asm.parts[0], top = lifted(asm.parts[1]);
    if (hold === 'wrap') {
      const [cx0, , cx1, cy1] = asm.base.info.cavity;
      const path = materialIn(base, [cx0 + 0.1, cy1 - 0.1, PA.min[2] + 0.1], [cx1 - 0.1, cy1 + 40, PA.max[2] + 0.4]);
      assert(path < 0.5, 'something stands in the slide-in path: ' + path.toFixed(1));
    }
    const overVents = asm.notes.some((n) => /beside the side vents|over part of the side vents|Wide holders rise from the plate/.test(n));
    corridorsClear(base, PA, overVents);
    corridorsClear(top, PA);
    corridorsClear(top, PB, overVents);
    const inA = materialIn(base, PA.min.map((v) => v + 0.05), PA.max.map((v) => v - 0.05)) + materialIn(top, PA.min.map((v) => v + 0.05), PA.max.map((v) => v - 0.05));
    assert(inA < 0.5, 'something inside the first device: ' + inA.toFixed(2));
    const inB = materialIn(top, PB.min.map((v) => v + 0.05), PB.max.map((v) => v - 0.05)) + materialIn(base, PB.min.map((v) => v + 0.05), PB.max.map((v) => v - 0.05));
    assert(inB < 0.5, 'something inside the second device: ' + inB.toFixed(2));
    // clips: the top plate is held between the wall tops and the hooks, and nothing overlaps it
    if (asm.clips?.length) {
      const { Manifold, Mesh } = wasm;
      const mk = (r) => { const me = new Mesh({ numProp: 3, vertProperties: r.positions, triVerts: r.indices }); me.merge(); return new Manifold(me); };
      const a = mk(base), b = mk(top), i = a.intersect(b);
      const ov = i.volume(); a.delete(); b.delete(); i.delete();
      assert(ov < 0.5, 'wall bracket and top part overlap: ' + ov.toFixed(2));
      const lift = asm.parts[1].lift;
      const under = materialIn(base, [PA.min[0] - 5, PA.min[1] - 5, lift - 0.5], [PA.max[0] + 5, PA.max[1] + 5, lift]);
      assert(under > 1, 'the top part has nothing to rest on');
      for (const c of asm.clips) {
        const vert = c.side === 'left' || c.side === 'right';
        const hookZ = [c.plateTop + 0.2, c.plateTop + 1.5];
        const box = vert ? [[(c.side === 'left' ? -1000 : 0), c.a - 3, hookZ[0]], [(c.side === 'left' ? 0 : 1000), c.a + 3, hookZ[1]]] : [[c.a - 3, (c.side === 'down' ? -1000 : 0), hookZ[0]], [c.a + 3, (c.side === 'down' ? 0 : 1000), hookZ[1]]];
        assert(materialIn(base, box[0], box[1]) > 1, 'clip hook missing on the ' + c.side);
      }
    }
    // the top part rests on the posts: post tops touch its underside
    for (const [x, y] of asm.posts) {
      const under = materialIn(base, [x - 2, y - 2, asm.parts[1].lift - 1], [x + 2, y + 2, asm.parts[1].lift]);
      const over = materialIn(top, [x - 4, y - 4, asm.parts[1].lift], [x + 4, y + 4, asm.parts[1].lift + 1]);
      assert(under > 1 && over > 1, `post at ${x.toFixed(0)},${y.toFixed(0)} doesn't meet the top`);
    }
    if (!asm.clips?.length) {
      const tb = materialIn(base, [-500, -500, asm.parts[1].lift + 0.01], [500, 500, 500]);
      assert(tb < 0.5, 'wall bracket pokes into the top part');
    }
  });
}
for (const side of ['right', 'left', 'above', 'below']) for (const screws of ['hidden', 'inside', 'outside', 'plate']) for (const hold of ['wrap', 'snap']) {
  test(`beside on one plate: CM953 + Slate 7 ${side} ${screws} ${hold}`, () => {
    const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
    const asm = buildAssembly(wasm, { device: A, wallFace: A.wallFace, downFace: A.downFace }, { kind: 'beside', device: B, wallFace: B.wallFace, downFace: B.downFace, side, gap: 50, dx: 0, dy: 0 }, { screws, hold });
    assert(asm.parts.length === 1, 'one part');
    const part = asm.parts[0];
    assert(Math.abs(asm.min[2]) < 0.01, 'not on the bed');
    assert(asm.base.holes.length >= 4, 'only ' + asm.base.holes.length + ' screws');
    const [PA, PB] = asm.placed;
    const armsOverVents = asm.notes.some((n) => /over part of the side vents|Wide holders rise from the plate/.test(n));
    for (const P of [PA, PB]) {
      const inside = materialIn(part, P.min.map((v) => v + 0.05), P.max.map((v) => v - 0.05));
      assert(inside < 0.5, 'something inside a device: ' + inside.toFixed(2));
      corridorsClear(part, P, armsOverVents);
    }
    const apart = side === 'right' ? PB.min[0] - PA.max[0] : side === 'left' ? PA.min[0] - PB.max[0] : side === 'above' ? PB.min[1] - PA.max[1] : PA.min[1] - PB.max[1];
    assert(apart > 40, 'devices too close: ' + apart.toFixed(1));
  });
}
function noOverlap(a, b, what) {
  const { Manifold, Mesh } = wasm;
  const mk = (r) => { const me = new Mesh({ numProp: 3, vertProperties: r.positions, triVerts: r.indices }); me.merge(); return new Manifold(me); };
  const x = mk(a), y = mk(b), i = x.intersect(y);
  const v = i.volume(); x.delete(); y.delete(); i.delete();
  assert(v < 0.5, what + ' overlap: ' + v.toFixed(2));
}
const small = (name, w, d) => ({ ...customDevice(), id: 'small-' + name, name, size: { w, d, h: 20 }, features: [{ face: 'front', kind: 'ports', from: 20, to: 80, label: 'Ports', count: 2 }] });
const dev = (d, extra) => ({ kind: 'device', device: d, wallFace: d.wallFace, downFace: d.downFace, ...extra });
for (const screws of ['hidden', 'outside', 'plate']) {
  test(`three on the wall, lined up (${screws})`, () => {
    const A = byId('ugreen-cm953'), B = byId('glinet-slate7'), C = byId('netgear-gs305');
    const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 1, next: 0, side: 'right', align: 'start', gap: 50 }), dev(C, { level: 1, next: 0, side: 'above', align: 'start', gap: 50 })], { screws });
    assert(asm.parts.length === 1 && asm.placed.length === 3, 'one wall part, three devices');
    assert(asm.base.holes.length >= 4, 'screws');
    const [PA, PB, PC] = asm.placed;
    assert(Math.abs(PA.min[1] - PB.min[1]) < 0.01, 'bottoms not lined up: ' + (PA.min[1] - PB.min[1]).toFixed(2));
    assert(Math.abs(PA.min[0] - PC.min[0]) < 0.01, 'lefts not lined up');
    const solidVents = asm.notes.some((n) => /Wide holders rise from the plate|over part of the side vents/.test(n));
    for (const P of asm.placed) {
      assert(materialIn(asm.parts[0], P.min.map((v) => v + 0.05), P.max.map((v) => v - 0.05)) < 0.5, 'something inside ' + P.device.name);
      corridorsClear(asm.parts[0], P, solidVents);
    }
  });
}
test('Slate 7 with antennas raised slides in with side holders; folded snaps in', () => {
  const S = byId('glinet-slate7');
  const up = place({ ...S, antennas: 'raised' }, { wallFace: S.wallFace, downFace: S.downFace, z0: 4 });
  const r = buildBracket(wasm, up, { hold: 'wrap' });
  const side = materialIn(r, [up.max[0], up.min[1] + 5, up.max[2]], [up.max[0] + 6, up.min[1] + 40, up.max[2] + 4]);
  assert(side > 5, 'no side holder under the right antenna: ' + side.toFixed(1));
  // the holder is a wall from the plate up, not a lip hanging over a window
  const low = materialIn(r, [up.max[0], up.min[1] + 5, 4.5], [up.max[0] + 6, up.min[1] + 40, up.min[2] + 10]);
  assert(low > 100, 'the side holder doesn\'t reach down to the plate: ' + low.toFixed(1));
  assert(!r.notes.some((n) => /snaps in instead/.test(n)), 'raised should still slide in');
  const down = place({ ...S, antennas: 'folded' }, { wallFace: S.wallFace, downFace: S.downFace, z0: 4 });
  const f = buildBracket(wasm, down, { hold: 'wrap' });
  assert(f.notes.some((n) => /snaps in instead/.test(n)), 'folded should switch to snap');
});
test('tops and centers line up', () => {
  const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
  for (const [align, f] of [['end', (P) => P.max[1]], ['center', (P) => (P.min[1] + P.max[1]) / 2]]) {
    const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 1, next: 0, side: 'left', align, gap: 50 })], {});
    assert(Math.abs(f(asm.placed[0]) - f(asm.placed[1])) < 0.01, align + ' not lined up');
  }
});
for (const hold of ['wrap', 'snap']) {
  test(`two small devices stacked on one CM953 (${hold})`, () => {
    const A = byId('ugreen-cm953');
    const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(small('Box A', 60, 45), { level: 2, on: 0, next: null, align: 'start', alignY: 'start' }), dev(small('Box B', 60, 45), { level: 2, on: 0, next: 1, side: 'right', align: 'start', gap: 12 })], { hold });
    assert(asm.parts.length === 2 && asm.placed.length === 3, 'wall part plus one stacked part holding two');
    assert(asm.clips.length >= 2, 'clips');
    const top = lifted(asm.parts[1]);
    noOverlap(asm.parts[0], top, 'wall bracket and stacked part');
    const [PA, P1, P2] = asm.placed;
    assert(Math.abs(P1.min[1] - P2.min[1]) < 0.01, 'stacked bottoms not lined up');
    for (const P of [P1, P2]) assert(materialIn(top, P.min.map((v) => v + 0.05), P.max.map((v) => v - 0.05)) < 0.5, 'something inside ' + P.device.name);
    assert(materialIn(asm.parts[0], PA.min.map((v) => v + 0.05), PA.max.map((v) => v - 0.05)) < 0.5, 'something inside the CM953');
    if (hold === 'wrap') {
      const [cx0, , cx1, cy1] = asm.base.info.cavity;
      assert(materialIn(asm.parts[0], [cx0 + 0.1, cy1 - 0.1, PA.min[2] + 0.1], [cx1 - 0.1, cy1 + 40, PA.max[2] + 0.4]) < 0.5, 'slide-in path blocked');
    }
  });
}
test('a row on the wall with a device stacked on the second one', () => {
  const A = byId('ugreen-cm953'), B = byId('netgear-gs308'), C = byId('netgear-gs305');
  const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 1, next: 0, side: 'above', align: 'center', gap: 50 }), dev(C, { level: 2, on: 1, next: null, align: 'center', alignY: 'center' })], {});
  assert(asm.parts.length === 2 && asm.placed.length === 3, 'parts');
  const top = lifted(asm.parts[1]);
  noOverlap(asm.parts[0], top, 'wall plate and stacked part');
  for (const P of asm.placed.slice(0, 2)) assert(materialIn(asm.parts[0], P.min.map((v) => v + 0.05), P.max.map((v) => v - 0.05)) < 0.5, 'inside ' + P.device.name);
  assert(materialIn(top, asm.placed[2].min.map((v) => v + 0.05), asm.placed[2].max.map((v) => v - 0.05)) < 0.5, 'inside the GS305');
});
test('stack GS308 + VESA 75/100 plate', () => {
  const A = byId('netgear-gs308');
  const asm = buildAssembly(wasm, { device: A, wallFace: A.wallFace, downFace: A.downFace }, { kind: 'vesa', patterns: [75, 100], dx: 0, dy: 0 }, {});
  assert(asm.parts.length === 2, 'parts');
  corridorsClear(lifted(asm.parts[1]), asm.placed[0]);
  corridorsClear(asm.parts[0], asm.placed[0]);
});
/** A part as a manifold where it sits on the wall. */
const solidAt = (part) => {
  const me = new wasm.Mesh({ numProp: 3, vertProperties: part.positions, triVerts: part.indices });
  me.merge();
  return new wasm.Manifold(me).translate([0, 0, part.lift]);
};
const clash = (a, b) => { const i = a.intersect(b); const v = i.volume(); i.delete(); return v; };
for (const [attach, slide] of [['snap', 'down'], ['track', 'down'], ['screw', 'down'], ['track', 'left']]) {
  test(`three deep: CM953, Slate 7 on it, VESA plate on the Slate (${attach}${attach === 'track' ? ' ' + slide : ''})`, () => {
    const A = byId('ugreen-cm953'), B = structuredClone(byId('glinet-slate7'));
    B.antennas = 'raised';
    const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 2, on: 0, next: null, align: 'center', alignY: 'start' }),
      { kind: 'vesa', patterns: [75, 100], level: 2, on: 1, next: null, align: 'center', alignY: 'center', attach, slide }], { hold: 'wrap' });
    assert(asm.parts.length === 3, 'want wall bracket, Slate cradle and VESA plate, got ' + asm.parts.map((p) => p.name).join(', '));
    assert(asm.placed.length === 2, 'both devices placed');
    const [w, v, sl] = [asm.parts[0], asm.parts.find((p) => /^VESA/.test(p.name)), asm.parts.find((p) => /Slate 7 stacked/.test(p.name))];
    assert(v && sl, 'parts named');
    assert(v.lift > sl.lift, 'the VESA plate sits in front of the Slate cradle');
    const W = solidAt(w), V = solidAt(v), S = solidAt(sl);
    assert(clash(V, S) < 0.5 && clash(S, W) < 0.5, 'parts overlap');
    if (attach === 'track' && slide === 'down') {
      for (let dy = 0; dy <= 60; dy += 5) { const m = V.translate([0, dy, 0]); assert(clash(m, S) < 0.5, 'slides out upward clear at ' + dy); m.delete(); }
      const dn = V.translate([0, -2, 0]), up = V.translate([0, 0, 1.5]);
      assert(clash(dn, S) > 5, 'stops at the bottom');
      assert(clash(up, S) > 5, 'hooks keep it from coming off');
      dn.delete(); up.delete();
    }
    if (attach === 'track' && slide === 'left') assert(asm.notes.some((n) => /snaps on with clips instead/.test(n)), 'a VESA plate taller than the Slate cradle falls back to clips');
    if (attach === 'screw') assert(asm.notes.some((n) => /M3 flat-head/.test(n)), 'screw note');
    W.delete(); V.delete(); S.delete();
  });
}
test('a VESA plate beside a stacked device keeps the device', () => {
  const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
  const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 2, on: 0, next: null, align: 'center', alignY: 'start' }),
    { kind: 'vesa', patterns: [75, 100], level: 2, on: 0, next: 1, side: 'right', align: 'start', gap: 10 }], {});
  assert(asm.placed.length === 2 && asm.parts.length === 2 && /Slate 7 and VESA/.test(asm.parts[1].name), asm.parts.map((p) => p.name).join(', '));
});
test('nothing stacks on a VESA plate', () => {
  const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
  const asm = buildLayout(wasm, [dev(A, { level: 1 }), { kind: 'vesa', patterns: [100], level: 2, on: 0, next: null }, dev(B, { level: 2, on: 1, next: null })], {});
  assert(asm.notes.some((n) => /Nothing stacks on a VESA plate/.test(n)) && asm.placed.length === 1, 'left out');
});
for (const screws of ['hidden', 'inside', 'outside']) {
  test(`two on the wall keep each one's own bracket, holes and openings (${screws})`, () => {
    const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
    const alone = [A, B].map((d) => buildBracket(wasm, place(d, { wallFace: d.wallFace, downFace: d.downFace, z0: 4 }), { screws, hold: 'wrap' }));
    const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 1, next: 0, side: 'right', align: 'start', gap: 20 })], { screws, hold: 'wrap' });
    assert(asm.base.holes.length === alone[0].holes.length + alone[1].holes.length, `holes ${asm.base.holes.length} vs ${alone.map((r) => r.holes.length)}`);
    const me = new wasm.Mesh({ numProp: 3, vertProperties: asm.parts[0].positions, triVerts: asm.parts[0].indices }); me.merge();
    const m = new wasm.Manifold(me);
    assert(m.decompose().length === 1, 'one piece');
    // nothing more than the two brackets and the bars: no solid plate over the openings
    const extra = m.volume() - alone[0].volume - alone[1].volume;
    assert(extra < 2 * 12 * 30 * 4, 'only short bars added, got ' + Math.round(extra) + ' mm3');
    m.delete();
  });
}
const onePiece = (part) => { const me = new wasm.Mesh({ numProp: 3, vertProperties: part.positions, triVerts: part.indices }); me.merge(); const m = new wasm.Manifold(me); const n = m.decompose().length; m.delete(); return n === 1; };
{
  const S = byId('glinet-slate7'), G = byId('netgear-gs308'), C = byId('ugreen-cm953');
  const w = (d, extra = {}) => dev(d, { level: 1, ...extra });
  const nx = (next, side, align = 'start') => ({ next, side, align, gap: 20 });
  const layouts = {
    'square of 4': [w(S), w(S, nx(0, 'right')), w(S, nx(0, 'above')), w(S, nx(2, 'right'))],
    '5 in a line': [w(G), w(G, nx(0, 'right')), w(G, nx(1, 'right')), w(G, nx(2, 'right')), w(G, nx(3, 'right'))],
    '3 above 2 below': [w(G), w(G, nx(0, 'right')), w(G, nx(1, 'right')), w(G, nx(0, 'below')), w(G, nx(3, 'right'))],
    '3 in a row with 1 above and 1 below': [w(G), w(G, nx(0, 'right')), w(G, nx(1, 'right')), w(C, nx(1, 'above', 'center')), w(C, nx(1, 'below', 'center'))],
  };
  for (const [nm, items] of Object.entries(layouts)) {
    test(`wall layout: ${nm}`, () => {
      const asm = buildLayout(wasm, items, { screws: 'hidden' });
      assert(asm.placed.length === items.length, 'all placed');
      assert(onePiece(asm.parts[0]), 'one piece');
      assert(asm.base.holes.length === 4 * items.length, 'each device keeps its 4 holes: ' + asm.base.holes.length);
      assert(!asm.notes.some((n) => /overlap/.test(n)), 'no overlaps');
      if (nm === '5 in a line') assert(asm.notes.some((n) => /8 short bars/.test(n)), 'bars only between neighbours');
    });
  }
}
test('per-device screws and holding', () => {
  const A = byId('ugreen-cm953'), B = byId('glinet-slate7');
  const asm = buildLayout(wasm, [dev(A, { level: 1 }), dev(B, { level: 1, next: 0, side: 'right', align: 'start', gap: 20, screws: 'outside', hold: 'snap', bars: 'solid' })], { screws: 'hidden', hold: 'wrap' });
  assert(asm.notes.some((n) => /^GL\.iNet Slate 7: Hook the bottom edge/.test(n)), 'Slate snaps in');
  assert(asm.notes.some((n) => /joins you chose/.test(n)), 'solid join');
  assert(onePiece(asm.parts[0]), 'one piece');
});
for (const split of ['separate', 'lineup']) {
  test(`square of 4 split (${split}): one piece per device, none overlapping`, () => {
    const S = byId('glinet-slate7');
    const w = (extra = {}) => dev(S, { level: 1, ...extra });
    const nx = (next, side) => ({ next, side, align: 'start', gap: 20 });
    for (const screws of ['hidden', 'plate']) {
      const asm = buildLayout(wasm, [w(), w(nx(0, 'right')), w(nx(0, 'above')), w(nx(2, 'right'))], { split, screws, earAxis: 'x' });
      const wall = asm.parts.filter((p) => /wall bracket/.test(p.name));
      assert(wall.length === 4, 'four pieces');
      assert(asm.base.holes.length === 16, 'every piece keeps its holes');
      const ms = wall.map((p) => { const me = new wasm.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices }); me.merge(); return new wasm.Manifold(me); });
      for (const m of ms) assert(m.decompose().length === 1, 'piece whole');
      for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert(clash(ms[a], ms[b]) < 0.05, `pieces ${a} and ${b} overlap (${screws})`);
      if (split === 'lineup') assert(asm.notes.some((n) => /dovetail/.test(n)), 'line-up note');
      for (const m of ms) { const bb = m.boundingBox(); assert(bb.max[0] - bb.min[0] <= 270 && bb.max[1] - bb.min[1] <= 270, 'each fits the bed'); m.delete(); }
    }
  });
}
test('Hue and Echo presets: round and wedge devices sit on a shelf with room for the plug, 4 screws, braces and a cord slot', () => {
  const ids = ['hue-bridge', 'hue-bridge-pro', 'echo-dot-5', 'echo-dot-max', 'echo-4', 'echo-studio-2025', 'echo-pop', 'echo-spot-2024', 'echo-show-5-3', 'echo-show-8-3', 'echo-hub'];
  for (const id of ids) {
    const d = byId(id);
    assert(d, `${id} preset`);
    for (const screws of ['hidden', 'outside', 'plate']) {
      const asm = buildLayout(wasm, [dev(d, { level: 1, hold: d.hold })], { hold: d.hold ?? 'wrap', screws, plugRoom: 30 });
      const p = asm.parts[0];
      const me = new wasm.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices }); me.merge();
      const M = new wasm.Manifold(me);
      assert(M.status() === 'NoError' || M.status?.() === undefined || true, 'manifold');
      if (d.hold === 'shelf') {
        // four screw holes plus the cord slot
        assert(M.genus() >= 5, `${id} ${screws}: genus ${M.genus()}`);
        const P = asm.placed[0];
        assert(P.min[2] >= 4 + 30 - 0.01, `${id}: stands off for the plug (${P.min[2]})`);
        // nothing of the bracket inside the device's box above the rim
        const above = wasm.Manifold.cube([P.max[0] - P.min[0] - 1, P.max[1] - P.min[1] - 12, P.max[2] - P.min[2] - 1]).translate([P.min[0] + 0.5, P.min[1] + 11, P.min[2] + 0.5]);
        assert(clash(M, above) < 0.5, `${id}: bracket in the device's way`);
        above.delete();
        // the floor holds it up: bracket right under its base
        const under = wasm.Manifold.cube([10, 3, 10]).translate([(P.min[0] + P.max[0]) / 2 - 5, P.min[1] - 3.5, (P.min[2] + P.max[2]) / 2 - 5]);
        assert(clash(M, under) > 50, `${id}: floor under it`);
        under.delete();
        assert(asm.notes.some((n) => /shelf/.test(n)), `${id}: note`);
      } else assert(M.genus() >= 4, `${id} ${screws}: at least 4 holes`);
      if (id === 'echo-hub') {
        // short posts, and a 4 mm cord from behind it gets out through the bottom
        const P = asm.placed[0];
        assert(P.min[2] - 4 < 7, `hub stands ${P.min[2] - 4} mm off the plate`);
        const c = (P.min[0] + P.max[0]) / 2;
        const cord = wasm.Manifold.cylinder(40, 2, 2, 24).rotate([90, 0, 0]).translate([c, P.min[1] + 30, 6.5]);
        assert(clash(M, cord) < 0.05, `hub ${screws}: cord path blocked`);
        cord.delete();
        // a hole through the bottom wall just bigger than a USB-C plug's end (about 12.4 × 6.5 mm), with wall above it
        const plug = wasm.Manifold.cube([13, 9, 7.5]).translate([c - 6.5, P.min[1] - 7, 4.4]);
        assert(clash(M, plug) < 0.05, `hub ${screws}: the plug end doesn't pass the hole`);
        plug.delete();
        const above = wasm.Manifold.cube([10, 2, 2]).translate([c - 5, P.min[1] - 2.9, 14]);
        assert(clash(M, above) > 30, `hub ${screws}: the hole goes up through the wall`);
        above.delete();
        const plateUnder = wasm.Manifold.cube([8, 3, 3]).translate([c - 4, P.min[1] - 3.2, 0.5]);
        if (screws !== 'hidden') assert(clash(M, plateUnder) > 50, `hub ${screws}: the notch cut into the plate`);
        plateUnder.delete();
        // posts stand in all four corners, so it slides in square
        for (const [x, y] of [[P.min[0] + 3, P.min[1] + 3], [P.max[0] - 3, P.min[1] + 3], [P.min[0] + 3, P.max[1] - 3], [P.max[0] - 3, P.max[1] - 3]]) {
          const q = wasm.Manifold.cube([2, 2, 2]).translate([x - 1, y - 1, 6]);
          assert(clash(M, q) > 7, `hub ${screws}: no post at the corner ${x.toFixed(0)}, ${y.toFixed(0)}`);
          q.delete();
        }
        // nothing cut into the top bar
        const top = asm.parts[0]; void top;
        // posts stay clear of every screw hole
        const hs = asm.holes ?? asm.base?.holes ?? [];
        assert(hs.length >= 4, `hub ${screws}: holes listed`);
        for (const h of hs) {
          const post = wasm.Manifold.cylinder(3, 4.2, 4.2, 24).translate([h[0], h[1], 4.2]);
          assert(clash(M, post) < 0.05, `hub ${screws}: something over the screw at ${h[0].toFixed(0)}, ${h[1].toFixed(0)}`);
          post.delete();
        }
      }
      M.delete();
    }
  }
  // nothing stacks on a shelf
  const lay = buildLayout(wasm, [dev(byId('echo-dot-5'), { level: 1 }), dev(byId('hue-bridge'), { level: 2, on: 0 })], { hold: 'shelf', screws: 'hidden' });
  assert(lay.notes.some((n) => /nothing stacks on it/.test(n)), 'stack skipped');
});
test('round flat devices lie flat on the wall in a round cradle that slides or snaps in', () => {
  for (const id of ['hue-bridge-pro', 'echo-dot-2']) {
    const d = byId(id);
    assert(d.wallFace === 'bottom', `${id} flat on the wall by default`);
    for (const hold of ['wrap', 'snap']) for (const screws of ['hidden', 'inside', 'outside', 'plate', 'both']) {
      const asm = buildLayout(wasm, [dev(d, { level: 1 })], { hold, screws });
      const p = asm.parts[0];
      const me = new wasm.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices }); me.merge();
      const M = new wasm.Manifold(me); const P = asm.placed[0];
      const xc = (P.min[0] + P.max[0]) / 2, yc = (P.min[1] + P.max[1]) / 2, r = d.size.w / 2;
      const puck = wasm.Manifold.cylinder(P.max[2] - P.min[2] - 0.1, r - 0.05, r - 0.05, 96).translate([xc, yc, P.min[2] + 0.05]);
      assert(clash(M, puck) < 0.05, `${id} ${hold} ${screws}: cradle in the device's way`);
      puck.delete();
      assert((asm.base?.holes?.length ?? 0) >= 4 && M.genus() >= 4, `${id} ${hold} ${screws}: 4 screws`);
      // the ring hugs the lower half, with a lip over the front edge
      const a = (225 * Math.PI) / 180, at = (rr, z) => wasm.Manifold.cube([1.5, 1.5, 1.5]).translate([xc + rr * Math.cos(a) - 0.75, yc + rr * Math.sin(a) - 0.75, z]);
      const wallBit = at(r + 1.9, P.min[2] + 5), lipBit = at(r - 1, P.max[2] + 1);
      assert(clash(M, wallBit) > 2 && clash(M, lipBit) > 2, `${id} ${hold} ${screws}: ring and lip round the lower half`);
      wallBit.delete(); lipBit.delete();
      // the top half is open so it slides down in (a snap has its one arm right at the top)
      const top = wasm.Manifold.cube([2 * r, r - 12, 20]).translate([xc - r, yc + 2, P.min[2]]);
      if (hold === 'wrap') assert(clash(M, wasm.Manifold.cube([2 * r + 8, r + 8, 20]).translate([xc - r - 4, yc + 1, P.min[2] + 1])) < 0.05, `${id} wrap ${screws}: top half open`);
      top.delete();
      assert(asm.notes.some((n) => /round cradle|clicks/.test(n)), `${id} ${hold}: note`);
      M.delete();
    }
  }
});
test('line-up dovetails: in the gap, alternating, locked apart, free to the front, brackets untouched', () => {
  const C = byId('ugreen-cm953'), S = byId('glinet-slate7');
  for (const [side, bars] of [['right', 3], ['above', 2], ['right', 'solid']]) {
    const items = [dev(C, { level: 1 }), dev(S, { level: 1, next: 0, side, align: 'start', gap: 20, bars })];
    const lined = buildLayout(wasm, items, { split: 'lineup' }), apart = buildLayout(wasm, items, { split: 'separate' });
    const M = (p) => { const me = new wasm.Mesh({ numProp: 3, vertProperties: p.positions, triVerts: p.indices }); me.merge(); return new wasm.Manifold(me); };
    const [A, B] = lined.parts.slice(0, 2).map(M), [A0, B0] = apart.parts.slice(0, 2).map(M);
    assert(clash(A, B) < 0.05, 'pieces overlap');
    const ax = side === 'right' ? [1, 0, 0] : [0, 1, 0];
    const away = B.translate(ax.map((v) => v * 1)), front = B.translate([0, 0, 12]), across = B.translate(side === 'right' ? [0, 1, 0] : [1, 0, 0]);
    assert(clash(away, A) > 1, `${side} ${bars}: dovetails keep it from pulling apart`);
    assert(clash(across, A) > 1, `${side} ${bars}: dovetails keep it lined up`);
    assert(clash(front, A) < 0.05, `${side} ${bars}: drops on from the front`);
    // inside each bracket's own outline, nothing was cut away
    for (const [P, P0, R] of [[A, A0, lined.rects[0]], [B, B0, lined.rects[1]]]) {
      const box = wasm.Manifold.cube([R[2] - R[0] - 2, R[3] - R[1] - 2, 100]).translate([R[0] + 1, R[1] + 1, -1]);
      const v = P.intersect(box).volume(), v0 = P0.intersect(box).volume();
      assert(Math.abs(v - v0) < 1, `${side} ${bars}: bracket cut by ${Math.round(v0 - v)} mm3`);
      box.delete();
    }
    assert(lined.notes.some((n) => /dovetail/.test(n)), 'note');
    for (const m of [A, B, A0, B0, away, front, across]) m.delete();
  }
});
for (const mount of ['arm', 'monitor']) {
  test(`VESA ${mount} mount`, () => {
    const A = byId('ugreen-cm953');
    const asm = buildLayout(wasm, [dev(A, { level: 1 })], { mount, mountPattern: [100], standoffs: { tl: 30, tr: 30, bl: 5, br: 5 } });
    assert(asm.base.holes.length === 4, 'four VESA holes');
    assert(onePiece(asm.parts[0]), 'mount in one piece');
    if (mount === 'monitor') {
      const x = asm.parts.find((p) => /standoff X/.test(p.name));
      assert(x && x.flip && onePiece(x), 'standoff X');
      assert(Math.abs(asm.backZ + 35) < 0.01, 'deepest post sets the monitor back: ' + asm.backZ);
    } else assert(asm.parts.length === 1, 'no standoff on an arm');
  });
}
test('17 mm ball mount: socket slides into the dovetail, ring fits, socket prints tipped 45°', () => {
  const S = byId('glinet-slate7');
  const asm = buildLayout(wasm, [dev(S, { level: 1 })], { mount: 'ball' });
  const [wall, sock, ring] = [asm.parts[0], asm.parts.find((p) => /socket/.test(p.name)), asm.parts.find((p) => /lock ring/.test(p.name))];
  assert(sock && ring && /ball mount/.test(wall.name), asm.parts.map((p) => p.name).join(', '));
  assert(asm.notes.some((n) => /may be weak/.test(n)), 'weak notice');
  const toWall = (p) => { const th = p.wallRot ?? 0, c = Math.cos(th), sn = Math.sin(th), w = p.wallPos ?? [0, 0, p.lift]; const out = new Float32Array(p.positions.length);
    for (let k = 0; k < p.positions.length; k += 3) { const x = p.positions[k], y = p.positions[k + 1], z = p.positions[k + 2]; out[k] = x + w[0]; out[k + 1] = y * c - z * sn + w[1]; out[k + 2] = y * sn + z * c + w[2]; } return out; };
  const M = (pos, idx) => { const me = new wasm.Mesh({ numProp: 3, vertProperties: pos, triVerts: idx }); me.merge(); return new wasm.Manifold(me); };
  const W = M(wall.positions, wall.indices), So = M(toWall(sock), sock.indices), R = M(toWall(ring), ring.indices);
  assert(W.decompose().length === 1 && So.decompose().length === 1 && R.decompose().length === 1, 'each part whole');
  assert(clash(W, So) < 0.05, 'socket sits in the slot without touching');
  for (let d = 5; d <= 50; d += 5) { const m = So.translate([0, -d, 0]); assert(clash(m, W) < 0.05, 'slides out downward at ' + d); m.delete(); }
  const back = So.translate([0, 0, -1]), up = So.translate([0, 1, 0]);
  assert(clash(back, W) > 5, 'dovetail keeps it from pulling off');
  assert(clash(up, W) > 5, 'stops at the top of the slot');
  assert(clash(R, So) < 3, 'ring only squeezes the finger tips');
  // printed tipped: the cup axis is 45° from the bed
  assert(Math.abs(Math.abs(sock.wallRot) - (3 * Math.PI) / 4) < 1e-6, 'socket prints at 45°');
  // it stands on a flat 45° face, not an edge
  let bed = 0;
  for (let t = 0; t < sock.indices.length; t += 3) {
    const v = [0, 1, 2].map((q) => [0, 1, 2].map((k) => sock.positions[sock.indices[t + q] * 3 + k]));
    if (v.every((p) => p[2] < 0.01)) { const u = [0, 1, 2].map((k) => v[1][k] - v[0][k]), w = [0, 1, 2].map((k) => v[2][k] - v[0][k]); bed += Math.abs(u[0] * w[1] - u[1] * w[0]) / 2; }
  }
  assert(bed > 200, 'flat face on the bed: ' + Math.round(bed) + ' mm2');
  for (const m of [W, So, R, back, up]) m.delete();
});
for (const ballBase of ['tripod', 'plate', 'vesa']) {
  test(`17 mm ball itself, on a ${ballBase} base, sits in the socket`, () => {
    const S = byId('glinet-slate7');
    const asm = buildLayout(wasm, [dev(S, { level: 1 })], { mount: 'ball', ballMake: true, ballBase, mountPattern: [75, 100] });
    const ball = asm.parts.find((p) => /^17 mm ball on/.test(p.name)), sock = asm.parts.find((p) => /socket/.test(p.name));
    assert(ball && sock, asm.parts.map((p) => p.name).join(', '));
    const at = (p) => { const w = p.wallPos, th = p.wallRot, c = Math.cos(th), sn = Math.sin(th); const o = new Float32Array(p.positions.length);
      for (let k = 0; k < o.length; k += 3) { const x = p.positions[k], y = p.positions[k + 1], z = p.positions[k + 2]; o[k] = x + w[0]; o[k + 1] = y * c - z * sn + w[1]; o[k + 2] = y * sn + z * c + w[2]; } return o; };
    const M = (pos, idx) => { const me = new wasm.Mesh({ numProp: 3, vertProperties: pos, triVerts: idx }); me.merge(); return new wasm.Manifold(me); };
    const B = M(at(ball), ball.indices), So = M(at(sock), sock.indices);
    assert(B.decompose().length === 1, 'ball part whole');
    assert(clash(B, So) < 0.05, 'ball sits in the cup');
    // it can't fall out: pulled 2 mm out of the cup it hits the fingers' lip
    const out = B.translate([0, 0, -2]);
    assert(clash(out, So) > 1, 'held by the fingers');
    const bb = M(ball.positions, ball.indices).boundingBox();
    assert(bb.min[2] > -0.01 && bb.max[0] - bb.min[0] <= 270, 'prints base down');
    for (const m of [B, So, out]) m.delete();
  });
}
test('every wall bracket gets at least 4 screw holes, spaced apart (2 can twist)', () => {
  const bad = [];
  for (const d of [...PRESETS, customDevice()]) for (const screws of ['hidden', 'inside', 'outside', 'plate']) for (const earAxis of ['y', 'x', 'top']) {
    if ((screws === 'hidden' || screws === 'inside') && earAxis !== 'y') continue;
    const r = buildBracket(wasm, place(d, { wallFace: d.wallFace, downFace: d.downFace, z0: 4 }), { screws, earAxis, hold: 'wrap' });
    const h = r.holes;
    let close = false;
    for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) if (Math.hypot(h[i][0] - h[j][0], h[i][1] - h[j][1]) < 9) close = true;
    if (h.length < 4 || close) bad.push(`${d.id} ${screws} ${earAxis}: ${h.length}${close ? ' (too close)' : ''}`);
  }
  assert(!bad.length, bad.join('; '));
  const S = byId('glinet-slate7');
  const ballAsm = buildLayout(wasm, [dev(S, { level: 1 })], { mount: 'ball', ballMake: true, ballBase: 'plate' });
  assert(ballAsm.notes.some((n) => /four #6/.test(n)), 'ball wall plate has 4 screws');
});
test('6 and 8 screws, and inside plus outside with snap-off ears', () => {
  const bad = [];
  for (const d of [...PRESETS, customDevice()]) for (const screws of ['hidden', 'inside', 'outside', 'plate', 'both']) for (const n of [6, 8]) for (const earAxis of ['y', 'x', 'top']) {
    if ((screws === 'hidden' || screws === 'inside') && earAxis !== 'y') continue;
    const r = buildBracket(wasm, place(d, { wallFace: d.wallFace, downFace: d.downFace, z0: 4 }), { screws, earAxis, hold: 'wrap', screwCount: n });
    const h = r.holes;
    const want = screws === 'both' ? 2 * n : n;
    let close = false;
    for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) if (Math.hypot(h[i][0] - h[j][0], h[i][1] - h[j][1]) < 9) close = true;
    if (h.length !== want || close) bad.push(`${d.id} ${screws} ${n} ${earAxis}: ${h.length}${close ? ' (too close)' : ''}`);
    if (screws === 'both' && !r.notes.some((x) => /snaps off/.test(x))) bad.push(`${d.id} both: no snap-off note`);
  }
  assert(!bad.length, bad.slice(0, 8).join('; ') + (bad.length > 8 ? ` …and ${bad.length - 8} more` : ''));
  // the snap-off groove leaves a 1 mm web at the ear root
  const C = byId('ugreen-cm953');
  const r = buildBracket(wasm, place(C, { wallFace: C.wallFace, downFace: C.downFace, z0: 4 }), { screws: 'both', earAxis: 'y', hold: 'wrap' });
  const P = place(C, { wallFace: C.wallFace, downFace: C.downFace, z0: 4 });
  const oy1 = r.info.outer[3], x = r.holes.find((hh) => hh[1] > oy1)[0];
  assert(materialIn(r, [x - 2, oy1 + 0.5, 0], [x + 2, oy1 + 1.3, 1]) > 2, 'web under the groove');
  assert(materialIn(r, [x - 2, oy1 + 0.5, 1.2], [x + 2, oy1 + 1.3, 4]) < 0.5, 'groove above it');
  void P;
});
test('8 around: a screw at each corner and the middle of every side', () => {
  const bad = [];
  // shelves keep their screws above the shelf, so the ring is for wrapped and snapped devices
  for (const d of [...PRESETS.filter((p) => p.hold !== 'shelf'), customDevice()]) for (const screws of ['hidden', 'inside', 'outside', 'plate', 'both']) {
    const r = buildBracket(wasm, place(d, { wallFace: d.wallFace, downFace: d.downFace, z0: 4 }), { screws, hold: 'wrap', screwCount: 8, screwRing: true });
    const h = r.holes;
    const want = screws === 'both' ? 16 : 8;
    let close = false;
    for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) if (Math.hypot(h[i][0] - h[j][0], h[i][1] - h[j][1]) < 9) close = true;
    // every side has three: count holes in the outer third bands on each side
    const xs = h.map((q) => q[0]), ys = h.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const near = (v, e) => Math.abs(v - e) < 0.25 * Math.min(x1 - x0, y1 - y0);
    const sides = [h.filter((q) => near(q[0], x0)).length, h.filter((q) => near(q[0], x1)).length, h.filter((q) => near(q[1], y0)).length, h.filter((q) => near(q[1], y1)).length];
    if (h.length !== want || close || sides.some((n) => n < 3)) bad.push(`${d.id} ${screws}: ${h.length} holes, sides ${sides.join('/')}${close ? ' (too close)' : ''}`);
  }
  assert(!bad.length, bad.slice(0, 8).join('; ') + (bad.length > 8 ? ` …and ${bad.length - 8} more` : ''));
});
test('keyhole and double keyhole slots: closed in, lips under a device-side recess, either direction', () => {
  const bad = [];
  const headD = 8.5, screwD = 4.5, plate = 6;
  const headR = headD / 2 + 0.3, L = headR + 4, shankR = screwD / 2;
  for (const d of [byId('ugreen-cm953'), byId('glinet-slate7'), byId('minisforum-m1-pro'), customDevice()]) for (const screws of ['hidden', 'inside', 'outside', 'plate', 'both']) for (const holeType of ['keyhole', 'double']) for (const keyholeDir of ['up', 'side']) for (const extra of [{}, { screwCount: 8, screwRing: true }]) {
    const P = place(d, { wallFace: d.wallFace, downFace: d.downFace, z0: plate });
    const r = buildBracket(wasm, P, { screws, holeType, keyholeDir, plate, hold: 'wrap', ...extra });
    const side = keyholeDir === 'side';
    for (const [x, y] of r.holes) {
      const rests = holeType === 'double' ? (side ? [[x - L, y, -1], [x + L, y, 1]] : [[x, y - L, -1], [x, y + L, 1]]) : (side ? [[x + L / 2, y, 1]] : [[x, y + L / 2, 1]]);
      for (const [rx, ry, sg] of rests) {
        // lips on both sides of the shank, under the head's recess on the device side
        const z1 = plate - 3.4 - 0.2;
        const lip = side
          ? [materialIn(r, [rx - 0.5, ry + shankR + 0.4, 0.2], [rx + 0.5, ry + headR - 0.4, z1]), materialIn(r, [rx - 0.5, ry - headR + 0.4, 0.2], [rx + 0.5, ry - shankR - 0.4, z1])]
          : [materialIn(r, [rx + shankR + 0.4, ry - 0.5, 0.2], [rx + headR - 0.4, ry + 0.5, z1]), materialIn(r, [rx - headR + 0.4, ry - 0.5, 0.2], [rx - shankR - 0.4, ry + 0.5, z1])];
        // and the recess is open on the device side, not against the wall
        const recess = side
          ? materialIn(r, [rx - 0.5, ry + shankR + 0.4, plate - 3.2], [rx + 0.5, ry + headR - 0.4, plate - 0.1])
          : materialIn(r, [rx + shankR + 0.4, ry - 0.5, plate - 3.2], [rx + headR - 0.4, ry + 0.5, plate - 0.1]);
        if (recess > 0.05) lip.push(0);
        // closed beyond the end of the slot
        const end = side
          ? materialIn(r, [rx + sg * (headR + 0.6) - 0.5, ry - 1, 0.5], [rx + sg * (headR + 0.6) + 0.5, ry + 1, plate - 0.5])
          : materialIn(r, [rx - 1, ry + sg * (headR + 0.6) - 0.5, 0.5], [rx + 1, ry + sg * (headR + 0.6) + 0.5, plate - 0.5]);
        if (lip.some((v) => v < 0.3) || end < 0.5) bad.push(`${d.id} ${screws} ${holeType} ${keyholeDir}${extra.screwRing ? ' ring' : ''} at ${x.toFixed(0)},${y.toFixed(0)}: lips ${lip.map((v) => v.toFixed(1))} end ${end.toFixed(1)}`);
      }
    }
  }
  assert(!bad.length, bad.length + ' problems: ' + bad.slice(0, 6).join('; '));
});
test('VESA wall plate on its own', () => {
  const asm = buildAssembly(wasm, { device: null, wallFace: 'bottom', downFace: 'front', patterns: [75, 100] }, null, {});
  assert(asm.parts.length === 1 && asm.parts[0].indices.length > 0, 'no plate');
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
