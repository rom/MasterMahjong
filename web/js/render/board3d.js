// 3D board view (three.js / WebGL): real tiles on a felt table with soft
// shadows and a camera that can orbit, tilt and zoom. Same interface as
// Board2D so the game controller does not care which one it drives.

import { THREE, TileKit, TILE_W, TILE_H, TILE_T, createRenderer, addLights } from './tile3d.js';
import { scaledDuration, ease } from '../core/anim.js';
import { roundRect } from '../tiles/faces.js';

const GAP = 1.025;

function overlayTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const x = c.getContext('2d');
  roundRect(x, 4, 4, 120, 152, 16);
  x.fillStyle = '#fff'; x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringTexture() {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 200;
  const x = c.getContext('2d');
  x.shadowColor = '#fff'; x.shadowBlur = 14;
  roundRect(x, 18, 18, 124, 164, 18);
  x.lineWidth = 9; x.strokeStyle = '#fff'; x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function feltTexture(color, dark) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.05, S / 2, S / 2, S * 0.72);
  g.addColorStop(0, color); g.addColorStop(1, dark);
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // woven fibre noise
  const img = x.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 18 + (((i >> 2) % S) % 2 ? 3 : -3);
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  x.putImageData(img, 0, 0);
  // gold border lines and corner ornaments
  x.strokeStyle = 'rgba(230,190,100,0.55)';
  x.lineWidth = 6; x.strokeRect(40, 40, S - 80, S - 80);
  x.lineWidth = 2; x.strokeRect(60, 60, S - 120, S - 120);
  x.fillStyle = 'rgba(230,190,100,0.35)';
  x.font = `700 90px 'MM Serif', serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const [px, py, ch] of [[120, 120, '東'], [S - 120, 120, '南'], [S - 120, S - 120, '西'], [120, S - 120, '北']]) x.fillText(ch, px, py);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Board3D {
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = { tileset: 'ivory', highlightFree: true, felt: '#1d5c3f', feltDark: '#0c2a1c', ...opts };
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mm-board3d';
    container.appendChild(this.canvas);
    this.renderer = createRenderer(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
    this.kit = new TileKit(this.opts.tileset, { anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()), indices: this.opts.indices });
    this.lights = addLights(this.scene, { size: 16 });
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.state = { selected: new Set(), hint: new Set(), faceDown: new Set(), cursor: -1, hover: -1, dim: new Set() };
    this.meshes = [];
    this.anims = [];
    this.insets = { top: 70, bottom: 70, left: 12, right: 12 };
    this.cam = { azimuth: 0, tilt: opts.tilt ?? 0.5, zoom: 1, pan: new THREE.Vector3() };
    this.raycaster = new THREE.Raycaster();

    const ov = overlayTexture(), ring = ringTexture();
    this.overlayGeo = new THREE.PlaneGeometry(TILE_W * 0.98, TILE_H * 0.98);
    this.overlayGeo.rotateX(-Math.PI / 2);
    this.ringGeo = new THREE.PlaneGeometry(TILE_W * 1.25, TILE_H * 1.22);
    this.ringGeo.rotateX(-Math.PI / 2);
    const mk = (color, opacity, map = ov, additive = false) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.mats = {
      dim: mk(0x0a0814, 0.24), hover: mk(0xffffff, 0.16), selected: mk(0xffc83c, 0.32),
      selRing: mk(0xffcf4a, 1, ring, true), hintRing: mk(0x6ef0ff, 1, ring, true), cursorRing: mk(0xffffff, 0.9, ring, true),
    };
    this.buildTable();
    this.buildParticles();
    this.bindControls();
    this.resize();
    this.running = true;
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  buildTable() {
    const tex = feltTexture(this.opts.felt, this.opts.feltDark);
    this.feltMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
    this.woodMat = new THREE.MeshStandardMaterial({ color: 0x5a2f18, roughness: 0.32, metalness: 0.08 });
    this.tableGroup = new THREE.Group();
    this.scene.add(this.tableGroup);
  }

  /** A table top sized to the board: felt inside a lacquered wooden frame. */
  sizeTable(w, h) {
    const g = this.tableGroup;
    for (const c of [...g.children]) { g.remove(c); c.geometry.dispose(); }
    const shape = (W, H, r) => {
      const s = new THREE.Shape();
      s.moveTo(-W / 2 + r, -H / 2); s.lineTo(W / 2 - r, -H / 2); s.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + r);
      s.lineTo(W / 2, H / 2 - r); s.quadraticCurveTo(W / 2, H / 2, W / 2 - r, H / 2); s.lineTo(-W / 2 + r, H / 2);
      s.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - r); s.lineTo(-W / 2, -H / 2 + r); s.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + r, -H / 2);
      return s;
    };
    const fw = w + 3, fh = h + 3;
    const felt = new THREE.Mesh(new THREE.ShapeGeometry(shape(fw, fh, 0.8), 8), this.feltMat);
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    // UVs of ShapeGeometry are in world units: normalise to 0..1
    const uv = felt.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / fw + 0.5, uv.getY(i) / fh + 0.5);
    g.add(felt);
    const frameShape = shape(fw + 1.6, fh + 1.6, 1.4);
    frameShape.holes.push(shape(fw, fh, 0.8));
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape, { depth: 0.55, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3, curveSegments: 8 }), this.woodMat);
    frame.rotation.x = -Math.PI / 2;
    frame.position.y = -0.25;
    frame.castShadow = true; frame.receiveShadow = true;
    g.add(frame);
  }

  setFelt(felt, feltDark) {
    this.opts.felt = felt; this.opts.feltDark = feltDark || felt;
    const old = this.feltMat.map;
    this.feltMat.map = feltTexture(this.opts.felt, this.opts.feltDark);
    this.feltMat.needsUpdate = true;
    old.dispose();
  }

  buildParticles() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,230,150,0.9)'); g.addColorStop(1, 'rgba(255,200,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    this.sparkTex = new THREE.CanvasTexture(c);
    const N = 600;
    this.pGeo = new THREE.BufferGeometry();
    this.pPos = new Float32Array(N * 3);
    this.pCol = new Float32Array(N * 3);
    this.pVel = new Float32Array(N * 3);
    this.pLife = new Float32Array(N);
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.points = new THREE.Points(this.pGeo, new THREE.PointsMaterial({ size: 0.28, map: this.sparkTex, vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.pNext = 0;
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -100;
  }

  burstAt(v, n = 40) {
    if (scaledDuration(1) === 0) return;
    const cols = [[1, 0.85, 0.35], [1, 0.95, 0.8], [1, 0.5, 0.35], [0.5, 0.95, 1]];
    for (let k = 0; k < n; k++) {
      const i = this.pNext; this.pNext = (this.pNext + 1) % this.pLife.length;
      this.pPos[i * 3] = v.x; this.pPos[i * 3 + 1] = v.y; this.pPos[i * 3 + 2] = v.z;
      const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 4;
      this.pVel[i * 3] = Math.cos(a) * s; this.pVel[i * 3 + 1] = 3 + Math.random() * 5; this.pVel[i * 3 + 2] = Math.sin(a) * s;
      const c = cols[k % cols.length];
      this.pCol[i * 3] = c[0]; this.pCol[i * 3 + 1] = c[1]; this.pCol[i * 3 + 2] = c[2];
      this.pLife[i] = 0.8 + Math.random() * 0.7;
    }
  }

  setBoard(board) {
    this.board = board;
    for (const m of this.meshes) this.root.remove(m);
    this.meshes = [];
    this.tiles = board.tiles;
    let w = 0, h = 0, d = 0;
    for (const t of this.tiles) { w = Math.max(w, t.x + 2); h = Math.max(h, t.y + 2); d = Math.max(d, t.z + 1); }
    this.size = { w, h, d };
    this.offX = -(w / 2) * TILE_W * GAP / 2;
    this.offZ = -(h / 2) * TILE_H * GAP / 2;
    for (const t of this.tiles) {
      const g = this.kit.makeTile(t.kind, true);
      g.userData.id = t.id;
      g.userData.disp = this.world(t.x, t.y, t.z);
      g.position.copy(g.userData.disp);
      const ov = new THREE.Mesh(this.overlayGeo, this.mats.dim);
      ov.position.y = TILE_T + 0.006; ov.visible = false; ov.renderOrder = 2;
      const ring = new THREE.Mesh(this.ringGeo, this.mats.selRing);
      ring.position.y = TILE_T + 0.01; ring.visible = false; ring.renderOrder = 3;
      g.add(ov, ring);
      g.userData.ov = ov; g.userData.ring = ring;
      g.visible = !t.removed;
      this.root.add(g);
      this.meshes[t.id] = g;
    }
    this.sizeTable((w / 2) * TILE_W * GAP, (h / 2) * TILE_H * GAP);
    const r = Math.max(w * TILE_W, h * TILE_H) / 2 + 2;
    const sc = this.lights.key.shadow.camera;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.updateProjectionMatrix();
    this.updateCamera();
  }

  world(x, y, z) {
    return new THREE.Vector3(this.offX + (x / 2) * TILE_W * GAP + TILE_W / 2, z * TILE_T * 1.001, this.offZ + (y / 2) * TILE_H * GAP + TILE_H / 2);
  }

  setInsets(i) { Object.assign(this.insets, i); this.updateCamera(); }
  sync(state) { Object.assign(this.state, state); }

  setTileset(id) {
    this.opts.tileset = id;
    this.kit.retile(this.root, id);
  }

  setOption(k, v) {
    this.opts[k] = v;
    if (k === 'indices') { this.kit.indices = v; this.kit.retile(this.root, this.opts.tileset); }
  }

  resize() {
    const r = this.container.getBoundingClientRect();
    this.cssW = Math.max(1, r.width); this.cssH = Math.max(1, r.height);
    const dpr = Math.min(window.devicePixelRatio || 1, this.cssW * this.cssH > 3000000 ? 1.25 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.cssW, this.cssH, false);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.updateCamera();
  }

  updateCamera() {
    if (!this.size) return;
    const { top, bottom, left, right } = this.insets;
    const availW = Math.max(50, this.cssW - left - right), availH = Math.max(50, this.cssH - top - bottom);
    this.camera.aspect = this.cssW / this.cssH;
    const bw = (this.size.w / 2) * TILE_W * GAP / 2 + 1.6, bh = (this.size.h / 2) * TILE_H * GAP / 2 + 1.6;
    const polar = 0.12 + this.cam.tilt * 0.75; // radians from vertical
    // on portrait screens turn a wide board sideways so it fills the screen
    const portrait = availH > availW * 1.15 && this.size.w / 2 * TILE_W > this.size.h / 2 * TILE_H;
    const az = this.cam.azimuth + (portrait ? Math.PI / 2 : 0);
    const target = new THREE.Vector3(0, this.size.d * TILE_T * 0.3, 0).add(this.cam.pan);
    const corners = [];
    for (const x of [-bw, bw]) for (const z of [-bh, bh]) for (const y of [0, this.size.d * TILE_T]) corners.push(new THREE.Vector3(x, y, z));
    const place = (dist) => {
      this.camera.position.set(
        target.x + Math.sin(az) * Math.sin(polar) * dist,
        target.y + Math.cos(polar) * dist,
        target.z + Math.cos(az) * Math.sin(polar) * dist,
      );
      this.camera.lookAt(target);
      this.camera.updateMatrixWorld();
      this.camera.updateProjectionMatrix();
    };
    // fit numerically: the free area spans fx x fy of normalised device coords
    const fx = availW / this.cssW, fy = availH / this.cssH;
    let dist = Math.max(bw, bh) * 3;
    this.camera.clearViewOffset();
    for (let i = 0; i < 6; i++) {
      place(dist);
      let ex = 0, ey = 0;
      for (const c of corners) { const p = c.clone().project(this.camera); ex = Math.max(ex, Math.abs(p.x)); ey = Math.max(ey, Math.abs(p.y)); }
      const k = Math.max(ex / fx, ey / fy);
      dist *= 0.35 + 0.65 * k;
    }
    place(dist / this.cam.zoom);
    // shift the image so the board sits in the middle of the free area
    const shiftX = (left - right) / 2, shiftY = (top - bottom) / 2;
    this.camera.setViewOffset(this.cssW, this.cssH, -shiftX, -shiftY, this.cssW, this.cssH);
    this.camera.updateProjectionMatrix();
  }

  rotate(delta) { this.cam.azimuth += delta; this.updateCamera(); }
  tilt(delta) { this.cam.tilt = Math.max(0, Math.min(1, this.cam.tilt + delta)); this.updateCamera(); }
  setZoom(z) { this.cam.zoom = Math.max(0.6, Math.min(3, z)); this.updateCamera(); }
  get zoom() { return this.cam.zoom; }
  resetCamera() { this.cam.azimuth = 0; this.cam.zoom = 1; this.cam.pan.set(0, 0, 0); this.updateCamera(); }

  bindControls() {
    const el = this.canvas;
    this.pointers = new Map();
    let drag = null;
    const down = (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.button === 2 || e.button === 1 || e.shiftKey || this.pointers.size === 2) {
        drag = { x: e.clientX, y: e.clientY, dist: this.pinchDist() };
        e.preventDefault();
      }
    };
    const move = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!drag) return;
      if (this.pointers.size === 2) {
        const d = this.pinchDist();
        if (drag.dist) this.setZoom(this.cam.zoom * (d / drag.dist));
        drag.dist = d;
      }
      const c = this.pointerCentre();
      this.rotate((c.x - drag.x) * 0.008);
      this.tilt((c.y - drag.y) * -0.004);
      drag.x = c.x; drag.y = c.y;
      this.dragged = true;
    };
    const up = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2 && drag && !(e.buttons & 6)) { drag = null; setTimeout(() => { this.dragged = false; }, 0); }
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.setZoom(this.cam.zoom * Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
    this.unbind = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }

  pinchDist() {
    const p = [...this.pointers.values()];
    return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }
  pointerCentre() {
    const p = [...this.pointers.values()];
    const x = p.reduce((a, q) => a + q.x, 0) / p.length, y = p.reduce((a, q) => a + q.y, 0) / p.length;
    return { x, y };
  }

  pick(clientX, clientY) {
    if (this.dragged || this.pointers.size > 1) return -1;
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
    const hits = this.raycaster.intersectObjects(this.meshes.filter((m) => m && m.visible && !m.userData.leaving), true);
    for (const h of hits) {
      let o = h.object;
      while (o && o.userData.id === undefined) o = o.parent;
      if (o && !this.tiles[o.userData.id].removed) return o.userData.id;
    }
    return -1;
  }

  screenOf(id) {
    const m = this.meshes[id];
    const v = m.position.clone(); v.y += TILE_T;
    v.project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }

  animateRemove(ids, opts = {}) {
    const dur = scaledDuration(620);
    const ps = ids.map((id) => {
      const m = this.meshes[id];
      m.userData.leaving = true;
      this.burstAt(m.position.clone().add(new THREE.Vector3(0, TILE_T, 0)), opts.particles ?? 36);
      if (!dur) { m.visible = false; m.userData.leaving = false; return Promise.resolve(); }
      const from = m.position.clone();
      const side = (Math.random() - 0.5) * 3;
      const spin = (Math.random() - 0.5) * 4;
      return new Promise((resolve) => {
        this.anims.push({ t0: performance.now(), dur, step: (p) => {
          const e = ease.inOutCubic(p);
          m.position.set(from.x + side * e, from.y + Math.sin(p * Math.PI) * 2.5 + e * 3, from.z - e * 2);
          m.rotation.set(spin * e * 0.5, spin * e, spin * e * 0.3);
          const s = 1 - ease.inCubic(p) * 0.9;
          m.scale.setScalar(s);
        }, done: () => { m.visible = false; m.userData.leaving = false; m.scale.setScalar(1); m.rotation.set(0, 0, 0); m.position.copy(from); resolve(); } });
      });
    });
    if (opts.path) this.showPath(opts.path);
    return Promise.all(ps);
  }

  showPath(pts) {
    const vs = pts.map(([c, r]) => this.world(c * 2, r * 2, 0).add(new THREE.Vector3(0, TILE_T * 1.2, 0)));
    const geo = new THREE.BufferGeometry().setFromPoints(vs);
    const mat = new THREE.LineBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    const dur = scaledDuration(650) || 1;
    this.anims.push({ t0: performance.now(), dur, step: (p) => { mat.opacity = 1 - p; }, done: () => { this.scene.remove(line); geo.dispose(); mat.dispose(); } });
  }

  animateShuffle(applyFn) {
    const dur = scaledDuration(800);
    if (!dur) { applyFn && applyFn(); this.refreshFaces(); return Promise.resolve(); }
    let applied = false;
    return new Promise((resolve) => {
      this.anims.push({ t0: performance.now(), dur, step: (p) => {
        for (const m of this.meshes) {
          if (!m || !m.visible) continue;
          m.rotation.z = Math.sin(p * Math.PI) * 0 + p * Math.PI * 2;
          m.position.y = m.userData.disp.y + Math.sin(p * Math.PI) * 1.2;
        }
        if (p > 0.25 && !applied) { applied = true; applyFn && applyFn(); this.refreshFaces(); }
      }, done: () => { for (const m of this.meshes) if (m) { m.rotation.z = 0; m.position.copy(m.userData.disp); } resolve(); } });
    });
  }

  /** Re-read kinds and face-down state from the model. */
  refreshFaces() {
    for (const t of this.tiles) {
      const m = this.meshes[t.id];
      if (m.userData.kind !== t.kind) { m.userData.kind = t.kind; this.kit.setFaceUp(m, m.userData.faceUp); }
    }
  }

  celebrate() {
    for (let i = 0; i < 8; i++) setTimeout(() => this.burstAt(new THREE.Vector3((Math.random() - 0.5) * 12, 1 + Math.random() * 3, (Math.random() - 0.5) * 8), 70), i * 200);
  }

  frame(now) {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    if (document.hidden || !this.tiles) return;
    const dt = this._last ? Math.min(0.05, (now - this._last) / 1000) : 0.016;
    this._last = now;
    const k = scaledDuration(1) === 0 ? 1 : 1 - Math.exp(-dt * 11);
    const st = this.state;
    const pulse = 0.55 + 0.45 * Math.sin(now / 160);
    this.mats.hintRing.opacity = pulse;
    this.mats.cursorRing.opacity = 0.5 + 0.4 * Math.sin(now / 220);
    for (const t of this.tiles) {
      const m = this.meshes[t.id];
      if (!m) continue;
      if (m.userData.leaving) continue;
      m.visible = !t.removed;
      if (t.removed) continue;
      // follow the model (gravity, undo)
      const target = this.world(t.x, t.y, t.z);
      const lift = st.selected.has(t.id) ? 0.18 : st.hover === t.id ? 0.06 : 0;
      target.y += lift;
      m.userData.disp.lerp(target, k);
      if (!this._animating) m.position.copy(m.userData.disp);
      const down = st.faceDown.has(t.id) && !st.selected.has(t.id);
      if (m.userData.faceUp === down || m.userData.kind !== t.kind) { m.userData.kind = t.kind; this.kit.setFaceUp(m, !down); }
      const ov = m.userData.ov, ring = m.userData.ring;
      if (st.selected.has(t.id)) { ov.visible = true; ov.material = this.mats.selected; }
      else if (st.hover === t.id) { ov.visible = true; ov.material = this.mats.hover; }
      else if (this.opts.highlightFree && st.dim.has(t.id)) { ov.visible = true; ov.material = this.mats.dim; }
      else ov.visible = false;
      if (st.selected.has(t.id)) { ring.visible = true; ring.material = this.mats.selRing; }
      else if (st.hint.has(t.id)) { ring.visible = true; ring.material = this.mats.hintRing; }
      else if (st.cursor === t.id) { ring.visible = true; ring.material = this.mats.cursorRing; }
      else ring.visible = false;
    }
    this._animating = this.anims.length > 0;
    this.anims = this.anims.filter((a) => {
      const p = Math.min(1, (now - a.t0) / a.dur);
      a.step(p);
      if (p >= 1) { a.done(); return false; }
      return true;
    });
    // particles
    const N = this.pLife.length;
    for (let i = 0; i < N; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      this.pVel[i * 3 + 1] -= 9 * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      if (this.pLife[i] <= 0) this.pPos[i * 3 + 1] = -100;
    }
    this.pGeo.attributes.position.needsUpdate = true;
    this.pGeo.attributes.color.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.running = false;
    this.unbind && this.unbind();
    this.kit.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
  }
}
