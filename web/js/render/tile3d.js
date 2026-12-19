// 3D tiles for three.js, shared by the solitaire and table views.
//
// A tile lies flat with its face up (+Y). It is TILE_W wide (x), TILE_H
// deep (z) and TILE_T thick (y), and is built like a real tile: a bevelled
// body of two coloured layers (face material on top, the set's back colour
// below) with the painted face as a texture on top. Its origin is the
// centre of the bottom.

import * as THREE from '../../vendor/three.module.min.js';
import { getFace, getBack } from '../tiles/faces.js';
import { getTileset } from '../tiles/tilesets.js';

export { THREE };
export const TILE_W = 1;
export const TILE_H = 4 / 3;
export const TILE_T = 0.72;

function roundedShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function layerGeometry(thickness, bevel) {
  const shape = roundedShape(TILE_W - bevel * 2, TILE_H - bevel * 2, 0.1);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, thickness - bevel * 2), bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
  });
  // extrude goes along +z; lay it flat so thickness is +y
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * A kit builds tiles of one tile set and shares geometry, materials and
 * textures between them. Call dispose() when the view goes away.
 */
export class TileKit {
  constructor(setId, opts = {}) {
    this.texPx = opts.texPx || 384;
    this.anisotropy = opts.anisotropy || 4;
    this.indices = !!opts.indices;
    this.faceGeo = new THREE.PlaneGeometry(TILE_W * 0.9, TILE_H * 0.92);
    this.faceGeo.rotateX(-Math.PI / 2);
    this.textures = new Map();
    this.faceMats = new Map();
    this.setTileset(setId);
  }

  setTileset(setId) {
    this.disposeMaterials();
    this.setId = setId;
    const set = getTileset(setId);
    const layers = set.body;
    const total = layers.reduce((a, l) => a + l.t, 0);
    this.layerGeos = [];
    this.layerMats = [];
    let y = 0;
    // bottom layer first (the back colour), then up to the face layer
    for (let i = layers.length - 1; i >= 0; i--) {
      const t = (layers[i].t / total) * TILE_T;
      const g = layerGeometry(t, Math.min(0.06, t * 0.3));
      g.translate(0, y, 0);
      y += t;
      this.layerGeos.push(g);
      this.layerMats.push(new THREE.MeshStandardMaterial({
        color: new THREE.Color(layers[i].color), roughness: i === 0 ? 0.35 : 0.45, metalness: set.id === 'ebony' && i > 0 ? 0.35 : 0.02,
      }));
    }
    this.backMat = new THREE.MeshStandardMaterial({ map: this.texture('BACK'), roughness: 0.4 });
    this.highlightMat = null;
  }

  texture(kind) {
    const key = kind + (this.indices ? '|i' : '');
    let t = this.textures.get(key);
    if (t) return t;
    const canvas = kind === 'BACK' ? getBack(this.setId, this.texPx) : getFace(this.setId, kind, this.texPx, { indices: this.indices });
    // getFace caches the canvas; copy it so the texture owns its pixels
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    c.getContext('2d').drawImage(canvas, 0, 0);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.anisotropy;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    this.textures.set(key, t);
    return t;
  }

  faceMaterial(kind) {
    let m = this.faceMats.get(kind);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({
      map: this.texture(kind), roughness: 0.32, metalness: 0.0, transparent: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.faceMats.set(kind, m);
    return m;
  }

  /**
   * A new tile group. userData.kind is set; the face mesh is
   * userData.face (its material can be swapped for highlighting).
   * faceUp=false shows the back on top (face-down tiles).
   */
  makeTile(kind, faceUp = true) {
    const g = new THREE.Group();
    for (let i = 0; i < this.layerGeos.length; i++) {
      const m = new THREE.Mesh(this.layerGeos[i], this.layerMats[i]);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    }
    const face = new THREE.Mesh(this.faceGeo, faceUp ? this.faceMaterial(kind) : this.backMat);
    face.position.y = TILE_T + 0.002;
    face.receiveShadow = true;
    g.add(face);
    g.userData = { kind, face, faceUp };
    return g;
  }

  /** Turn a tile face up or down. */
  setFaceUp(tile, up) {
    tile.userData.faceUp = up;
    tile.userData.face.material = up ? this.faceMaterial(tile.userData.kind) : this.backMat;
  }

  /** Rebuild every tile of a scene graph for a new tile set. */
  retile(root, setId) {
    this.setTileset(setId);
    root.traverse((o) => {
      if (o.userData && o.userData.face && o.userData.kind) {
        let li = 0;
        for (const ch of o.children) {
          if (ch !== o.userData.face) { ch.geometry = this.layerGeos[li]; ch.material = this.layerMats[li]; li++; }
        }
        this.setFaceUp(o, o.userData.faceUp);
      }
    });
  }

  disposeMaterials() {
    for (const t of this.textures.values()) t.dispose();
    for (const m of this.faceMats.values()) m.dispose();
    this.textures.clear(); this.faceMats.clear();
    if (this.layerGeos) for (const g of this.layerGeos) g.dispose();
    if (this.layerMats) for (const m of this.layerMats) m.dispose();
    if (this.backMat) this.backMat.dispose();
  }

  dispose() {
    this.disposeMaterials();
    this.faceGeo.dispose();
  }
}

/** A renderer configured the same way for every 3D view. */
export function createRenderer(canvas, opts = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', ...opts });
  r.setClearColor(0x000000, 0);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

/** Warm three-point lighting with a shadow casting key light. */
export function addLights(scene, opts = {}) {
  const { warm = 0xfff1dc, size = 20 } = opts;
  const hemi = new THREE.HemisphereLight(0xfff6e8, 0x2a1d14, 0.9);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(warm, 2.2);
  key.position.set(-6, 14, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -size; key.shadow.camera.right = size;
  key.shadow.camera.top = size; key.shadow.camera.bottom = -size;
  key.shadow.camera.near = 1; key.shadow.camera.far = 60;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfd6ff, 0.5);
  fill.position.set(8, 6, -4);
  scene.add(fill);
  return { hemi, key, fill };
}

/** Webgl available? */
export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) { return false; }
}
