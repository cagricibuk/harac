// Eşyalar ve emotelar: Tab basılı → eşya çarkı, B basılı → emote çarkı.
// Elde tutulan harita (canlı harita dokusu) ve pusula (kuzeyi ve Mako'yu gösterir).
import * as THREE from 'three';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const TOOLS = [
  { id: 'sword', name: tr("Pala"), key: '1', icon: '⚔' },
  { id: 'pistol', name: tr("Tabanca"), key: '2', icon: '✹' },
  { id: 'map', name: tr("Harita"), key: '3', icon: '🗺' },
  { id: 'compass', name: tr("Pusula"), key: '4', icon: '🧭' },
  { id: 'hands', name: tr("Boş el"), key: '5', icon: '✋' },
];
export const EMOTES = [
  { id: 'Wave', name: tr("El salla"), icon: '👋' },
  { id: 'Yes', name: tr("Evet"), icon: '👍' },
  { id: 'No', name: tr("Hayır"), icon: '👎' },
  { id: 'Punch', name: tr("Meydan oku"), icon: '👊' },
  { id: 'Jump', name: tr("Sevin"), icon: '🎉' },
  { id: 'Duck', name: tr("Eğil"), icon: '🙇' },
  { id: 'Death', name: tr("Ölü taklidi"), icon: '💀' },
];

// ---- viewmodel modelleri ----
export function makeMapItem() {
  const cv = document.createElement('canvas'); cv.width = 760; cv.height = 560;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  const rodMat = new THREE.MeshStandardMaterial({ color: '#6b4523', roughness: 0.8 });
  for (const y of [0.175, -0.175]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 8), rodMat);
    rod.rotation.z = Math.PI / 2; rod.position.y = y; g.add(rod);
  }
  g.add(paper);
  g.userData = { canvas: cv, tex, t: 0 };
  return g;
}
export function makeCompassItem() {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: '#c99a3e', roughness: 0.35, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.03, 24), brass);
  g.add(body);
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#f2e6c8'; c.beginPath(); c.arc(64, 64, 62, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#6b4523'; c.lineWidth = 3; c.stroke();
  c.fillStyle = '#4a2f12'; c.font = 'bold 22px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  [[tr("K"), 0], [tr("D"), 90], [tr("G"), 180], [tr("B"), 270]].forEach(([l, a]) => { const r = (a - 90) * Math.PI / 180; c.fillText(l, 64 + Math.cos(r) * 46, 64 + Math.sin(r) * 46); });
  for (let i = 0; i < 16; i++) { const r = i * Math.PI / 8; c.beginPath(); c.moveTo(64 + Math.cos(r) * 56, 64 + Math.sin(r) * 56); c.lineTo(64 + Math.cos(r) * (i % 4 ? 52 : 48), 64 + Math.sin(r) * (i % 4 ? 52 : 48)); c.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.068, 24), new THREE.MeshBasicMaterial({ map: tex }));
  face.rotation.x = -Math.PI / 2; face.position.y = 0.0155;
  g.add(face);
  // kadran (dönen) ve iğneler
  const dial = new THREE.Group(); dial.position.y = 0.017; g.add(dial);
  face.removeFromParent(); face.position.y = 0; dial.add(face);
  const needle = new THREE.Group(); needle.position.y = 0.02; g.add(needle);
  const red = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.055, 4), new THREE.MeshBasicMaterial({ color: '#c0261d' }));
  red.rotation.x = -Math.PI / 2; red.position.z = -0.027; needle.add(red);
  const white = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.045, 4), new THREE.MeshBasicMaterial({ color: '#eeeeee' }));
  white.rotation.x = Math.PI / 2; white.position.z = 0.022; needle.add(white);
  const home = new THREE.Group(); home.position.y = 0.024; g.add(home);
  const gold = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.05, 4), new THREE.MeshBasicMaterial({ color: '#ffc94d' }));
  gold.rotation.x = -Math.PI / 2; gold.position.z = -0.024; home.add(gold);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.12 }));
  glass.rotation.x = -Math.PI / 2; glass.position.y = 0.03; g.add(glass);
  g.userData = { dial, needle, home };
  return g;
}

// ---- radyal çark ----
export class Wheel {
  constructor(game) {
    this.G = game; this.open = null; this.sel = -1; this.vec = V();
    const el = document.createElement('div'); el.id = 'wheel';
    el.innerHTML = '<div class="wtitle"></div><div class="wring"></div><div class="wname"></div>';
    document.getElementById('hud').append(el);
    this.el = el;
  }
  show(kind, list = null) {
    const items = list || (kind === 'tools' ? TOOLS : EMOTES);
    this.open = kind; this.items = items; this.sel = -1; this.vec.set(0, 0, 0);
    const ring = this.el.querySelector('.wring'); ring.innerHTML = '';
    items.forEach((it, i) => {
      const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
      const d = document.createElement('div'); d.className = 'wslot';
      d.style.left = `${50 + Math.cos(a) * 38}%`; d.style.top = `${50 + Math.sin(a) * 38}%`;
      d.innerHTML = `<span class="wi">${it.icon}</span><small${it.color ? ` style="color:${it.color}"` : ''}>${it.key ? it.key + ' · ' : ''}${it.name}</small>`;
      ring.append(d);
    });
    this.el.querySelector('.wtitle').textContent = kind === 'tools' ? tr("Eşyalar") : tr("Emotelar");
    this.el.querySelector('.wname').textContent = tr("fareyle seç, bırak");
    this.el.style.display = 'block';
    this.mark();
  }
  // fare hareketi seçimi yönlendirir (kamera dönmez)
  steer(mx, my) {
    if (!this.open) return;
    this.vec.x += mx; this.vec.y += my;
    const l = Math.hypot(this.vec.x, this.vec.y);
    if (l > 120) this.vec.multiplyScalar(120 / l);
    if (l > 25) {
      let a = Math.atan2(this.vec.y, this.vec.x) + Math.PI / 2;
      if (a < 0) a += Math.PI * 2;
      const n = this.items.length;
      this.sel = Math.round(a / (Math.PI * 2 / n)) % n;
    }
    this.mark();
  }
  mark() {
    this.el.querySelectorAll('.wslot').forEach((d, i) => d.classList.toggle('on', i === this.sel));
    if (this.sel >= 0) this.el.querySelector('.wname').textContent = this.items[this.sel].name;
  }
  close() {
    const kind = this.open, it = this.sel >= 0 ? this.items[this.sel] : null;
    this.open = null; this.el.style.display = 'none';
    return it ? { kind, it } : null;
  }
}

// ---- elde tutulan eşyaların her kare güncellenmesi ----
export function updateTools(G, dt) {
  const P = G.player, it = P.items;
  if (P.tool === 'map' && it.map && !P.held) {
    const u = it.map.userData; u.t -= dt;
    if (u.t <= 0) { u.t = 0.35; G.quest.drawMap(u.canvas, true); u.tex.needsUpdate = true; }
  }
  if (P.tool === 'compass' && it.compass && !P.held) {
    const u = it.compass.userData;
    // kamera uzayında pusula: kuzey (dünya -z) yönünü ve Mako'yu göster
    const cam = G.camera;
    const inv = cam.quaternion.clone().invert();
    const north = V(0, 0, -1).applyQuaternion(inv);
    const ang = (dir) => Math.atan2(-dir.x, -dir.z);
    u.needle.rotation.y = ang(north) - it.compass.rotation.y;
    u.dial.rotation.y = u.needle.rotation.y;
    const m = G.quest.mako.position.clone().sub(cam.position); m.y = 0;
    u.home.rotation.y = ang(m.normalize().applyQuaternion(inv)) - it.compass.rotation.y;
  }
}
