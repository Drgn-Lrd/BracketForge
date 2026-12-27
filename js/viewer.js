/**
 * 3D preview: the wall, the bracket, a model of each device with its ports, screen,
 * vents and antennas, and arrows that show which way cables and antennas go.
 * Wall coordinates: X right, Y up, Z out of the wall.
 */
import * as THREE from '../../mesh-kit/v0.7.1/lib/three.js';
import { faceFrame, NORMAL, hingeAtStart } from './layout.js';
import { ITEMS, layoutFace } from './panels.js';

/** @typedef {import('./layout.js').Placed} Placed */

/** @param {string} name @param {string} [fallback] */
function cssColor(name, fallback = '#888888') {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  return new THREE.Color(v);
}

/**
 * A flat antenna paddle with rounded ends: width across x, length up y from 0, thickness along z (centered).
 * @param {number} w @param {number} len @param {number} th
 */
function paddleGeometry(w, len, th) {
  const r = Math.min(w / 2, 6);
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2 + r, 0);
  sh.lineTo(w / 2 - r, 0);
  sh.quadraticCurveTo(w / 2, 0, w / 2, r);
  sh.lineTo(w / 2, len - r);
  sh.quadraticCurveTo(w / 2, len, w / 2 - r, len);
  sh.lineTo(-w / 2 + r, len);
  sh.quadraticCurveTo(-w / 2, len, -w / 2, len - r);
  sh.lineTo(-w / 2, r);
  sh.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -th / 2);
  return g;
}

export class Viewer {
  /** @param {HTMLElement} host */
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
    this.camera.up.set(0, 1, 0);
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(0.5, 0.9, 1.2);
    this.camera.add(sun);
    this.scene.add(this.camera);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.wall = null;
    this.bracket = null;
    this.devices = new THREE.Group();
    this.arrows = new THREE.Group();
    this.root.add(this.devices, this.arrows);
    this.show = { bracket: true, device: true, cables: true, air: true, waves: true, print: false };
    this.framed = false;
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
    this.applyTheme();
  }

  resize() {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyTheme() {
    this.scene.background = cssColor('--viewport');
    this.colors = {
      wall: cssColor('--raised'),
      // fixed colors that stay apart for color-blind eyes, in both themes
      bracket: new THREE.Color(0x39ff14),
      device: cssColor('--model').multiplyScalar(0.55),
      deviceEdge: cssColor('--steel'),
      port: new THREE.Color(0x1a1a19),
      screen: new THREE.Color(0xf2f2ee),
      vent: new THREE.Color(0x7fd4ff),
      antenna: new THREE.Color(0x2a2a28),
      cable: new THREE.Color(0xff3ec8),
      air: new THREE.Color(0x7fd4ff),
      wave: new THREE.Color(0xffffff),
    };
    if (this.wall) /** @type {any} */ (this.wall.material).color = this.colors.wall;
    if (this.lastBracket && this.lastPlaced) this.update(this.lastBracket, this.lastPlaced);
  }

  /**
   * @param {{ parts: { positions: Float32Array, indices: Uint32Array, lift: number }[], min: number[], max: number[] }} bracket
   * @param {Placed[]} placed
   */
  update(bracket, placed) {
    this.lastBracket = bracket;
    this.lastPlaced = placed;
    if (this.bracket) {
      this.root.remove(this.bracket);
      this.bracket.traverse((o) => /** @type {any} */ (o).geometry?.dispose?.());
    }
    this.bracket = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: this.colors.bracket, roughness: 0.55, metalness: 0.05 });
    const mat2 = new THREE.MeshStandardMaterial({ color: this.colors.bracket.clone().offsetHSL(0, -0.25, 0.12), roughness: 0.55, metalness: 0.05 });
    bracket.parts.forEach((part, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
      g.setIndex(new THREE.BufferAttribute(part.indices, 1));
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      g.dispose();
      const mesh = new THREE.Mesh(flat, i === 0 ? mat : mat2);
      mesh.userData.lift = part.lift;
      mesh.userData.flip = !!part.flip;
      mesh.userData.wallRot = /** @type {any} */ (part).wallRot;
      mesh.userData.wallPos = /** @type {any} */ (part).wallPos;
      this.bracket.add(mesh);
    });
    this.root.add(this.bracket);

    // wall
    const span = Math.max(bracket.max[0] - bracket.min[0], bracket.max[1] - bracket.min[1]) * 2.2 + 200;
    if (this.wall) {
      this.root.remove(this.wall);
      this.wall.geometry.dispose();
    }
    this.wall = new THREE.Mesh(new THREE.BoxGeometry(span, span, 4), new THREE.MeshStandardMaterial({ color: this.colors.wall, roughness: 1, transparent: true, opacity: 0.32, depthWrite: false }));
    this.wall.renderOrder = 1;
    this.wall.position.set((bracket.min[0] + bracket.max[0]) / 2, (bracket.min[1] + bracket.max[1]) / 2, (/** @type {any} */ (bracket).backZ ?? 0) - 2.05);
    this.root.add(this.wall);

    // devices and arrows
    for (const grp of [this.devices, this.arrows]) {
      for (const c of [...grp.children]) {
        grp.remove(c);
        c.traverse((o) => {
          const m = /** @type {any} */ (o);
          m.geometry?.dispose?.();
        });
      }
    }
    for (const p of placed) {
      this.devices.add(this.deviceModel(p));
      this.addArrows(p);
    }
    this.applyVisibility();
    // refit when the layout grows or shrinks a lot (a device added or removed), not on every small change
    const size = Math.max(bracket.max[0] - bracket.min[0], bracket.max[1] - bracket.min[1]);
    if (!this.framed || !this.framedSize || size > this.framedSize * 1.3 || size < this.framedSize * 0.6) {
      this.frame();
      this.framedSize = size;
    }
  }

  applyVisibility() {
    const print = this.show.print;
    this.devices.visible = this.show.device && !print;
    this.arrows.visible = !print;
    for (const a of this.arrows.children) a.visible = this.show[/** @type {'cables'|'air'|'waves'} */ (a.userData.kind)] !== false;
    if (this.bracket) this.bracket.visible = this.show.bracket || print;
    if (this.wall) this.wall.visible = !print;
    // print view: each part as it lies on the bed (wall side down), side by side, seen from above
    this.root.rotation.set(print ? -Math.PI / 2 : 0, 0, 0);
    if (this.bracket && this.lastBracket) {
      let x = 0;
      const b = this.lastBracket;
      this.bracket.children.forEach((m, i) => {
        const lift = m.userData.lift ?? 0;
        if (print && i > 0) {
          const prev = /** @type {any} */ (this.bracket.children[i - 1]);
          prev.geometry.computeBoundingBox();
          /** @type {any} */ (m).geometry.computeBoundingBox();
          x += prev.geometry.boundingBox.max.x - /** @type {any} */ (m).geometry.boundingBox.min.x + 10;
          m.position.set(x, 0, 0);
        } else m.position.set(0, 0, print ? 0 : lift);
        // a part that's turned when mounted (the standoff X, a ball socket) shows that way on the wall
        const rot = m.userData.wallRot ?? (m.userData.flip ? Math.PI : 0);
        m.rotation.set(print ? 0 : rot, 0, 0);
        if (!print && m.userData.wallPos) m.position.set(m.userData.wallPos[0], m.userData.wallPos[1], m.userData.wallPos[2]);
      });
      void b;
    }
  }

  /**
   * Fit view: center on everything that's showing (brackets, devices, raised antennas) and zoom so it all fits
   * the window, keeping the angle you're looking from. The first time it uses a three-quarter view.
   */
  frame() {
    if (!this.lastBracket || !this.bracket) return;
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const addVisible = (/** @type {THREE.Object3D | null} */ o) => {
      if (!o || !o.visible) return;
      o.traverseVisible((c) => { if (/** @type {any} */ (c).isMesh) box.expandByObject(c); });
    };
    addVisible(this.bracket);
    if (!this.show.print) { addVisible(this.devices); addVisible(this.arrows); }
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 40);
    let dir = this.camera.position.clone().sub(this.controls.target);
    if (!this.framed || dir.lengthSq() < 1e-6 || this.lastPrint !== this.show.print) {
      dir = this.show.print ? new THREE.Vector3(0.25, 0.85, 0.75) : new THREE.Vector3(0.45, -0.25, 0.95);
    }
    dir.normalize();
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (this.camera.aspect || 1));
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05;
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(dir.multiplyScalar(dist));
    this.camera.near = Math.max(0.5, dist / 100);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.framed = true;
    this.lastPrint = this.show.print;
  }


  /** @param {Placed} p */
  matrixFor(p) {
    const s = p.device.size;
    const R = p.R;
    const m = new THREE.Matrix4().set(
      R[0][0], R[0][1], R[0][2], p.t[0],
      R[1][0], R[1][1], R[1][2], p.t[1],
      R[2][0], R[2][1], R[2][2], p.t[2],
      0, 0, 0, 1,
    );
    return m.multiply(new THREE.Matrix4().makeTranslation(-s.w / 2, -s.d / 2, -s.h / 2));
  }

  /**
   * A simple model of the device in its own coordinates (x right, y back, z up), then placed.
   * @param {Placed} p
   */
  deviceModel(p) {
    const s = p.device.size;
    const grp = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.colors.device, roughness: 0.6, metalness: 0.25, transparent: true, opacity: 0.92 });
    const shape = p.device.shape;
    if (shape === 'sphere' || shape === 'puck') {
      // round: a ball with a flat base (squeezed front to back when it's shallower than it is wide), or a flat puck
      const r = s.w / 2;
      let geo;
      if (shape === 'puck') geo = new THREE.CylinderGeometry(r, r, s.h, 64).rotateX(Math.PI / 2);
      else {
        const zc = Math.max(0, s.h - r);
        const pts = [];
        const a0 = Math.asin(Math.max(-1, Math.min(1, -zc / r)));
        pts.push(new THREE.Vector2(0, -zc));
        for (let i = 0; i <= 40; i++) {
          const a = a0 + ((Math.PI / 2 - a0) * i) / 40;
          pts.push(new THREE.Vector2(Math.max(0.001, r * Math.cos(a)), r * Math.sin(a)));
        }
        geo = new THREE.LatheGeometry(pts, 64).rotateX(Math.PI / 2).scale(1, s.d / s.w, 1).translate(0, 0, zc - s.h / 2);
      }
      const body = new THREE.Mesh(geo, bodyMat);
      body.position.set(s.w / 2, s.d / 2, s.h / 2);
      grp.add(body);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.d, s.h), bodyMat);
      body.position.set(s.w / 2, s.d / 2, s.h / 2);
      grp.add(body);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), new THREE.LineBasicMaterial({ color: this.colors.deviceEdge }));
      edges.position.copy(body.position);
      grp.add(edges);
    }
    const dark = new THREE.MeshStandardMaterial({ color: this.colors.port, roughness: 0.8 });
    const screenMat = new THREE.MeshStandardMaterial({ color: this.colors.screen, emissive: this.colors.screen, emissiveIntensity: 0.25 });
    const ventMat = new THREE.MeshStandardMaterial({ color: this.colors.vent, roughness: 0.9 });
    const antMat = new THREE.MeshStandardMaterial({ color: this.colors.antenna, roughness: 0.5 });
    const antGhost = new THREE.MeshStandardMaterial({ color: this.colors.antenna, roughness: 0.5, transparent: true, opacity: 0.35, depthWrite: false });
    for (const ft of p.device.features) {
      const fr = faceFrame(ft.face, s);
      const n = NORMAL[ft.face];
      const u0 = (Math.min(ft.from, ft.to) / 100) * fr.lu, u1 = (Math.max(ft.from, ft.to) / 100) * fr.lu;
      const flatFace = ft.face === 'top' || ft.face === 'bottom';
      /** point on the face at (u, v), lifted off it by `out` */
      const at = (/** @type {number} */ u, /** @type {number} */ v, out = 0.3) =>
        new THREE.Vector3(...[0, 1, 2].map((k) => fr.o[k] + fr.u[k] * u + fr.v[k] * v + n[k] * out));
      /** a thin plate on the face */
      const patch = (/** @type {number} */ ua, /** @type {number} */ ub, /** @type {number} */ va, /** @type {number} */ vb, /** @type {THREE.Material} */ mat, depth = 0.6) => {
        const du = ub - ua, dv = vb - va;
        const sz = [0, 1, 2].map((k) => Math.abs(fr.u[k]) * du + Math.abs(fr.v[k]) * dv + Math.abs(n[k]) * depth);
        const m = new THREE.Mesh(new THREE.BoxGeometry(sz[0], sz[1], sz[2]), mat);
        m.position.copy(at((ua + ub) / 2, (va + vb) / 2, depth / 2 - 0.2));
        grp.add(m);
      };
      if ((ft.kind === 'ports' || ft.kind === 'power') && p.device.panel?.faces?.[ft.face]) continue;
      if (ft.kind === 'ports' || ft.kind === 'power') {
        const count = ft.kind === 'power' ? 1 : Math.max(1, ft.count ?? 4);
        const span = u1 - u0;
        const pw = Math.min(14, (span / count) * 0.8);
        const ph = Math.min(11.5, fr.lv * 0.55);
        const vc = flatFace ? fr.lv / 2 : fr.lv * 0.45;
        for (let i = 0; i < count; i++) {
          const uc = u0 + span * ((i + 0.5) / count);
          if (ft.kind === 'power') {
            const c = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 1.2, 20), dark);
            c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...n));
            c.position.copy(at(uc, vc, 0.4));
            grp.add(c);
          } else patch(uc - pw / 2, uc + pw / 2, vc - ph / 2, vc + ph / 2, dark, 0.8);
        }
      } else if (ft.kind === 'screen') {
        const v0 = flatFace ? ((ft.vfrom ?? ft.from) / 100) * fr.lv : fr.lv * 0.3;
        const v1 = flatFace ? ((ft.vto ?? ft.to) / 100) * fr.lv : fr.lv * 0.7;
        patch(u0, u1, v0, v1, screenMat);
      } else if (ft.kind === 'vent') {
        const v0 = flatFace ? ((ft.vfrom ?? ft.from) / 100) * fr.lv : fr.lv * 0.25;
        const v1 = flatFace ? ((ft.vto ?? ft.to) / 100) * fr.lv : fr.lv * 0.75;
        const slots = Math.max(3, Math.round((u1 - u0) / 6));
        for (let i = 0; i < slots; i++) {
          const uc = u0 + (u1 - u0) * ((i + 0.5) / slots);
          patch(uc - 1.2, uc + 1.2, v0, v1, ventMat, 0.5);
        }
      } else if (ft.kind === 'antenna' && ft.width && p.device.antennas === 'raised') {
        // kept raised: drawn standing, with the arrows
      } else if (ft.kind === 'antenna' && ft.width) {
        // a flat paddle folded against the face from its hinge end, see-through so what's under it still shows
        const len = Math.min(ft.length ?? (u1 - u0), u1 - u0);
        const fromStart = hingeAtStart(ft, fr);
        const [a0, a1] = fromStart ? [u0, u0 + len] : [u1 - len, u1];
        const wv = Math.min(ft.width, fr.lv - 2);
        patch(a0, a1, fr.lv / 2 - wv / 2, fr.lv / 2 + wv / 2, antGhost, ft.thick ?? 8);
      } else if (ft.kind === 'antenna') {
        // folded flat along the face
        const len = Math.min(ft.length ?? (u1 - u0), u1 - u0);
        const rod = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), antMat);
        const a = at(u1 - len, fr.lv * 0.5, 4), b = at(u1, fr.lv * 0.5, 4);
        const dir = b.clone().sub(a);
        rod.scale.set(9, 9, dir.length());
        rod.position.copy(a.clone().add(b).multiplyScalar(0.5));
        rod.lookAt(rod.position.clone().add(dir));
        grp.add(rod);
      } else if (ft.kind === 'button') {
        patch(u0, u1, fr.lv * 0.4, fr.lv * 0.6, dark, 1.2);
      }
    }
    this.addPanels(grp, p);
    grp.applyMatrix4(this.matrixFor(p));
    return grp;
  }

  /**
   * Real connectors from the device's panel, drawn as shallow recesses with a lighter insert.
   * @param {THREE.Group} grp device-space group @param {Placed} p
   */
  addPanels(grp, p) {
    const faces = p.device.panel?.faces;
    if (!faces) return;
    const s = p.device.size;
    const hole = new THREE.MeshStandardMaterial({ color: 0x0e0e0d, roughness: 0.9 });
    const insert = new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.5 });
    const usbBlue = new THREE.MeshStandardMaterial({ color: 0x3d3d3a, roughness: 0.6 });
    const led = new THREE.MeshStandardMaterial({ color: this.colors.screen, emissive: this.colors.screen, emissiveIntensity: 0.8 });
    const btn = new THREE.MeshStandardMaterial({ color: this.colors.deviceEdge, roughness: 0.4, metalness: 0.4 });
    for (const face of /** @type {import('./devices.js').Face[]} */ (Object.keys(faces))) {
      const fr = faceFrame(face, s);
      const n = NORMAL[face];
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...fr.u), new THREE.Vector3(...fr.v), new THREE.Vector3(...n));
      for (const it of layoutFace(p.device, face)) {
        const def = ITEMS[it.t];
        const place = (/** @type {THREE.Object3D} */ obj, /** @type {number} */ du, /** @type {number} */ dv, /** @type {number} */ out) => {
          obj.applyMatrix4(basis);
          const pos = [0, 1, 2].map((k) => fr.o[k] + fr.u[k] * (it.u + du) + fr.v[k] * (it.v + dv) + n[k] * out);
          obj.position.set(pos[0], pos[1], pos[2]);
          grp.add(obj);
        };
        const shape = outline(def.shape, it.w, it.h);
        if (it.t === 'led' || it.t === 'mic' || it.t === 'reset') {
          place(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false }), it.t === 'led' ? led : hole), 0, 0, 0.05);
          continue;
        }
        if (it.t === 'button') {
          place(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: false }), btn), 0, 0, 0.05);
          continue;
        }
        // dark opening, slightly proud of the face so it shows
        place(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: false }), hole), 0, 0, 0.05);
        // insert: the tongue of a USB or HDMI socket, the contact block of an RJ45, the pin of a DC jack
        /** @type {THREE.Shape | null} */
        let ins = null;
        let dv = 0;
        if (it.t === 'rj45') { ins = outline('rect', it.w * 0.7, it.h * 0.25); dv = -it.h * 0.25; }
        else if (it.t === 'usba') { ins = outline('rect', it.w * 0.82, it.h * 0.32); dv = it.h * 0.12; }
        else if (it.t === 'usbc' || it.t === 'oculink') ins = outline('pill', it.w * 0.6, it.h * 0.3);
        else if (it.t === 'hdmi' || it.t === 'dp') { ins = outline('rect', it.w * 0.75, it.h * 0.3); dv = it.h * 0.08; }
        else if (it.t === 'dc') ins = outline('round', 2, 2);
        else if (it.t === 'ac') ins = outline('rect', it.w * 0.6, 1.2);
        if (ins) place(new THREE.Mesh(new THREE.ExtrudeGeometry(ins, { depth: 0.3, bevelEnabled: false }), it.t === 'usba' ? usbBlue : insert), 0, dv, 0.5);
      }
    }
  }

  /** @param {'cables'|'air'|'waves'} kind @param {THREE.Object3D} obj */
  addTagged(kind, obj) {
    obj.userData.kind = kind;
    this.arrows.add(obj);
  }

  /** @param {Placed} p */
  addArrows(p) {
    const s = p.device.size;
    const m = this.matrixFor(p);
    const rot = new THREE.Matrix3().setFromMatrix4(m);
    for (const ft of p.device.features) {
      const fr = faceFrame(ft.face, s);
      const n = new THREE.Vector3(...NORMAL[ft.face]).applyMatrix3(rot).normalize();
      const uc = ((ft.from + ft.to) / 200) * fr.lu;
      const flatFace = ft.face === 'top' || ft.face === 'bottom';
      const vc = flatFace ? (((ft.vfrom ?? ft.from) + (ft.vto ?? ft.to)) / 200) * fr.lv : fr.lv * 0.5;
      const local = new THREE.Vector3(...[0, 1, 2].map((k) => fr.o[k] + fr.u[k] * uc + fr.v[k] * vc));
      const start = local.applyMatrix4(m);
      if (ft.kind === 'ports' || ft.kind === 'power') {
        this.addTagged('cables', new THREE.ArrowHelper(n, start, 55, this.colors.cable.getHex(), 12, 8));
        // cables then fall with gravity unless they already point down
        if (n.y > -0.5) {
          const end = start.clone().add(n.clone().multiplyScalar(55));
          this.addTagged('cables', new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), end, 40, this.colors.cable.getHex(), 10, 7));
        }
      } else if (ft.kind === 'vent') {
        this.addTagged('air', new THREE.ArrowHelper(n, start, 30, this.colors.air.getHex(), 8, 6));
      } else if (ft.kind === 'antenna') {
        // raised: the antenna swings up to point away from the device's bottom
        const up = new THREE.Vector3(0, 0, 1).applyMatrix3(rot).normalize();
        // the hinge is at one end of the folded antenna: the back end unless the preset says otherwise
        const t0 = Math.min(ft.from, ft.to), t1 = Math.max(ft.from, ft.to);
        const atStart = hingeAtStart(ft, fr);
        const len = ft.length ?? 80;
        const w = ft.width ?? 8, th = ft.thick ?? 8;
        // flat paddles stand beside the face with their wide side along it; round ones are rods
        const uHinge = ((atStart ? t0 : t1) / 100) * fr.lu + (atStart ? 1 : -1) * w / 2;
        const local = [0, 1, 2].map((k) => fr.o[k] + fr.u[k] * uHinge + fr.v[k] * fr.lv * 0.5 + NORMAL[ft.face][k] * (th / 2 + 0.5));
        const base = new THREE.Vector3(...local).applyMatrix4(m);
        const along = new THREE.Vector3(...fr.u).applyMatrix3(rot).normalize();
        const geo = ft.width ? paddleGeometry(w, len, th) : new THREE.CylinderGeometry(4, 4, len, 12).translate(0, len / 2, 0);
        const kept = p.device.antennas === 'raised';
        const ghost = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: this.colors.wave, transparent: !kept, opacity: kept ? 1 : 0.4 }));
        // local frame of the paddle: x across its width (along the face), y up its length, z its thickness
        const zAxis = n.clone();
        const yAxis = up.clone();
        const xAxis = along.clone().sub(yAxis.clone().multiplyScalar(along.dot(yAxis))).normalize();
        ghost.matrix.makeBasis(xAxis, yAxis, xAxis.clone().cross(yAxis)).setPosition(base);
        ghost.matrixAutoUpdate = false;
        void zAxis;
        this.addTagged('waves', ghost);
      }
    }
  }

  /** @returns {string} PNG data URL of the current view */
  snapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}

/**
 * 2D outline of a connector opening, centered on the origin.
 * @param {string} kind @param {number} w @param {number} h
 * @returns {THREE.Shape}
 */
function outline(kind, w, h) {
  const sh = new THREE.Shape();
  const x = w / 2, y = h / 2;
  if (kind === 'round') {
    sh.absarc(0, 0, Math.min(x, y), 0, Math.PI * 2, false);
  } else if (kind === 'pill') {
    const r = Math.min(x, y);
    sh.moveTo(-x + r, -y);
    sh.lineTo(x - r, -y);
    sh.absarc(x - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
    sh.lineTo(-x + r, y);
    sh.absarc(-x + r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  } else if (kind === 'trap') {
    const c = h * 0.32; // HDMI: lower corners cut in
    sh.moveTo(-x, y); sh.lineTo(x, y); sh.lineTo(x, -y + c); sh.lineTo(x - c, -y); sh.lineTo(-x + c, -y); sh.lineTo(-x, -y + c); sh.closePath();
  } else if (kind === 'chamfer') {
    const c = h * 0.45; // DisplayPort: one corner cut
    sh.moveTo(-x, y); sh.lineTo(x, y); sh.lineTo(x, -y + c); sh.lineTo(x - c, -y); sh.lineTo(-x, -y); sh.closePath();
  } else {
    sh.moveTo(-x, -y); sh.lineTo(x, -y); sh.lineTo(x, y); sh.lineTo(-x, y); sh.closePath();
  }
  return sh;
}
