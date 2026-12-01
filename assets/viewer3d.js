// 3D model viewer: STL / GLB loading, orbit + standard views, tap-to-measure with snapping.
// All world units are INCHES (models are scaled on load according to their export units).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const UNIT_SCALE = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54, m: 39.3700787 };

const VIEWS = {
  iso: new THREE.Vector3(1, 0.75, 1.15),
  front: new THREE.Vector3(0, 0, 1),
  back: new THREE.Vector3(0, 0, -1),
  right: new THREE.Vector3(1, 0, 0),
  left: new THREE.Vector3(-1, 0, 0),
  top: new THREE.Vector3(0, 1, 0.0005),
  bottom: new THREE.Vector3(0, -1, 0.0005),
};

const SVGNS = 'http://www.w3.org/2000/svg';
const CORNER_PX = 22;   // snap to a corner when tap is this close (CSS px)
const EDGE_PX = 16;     // otherwise snap onto an edge line

export class ModelViewer {
  constructor(host, { format = d => d.toFixed(3), onMeasureChange = () => {} } = {}) {
    this.host = host;
    this.format = format;
    this.onMeasureChange = onMeasureChange;
    this.measuring = false;
    this.measures = [];       // { a: Vector3, b: Vector3 }
    this.pending = null;      // first point of an unfinished measurement
    this.hover = null;
    this.meshes = [];
    this.edgeSegs = [];       // flat array of world-space Vector3 pairs
    this.corners = [];        // unique world-space feature corners

    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    host.appendChild(r.domElement);
    r.domElement.className = 'mv-canvas';

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 1e5);
    this.scene.add(this.camera);
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(3, 4, 2);
    const tgt = new THREE.Object3D(); tgt.position.set(0, 0, -10);
    this.camera.add(key, tgt); key.target = tgt;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 0.6));

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.15;
    this.controls.screenSpacePanning = true;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.material = new THREE.MeshStandardMaterial({ color: 0xb4bac2, metalness: 0.55, roughness: 0.42, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.edgeMaterial = new THREE.LineBasicMaterial({ color: 0x1b1f24, transparent: true, opacity: 0.75 });

    // Overlay for measurement graphics (crisp at any zoom, fat enough to see on a phone)
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'mv-overlay');
    host.appendChild(this.svg);
    this.labels = document.createElement('div');
    this.labels.className = 'mv-labels';
    host.appendChild(this.labels);

    this.raycaster = new THREE.Raycaster();
    this._bindPointer();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.tween = null;
    r.setAnimationLoop(() => this._tick());
  }

  // ---------- loading ----------
  async load(source, { name = '', modelUnits = 'in', upAxis = 'y' } = {}) {
    const buf = typeof source === 'string' ? await fetchBuffer(source) : source;
    const ext = (name || (typeof source === 'string' ? source : '')).split('?')[0].split('.').pop().toLowerCase();
    this.clearModel();
    let obj;
    if (ext === 'stl') {
      const geo = new STLLoader().parse(buf);
      obj = new THREE.Mesh(geo, this.material);
    } else if (ext === 'glb' || ext === 'gltf') {
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      obj = gltf.scene;
      obj.traverse(o => { if (o.isMesh && o.material) { o.material.side = THREE.DoubleSide; o.material.polygonOffset = true; o.material.polygonOffsetFactor = 1; o.material.polygonOffsetUnits = 1; } });
    } else {
      throw new Error(`Can't open .${ext} files. Export the model from SOLIDWORKS as STL or GLB.`);
    }
    const holder = new THREE.Group();
    holder.add(obj);
    if (upAxis === 'z') holder.rotation.x = -Math.PI / 2;
    holder.scale.setScalar(UNIT_SCALE[modelUnits] || 1);
    this.root.add(holder);
    this.root.updateMatrixWorld(true);

    // recenter on the origin so views orbit around the part
    const box = new THREE.Box3().setFromObject(this.root);
    const c = box.getCenter(new THREE.Vector3());
    holder.position.sub(c);
    this.root.updateMatrixWorld(true);

    let tris = 0;
    const cornerKeys = new Map();
    this.root.traverse(o => {
      if (!o.isMesh) return;
      this.meshes.push(o);
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      const eg = new THREE.EdgesGeometry(g, 28);
      o.add(new THREE.LineSegments(eg, this.edgeMaterial));
      const p = eg.attributes.position;
      const q = (v) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
      for (let i = 0; i < p.count; i += 2) {
        const a = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
        const b = new THREE.Vector3().fromBufferAttribute(p, i + 1).applyMatrix4(o.matrixWorld);
        this.edgeSegs.push(a, b);
        for (const v of [a, b]) { const k = q(v); cornerKeys.set(k, (cornerKeys.get(k) || 0) + 1); if (cornerKeys.get(k) === 1) this.corners.push(v); }
      }
    });
    this.box = new THREE.Box3().setFromObject(this.root);
    this.setView('iso', false);
    this.clearMeasures();
    const s = this.box.getSize(new THREE.Vector3());
    return { size: { x: s.x, y: s.y, z: s.z }, triangles: Math.round(tris) };
  }

  clearModel() {
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.root.clear();
    this.meshes = []; this.edgeSegs = []; this.corners = []; this.box = null;
  }

  // ---------- camera ----------
  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  }

  setView(name = 'iso', animate = true) {
    if (!this.box) return;
    const dir = (VIEWS[name] || VIEWS.iso).clone().normalize();
    const r = this.box.getBoundingSphere(new THREE.Sphere()).radius || 1;
    const vf = THREE.MathUtils.degToRad(this.camera.fov);
    const hf = 2 * Math.atan(Math.tan(vf / 2) * this.camera.aspect);
    const dist = r / Math.sin(Math.min(vf, hf) / 2) * 1.04;
    const to = dir.multiplyScalar(dist);
    this.camera.near = dist / 200; this.camera.far = dist * 20; this.camera.updateProjectionMatrix();
    this.controls.minDistance = r * 0.05; this.controls.maxDistance = dist * 6;
    if (animate) {
      this.tween = { from: this.camera.position.clone(), fromT: this.controls.target.clone(), to, toT: new THREE.Vector3(), t0: performance.now(), dur: 420 };
    } else {
      this.camera.position.copy(to); this.controls.target.set(0, 0, 0); this.controls.update();
    }
  }

  _tick() {
    if (this.tween) {
      const tw = this.tween, k = Math.min(1, (performance.now() - tw.t0) / tw.dur), e = 1 - (1 - k) ** 3;
      // swing around the target instead of cutting through the model
      const a = tw.from.clone().sub(tw.fromT), b = tw.to.clone().sub(tw.toT);
      const len = THREE.MathUtils.lerp(a.length(), b.length(), e);
      const dir = a.normalize().lerp(b.normalize(), e).normalize();
      this.controls.target.lerpVectors(tw.fromT, tw.toT, e);
      this.camera.position.copy(this.controls.target).addScaledVector(dir, len);
      if (k >= 1) this.tween = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this._drawOverlay();
  }

  // ---------- measuring ----------
  setMeasuring(on) {
    this.measuring = on;
    this.host.classList.toggle('is-measuring', on);
    if (!on) { this.pending = null; this.hover = null; this._emit(); }
  }

  clearMeasures() { this.measures = []; this.pending = null; this.hover = null; this._emit(); }

  undo() {
    if (this.pending) this.pending = null; else this.measures.pop();
    this._emit();
  }

  _emit() {
    const last = this.measures[this.measures.length - 1];
    this.onMeasureChange({
      measuring: this.measuring,
      waitingFor: this.pending ? 2 : 1,
      count: this.measures.length,
      last: last ? measureInfo(last) : null,
    });
  }

  _bindPointer() {
    const el = this.renderer.domElement;
    const active = new Map();
    let down = null;
    el.addEventListener('pointerdown', e => {
      active.set(e.pointerId, e);
      down = active.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), multi: false } : (down && { ...down, multi: true });
      this.tween = null;
    });
    const up = e => {
      active.delete(e.pointerId);
      if (!down || down.multi || active.size) { if (!active.size) down = null; return; }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 600;
      down = null;
      if (this.measuring && moved < 8 && quick && e.type === 'pointerup') this._tap(e);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointermove', e => {
      if (!this.measuring || e.pointerType !== 'mouse' || active.size) { if (this.hover && !active.size) { this.hover = null; } return; }
      this.hover = this._pick(e);
    });
    el.addEventListener('pointerleave', () => { this.hover = null; });
  }

  _tap(e) {
    const hit = this._pick(e);
    if (!hit) return;
    if (!this.pending) { this.pending = hit; }
    else { this.measures.push({ a: this.pending.p, b: hit.p }); this.pending = null; }
    if (navigator.vibrate) try { navigator.vibrate(12); } catch { /* ignore */ }
    this._emit();
  }

  _toScreen(v) {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, behind: p.z > 1 };
  }

  _visible(v, ray) {
    const d = v.distanceTo(this.camera.position);
    const dir = v.clone().sub(this.camera.position).normalize();
    this.raycaster.set(this.camera.position, dir);
    const h = this.raycaster.intersectObjects(this.meshes, false)[0];
    return !h || h.distance >= d - Math.max(0.002, d * 0.002);
  }

  // Returns { p: Vector3 (inches), kind: 'corner'|'edge'|'face' } for a pointer event, or null.
  _pick(e) {
    if (!this.meshes.length) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const ndc = new THREE.Vector2(sx / rect.width * 2 - 1, -(sy / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const ray = this.raycaster.ray.clone();
    const hit = this.raycaster.intersectObjects(this.meshes, false)[0];

    // 1. corners
    const near = [];
    for (const v of this.corners) {
      const s = this._toScreen(v);
      if (s.behind) continue;
      const d = Math.hypot(s.x - sx, s.y - sy);
      if (d < CORNER_PX) near.push([d, v]);
    }
    near.sort((a, b) => a[0] - b[0]);
    // Corners within a few px of the closest one are effectively "the same spot" on screen
    // (e.g. outer and inner wall of a tube). Prefer the one nearest the viewer — the outside.
    if (near.length) {
      const cam = this.camera.position;
      const cluster = near.filter(n => n[0] <= near[0][0] + 6).sort((a, b) => a[1].distanceTo(cam) - b[1].distanceTo(cam));
      const rest = near.filter(n => !cluster.includes(n));
      for (const [, v] of [...cluster, ...rest].slice(0, 8)) if (this._visible(v)) return { p: v.clone(), kind: 'corner' };
    }

    // 2. edges
    let best = null;
    const onRay = new THREE.Vector3(), onSeg = new THREE.Vector3();
    for (let i = 0; i < this.edgeSegs.length; i += 2) {
      ray.distanceSqToSegment(this.edgeSegs[i], this.edgeSegs[i + 1], onRay, onSeg);
      const s = this._toScreen(onSeg);
      if (s.behind) continue;
      const d = Math.hypot(s.x - sx, s.y - sy);
      if (d < EDGE_PX && (!best || d < best.d)) best = { d, p: onSeg.clone() };
    }
    if (best && this._visible(best.p)) return { p: best.p, kind: 'edge' };

    // 3. surface
    return hit ? { p: hit.point.clone(), kind: 'face' } : null;
  }

  _drawOverlay() {
    const parts = [];
    const lab = [];
    const dot = (v, cls) => { const s = this._toScreen(v); return s.behind ? '' : `<circle class="${cls}" cx="${s.x}" cy="${s.y}" r="6"/>`; };
    this.measures.forEach((m, i) => {
      const a = this._toScreen(m.a), b = this._toScreen(m.b);
      if (a.behind || b.behind) return;
      const last = i === this.measures.length - 1;
      parts.push(`<line class="mv-line-bg" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/><line class="mv-line${last ? ' is-last' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`);
      parts.push(dot(m.a, 'mv-dot'), dot(m.b, 'mv-dot'));
      lab.push(`<div class="mv-label${last ? ' is-last' : ''}" style="transform:translate(${(a.x + b.x) / 2}px,${(a.y + b.y) / 2}px) translate(-50%,-50%)">${this.format(m.a.distanceTo(m.b))}</div>`);
    });
    if (this.pending) parts.push(dot(this.pending.p, 'mv-dot is-pending'));
    if (this.hover) {
      const s = this._toScreen(this.hover.p);
      if (!s.behind) parts.push(`<circle class="mv-hover is-${this.hover.kind}" cx="${s.x}" cy="${s.y}" r="${this.hover.kind === 'corner' ? 9 : 7}"/>`);
      if (this.pending && !s.behind) {
        const a = this._toScreen(this.pending.p);
        parts.push(`<line class="mv-line is-ghost" x1="${a.x}" y1="${a.y}" x2="${s.x}" y2="${s.y}"/>`);
      }
    }
    const svg = parts.join('');
    if (svg !== this._lastSvg) { this.svg.innerHTML = svg; this._lastSvg = svg; }
    const html = lab.join('');
    if (html !== this._lastLab) { this.labels.innerHTML = html; this._lastLab = html; }
  }

  redrawLabels() { this._lastLab = null; }

  getSize() { return this.box ? this.box.getSize(new THREE.Vector3()) : null; }
}

function measureInfo(m) {
  return {
    distance: m.a.distanceTo(m.b),
    dx: Math.abs(m.b.x - m.a.x), dy: Math.abs(m.b.y - m.a.y), dz: Math.abs(m.b.z - m.a.z),
  };
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Model file not found (${res.status}): ${url}`);
  return res.arrayBuffer();
}
