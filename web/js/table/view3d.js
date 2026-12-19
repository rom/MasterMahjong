// 3D view of the table game (three.js): a lacquered table with felt, real
// tiles with shadows, standing hands and a camera behind the human player.

import { THREE, TileKit, createRenderer, addLights, TILE_T, TILE_H } from '../render/tile3d.js';
import { settings } from '../core/settings.js';
import { layoutTable, TH, positionsFor, toWorld } from './layout.js';

const WIND_CHARS = ['東', '南', '西', '北'];

export class View3D {
  constructor(host, ctl) {
    this.ctl = ctl;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'mm-table-canvas';
    host.appendChild(this.canvas);
    this.renderer = createRenderer(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 200);
    this.lights = addLights(this.scene, { size: 18 });
    this.kit = new TileKit(ctl.tileset, { texPx: 320, indices: settings.get('showIndices') });
    this.tiles = new Map(); // id -> { obj, st }
    this.targets = new Map();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.buildTable(ctl.felt);
    this.ray = new THREE.Raycaster();
    this.hover = null;
    this.last = performance.now();
    this.running = true;
    this.onPointer = this.onPointer.bind(this);
    this.canvas.addEventListener('pointermove', this.onPointer);
    this.canvas.addEventListener('pointerdown', this.onPointer);
    this.canvas.addEventListener('pointerleave', () => { this.hover = null; });
    this.resize();
    const loop = (now) => {
      if (!this.running) return;
      this.frame(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.kit.dispose();
    this.scene.traverse((o) => {
      if (o.isMesh && o.userData.own) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }
    });
    this.renderer.dispose();
    this.canvas.remove();
  }

  buildTable(felt) {
    const f = felt || { felt: '#1f5a3e', feltDark: '#0f3324' };
    const size = 28;
    // felt texture: radial gradient with a subtle weave
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(256, 256, 30, 256, 256, 360);
    grad.addColorStop(0, f.felt); grad.addColorStop(1, f.feltDark);
    g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
    g.globalAlpha = 0.06;
    for (let i = 0; i < 512; i += 3) { g.fillStyle = i % 6 ? '#000' : '#fff'; g.fillRect(i, 0, 1, 512); g.fillRect(0, i, 512, 1); }
    g.globalAlpha = 0.25;
    g.strokeStyle = '#f3d98a'; g.lineWidth = 3; g.setLineDash([10, 10]);
    g.strokeRect(14, 14, 484, 484);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.feltMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(size, 0.4, size), [null, null, this.feltMat, null, null, null].map((m) => m || new THREE.MeshStandardMaterial({ color: 0x2a1408, roughness: 0.6 })));
    top.position.y = -0.2;
    top.receiveShadow = true;
    top.userData.own = true;
    this.root.add(top);
    // lacquered wooden rim
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x5a2a12, roughness: 0.35, metalness: 0.1 });
    for (const [x, z, w, d] of [[0, size / 2 + 0.6, size + 2.4, 1.2], [0, -size / 2 - 0.6, size + 2.4, 1.2], [size / 2 + 0.6, 0, 1.2, size], [-size / 2 - 0.6, 0, 1.2, size]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, d), rimMat);
      m.position.set(x, 0.05, z);
      m.castShadow = true; m.receiveShadow = true; m.userData.own = true;
      this.root.add(m);
    }
    // gold trim on the rim
    const trim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 4), new THREE.MeshStandardMaterial({ color: 0xd8b04e, metalness: 0.8, roughness: 0.3 }));
    trim.userData.own = true;
    void trim;
    // centre plate with the prevailing wind
    this.center = document.createElement('canvas');
    this.center.width = this.center.height = 256;
    this.centerTex = new THREE.CanvasTexture(this.center);
    this.centerTex.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 4.2), [
      new THREE.MeshStandardMaterial({ color: 0x1b0f08 }), new THREE.MeshStandardMaterial({ color: 0x1b0f08 }),
      new THREE.MeshStandardMaterial({ map: this.centerTex, roughness: 0.5, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ color: 0x1b0f08 }), new THREE.MeshStandardMaterial({ color: 0x1b0f08 }), new THREE.MeshStandardMaterial({ color: 0x1b0f08 }),
    ]);
    plate.position.y = 0.06;
    plate.receiveShadow = true;
    plate.userData.own = true;
    this.root.add(plate);
    this.centerKey = '';
  }

  drawCenter() {
    const eng = this.ctl.engine;
    const key = `${eng.round}|${this.ctl.centerLabel()}|${eng.turn}|${eng.dealer}`;
    if (key === this.centerKey) return;
    this.centerKey = key;
    const g = this.center.getContext('2d');
    g.clearRect(0, 0, 256, 256);
    const gr = g.createLinearGradient(0, 0, 256, 256);
    gr.addColorStop(0, '#3a1d0e'); gr.addColorStop(1, '#170a04');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#d8b04e'; g.lineWidth = 6; g.strokeRect(10, 10, 236, 236);
    g.fillStyle = '#f3d98a';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = "700 120px 'MM Serif', serif";
    g.fillText(WIND_CHARS[eng.round % 4], 128, 112);
    g.font = '600 26px system-ui, sans-serif';
    g.fillStyle = '#fff4d6';
    g.fillText(this.ctl.centerLabel(), 128, 210);
    // seat winds around the edge, rotated for each seat
    const pos = positionsFor(eng.n);
    for (let s = 0; s < eng.n; s++) {
      g.save();
      g.translate(128, 128);
      g.rotate((-pos[s] * Math.PI) / 2);
      g.fillStyle = s === eng.dealer ? '#ff5a4a' : eng.turn === s ? '#ffd36b' : '#c9b48a';
      g.font = "700 30px 'MM Serif', serif";
      g.fillText(WIND_CHARS[eng.seatWind(s) - 27], 0, 106);
      g.restore();
    }
    this.centerTex.needsUpdate = true;
  }

  setTileset(id) {
    this.ctl.tileset = id;
    this.kit.retile(this.root, id);
  }

  setFelt(f) {
    // rebuild the table top texture
    const old = this.root.children.slice();
    for (const o of old) if (o.userData.own) { this.root.remove(o); }
    this.buildTable(f);
  }

  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    this.W = Math.max(100, r.width); this.H = Math.max(100, r.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.canvas.style.width = this.W + 'px'; this.canvas.style.height = this.H + 'px';
    this.camera.aspect = this.W / this.H;
    // fit the table: further back on narrow screens
    const portrait = this.W / this.H < 0.85;
    const fitW = 15.5 / Math.max(0.45, this.camera.aspect);
    const dist = Math.max(30, fitW * 1.9);
    this.camera.fov = portrait ? 46 : 36;
    this.camera.position.set(0, dist * 0.92, dist * 0.62 + 4);
    this.camera.lookAt(0, 0, portrait ? 2.5 : 1.8);
    this.camera.updateProjectionMatrix();
    this.sync(true);
  }

  sync(snap = false) {
    const eng = this.ctl.engine;
    if (!eng || !eng.wall) return;
    const view = this.ctl.viewOptions();
    const { G, tiles, rack } = layoutTable(eng, view);
    this.G = G;
    this.targets = tiles;
    // the human's hand stands at the front edge, angled towards the camera
    const n = rack.length;
    const drawnId = eng.turn === view.humanSeat && eng.drawn ? eng.drawn.id : null;
    const sc = Math.min(1.35, 21 / Math.max(14, n + 1));
    let x = (-(n + (drawnId !== null ? 0.4 : 0)) * sc) / 2 + sc / 2;
    for (const r of rack) {
      if (r.tile.id === drawnId) x += 0.4 * sc;
      this.targets.set(r.tile.id, { x, z: G.handR + 0.9, y: 0, rot: 0, pose: 'rack', faceUp: true, area: 'rack', scale: sc, index: r.index });
      x += sc;
    }
    for (const [id, t] of this.targets) {
      let rec = this.tiles.get(id);
      const tile = this.ctl.tileById(id);
      if (!tile) continue;
      if (!rec || rec.kind !== tile.kind) {
        if (rec) this.root.remove(rec.obj);
        const obj = this.kit.makeTile(tile.kind, t.faceUp);
        obj.userData.id = id;
        obj.rotation.order = 'YXZ';
        this.root.add(obj);
        rec = { obj, kind: tile.kind, st: null };
        this.tiles.set(id, rec);
      }
      if (!rec.st || snap) {
        rec.st = { x: t.x, z: t.z, y: t.y, rot: t.rot, tilt: this.tiltOf(t), flip: t.faceUp ? 1 : 0, scale: t.scale || 1, lift: 0 };
      }
    }
    for (const [id, rec] of [...this.tiles]) {
      if (!this.targets.has(id)) { this.root.remove(rec.obj); this.tiles.delete(id); }
    }
  }

  tiltOf(t) {
    if (t.pose === 'stand') return Math.PI / 2;
    if (t.pose === 'rack') return Math.PI / 2 - 0.42;
    return 0;
  }

  onPointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const objs = [];
    for (const [id, rec] of this.tiles) if (this.targets.get(id)?.area === 'rack') objs.push(rec.obj);
    const hits = this.ray.intersectObjects(objs, true);
    let id = null;
    if (hits.length) { let o = hits[0].object; while (o && o.userData.id === undefined) o = o.parent; if (o) id = o.userData.id; }
    this.hover = id;
    this.canvas.style.cursor = id !== null && this.ctl.canPickTile(id) ? 'pointer' : 'default';
    if (e.type === 'pointerdown' && id !== null) this.ctl.pickTile(id, e.pointerType);
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const eng = this.ctl.engine;
    if (!eng || !eng.wall) { this.renderer.render(this.scene, this.camera); return; }
    this.drawCenter();
    const reduced = settings.reducedMotion();
    const speed = Number(settings.get('animSpeed')) || 1;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 8 * speed);
    const pulse = 0.5 + 0.5 * Math.sin(now / 170);
    for (const [id, rec] of this.tiles) {
      const t = this.targets.get(id);
      if (!t || !rec.st) continue;
      const st = rec.st;
      const dist = Math.hypot(t.x - st.x, t.z - st.z);
      st.x += (t.x - st.x) * k;
      st.z += (t.z - st.z) * k;
      st.y += (t.y - st.y) * k;
      st.scale += ((t.scale || 1) - st.scale) * k;
      st.tilt += (this.tiltOf(t) - st.tilt) * k;
      let dr = t.rot - st.rot;
      if (dr > 2) dr -= 4; else if (dr < -2) dr += 4;
      st.rot += dr * k;
      const wantFlip = t.faceUp ? 1 : 0;
      st.flip += (wantFlip - st.flip) * Math.min(1, k * 1.3);
      const sel = this.ctl.selected === id;
      const hov = this.hover === id && this.ctl.canPickTile(id);
      const liftT = t.area === 'rack' ? (sel ? 0.55 : hov ? 0.22 : 0) : 0;
      st.lift += (liftT - st.lift) * Math.min(1, k * 1.5);
      const o = rec.obj;
      // tiles in flight arc over the table
      const arc = Math.min(1.5, dist * 0.25);
      const standLift = st.tilt > 0.3 ? (TILE_H / 2) * Math.sin(st.tilt) * st.scale : 0;
      o.position.set(st.x, st.y + arc + st.lift + standLift, st.z);
      o.scale.setScalar(st.scale);
      // flipping: roll around the tile's long axis
      const flipAngle = (1 - st.flip) * Math.PI;
      o.rotation.set(st.tilt, (st.rot * Math.PI) / 2, flipAngle);
      if (o.userData.faceUp !== (st.flip >= 0.5 || t.pose === 'stand')) this.kit.setFaceUp(o, st.flip >= 0.5 || t.pose === 'stand');
      // a face-down tile shows its back on top (the back texture); undo the roll
      if (st.flip < 0.5) o.rotation.z = flipAngle - Math.PI;
      const hl = this.ctl.highlightFor(id, t) || (sel ? 'sel' : null);
      const face = o.userData.face;
      if (face && face.material && face.material.emissive) {
        // per-tile tint for highlights without touching shared materials
        if (hl) {
          if (!o.userData.glow) {
            o.userData.glow = new THREE.Mesh(this.kit.faceGeo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.3, depthWrite: false }));
            o.userData.glow.position.y = TILE_T + 0.01;
            o.add(o.userData.glow);
          }
          const col = hl === 'last' ? 0xff7a50 : hl === 'hint' ? 0x78dcff : hl === 'riichi' ? 0xff78a0 : 0xffd36b;
          o.userData.glow.material.color.setHex(col);
          o.userData.glow.material.opacity = 0.15 + 0.25 * pulse;
          o.userData.glow.visible = true;
        } else if (o.userData.glow) o.userData.glow.visible = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** CSS px of a table point (y = 0) */
  screenOf(x, z) {
    const v = new THREE.Vector3(x, 0, z).project(this.camera);
    return [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H];
  }

  tableRect() {
    const G = this.G || { extent: 13 };
    const a = this.screenOf(-G.extent, -G.extent), b = this.screenOf(G.extent, G.extent);
    const c = this.screenOf(0, G.handR + 0.9);
    return { left: Math.min(a[0], b[0]), top: a[1], right: Math.max(a[0], b[0]), bottom: b[1], rackTop: c[1] - 60 };
  }
}

export { TH, toWorld };
