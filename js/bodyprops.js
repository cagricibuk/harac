// Üçüncü şahıs gövdesinde elde tutulan eşyalar: pala, tabanca, harita, pusula, kova, tahta.
// Hem uzak oyuncuların avatarında hem de kendi gövdende (3. şahıs / emote kamerasında) görünür.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

// her eşya: hangi el, boy (metre), el kemiğine göre konum/dönüş
export const PROP_DEFS = {
  // el kemiği: +y parmak yönü, -x ileri (yumruğun tuttuğu eksen)
  sword: { model: 'Weapon_Cutlass', hand: 'R', size: 0.95, pos: V(0.02, 0.05, 0), rot: E(0, 0, Math.PI / 2) },
  pistol: { model: 'Weapon_Pistol', hand: 'R', size: 0.42, pos: V(-0.05, 0.06, 0), rot: E(0, Math.PI, 0) },
  map: { model: 'map', hand: 'R', size: 0.42, pos: V(-0.12, 0.1, 0.05), rot: E(0, Math.PI / 2, Math.PI / 2) },
  compass: { model: 'compass', hand: 'R', size: 0.22, pos: V(0, 0.07, 0.04), rot: E(0, 0, Math.PI / 2) },
  bucket: { model: 'Prop_Bucket', hand: 'R', size: 0.45, pos: V(0, -0.42, 0.05), rot: E(0, 0, 0), upright: true },
  axe: { model: 'Weapon_Axe', hand: 'R', size: 0.8, pos: V(0.02, 0.05, 0), rot: E(0, 0, Math.PI / 2) },
  rifle: { model: 'Weapon_Rifle', hand: 'R', size: 1.1, pos: V(-0.05, 0.06, 0), rot: E(0, Math.PI, 0) },
  shotgun: { model: 'Weapon_DoubleShotgun', hand: 'R', size: 0.75, pos: V(-0.05, 0.06, 0), rot: E(0, Math.PI, 0) },
  bomb: { model: 'Prop_Bomb', hand: 'R', size: 0.26, pos: V(0, 0.08, 0.03), rot: E(0, 0, 0) },
  rum: { model: 'Prop_Bottle_1', hand: 'R', size: 0.28, pos: V(0, 0.06, 0.03), rot: E(0, 0, 0) },
  plank: { model: 'UI_Wood', hand: 'R', size: 0.7, pos: V(-0.1, 0.06, 0), rot: E(0, 0, Math.PI / 2) },
};
export const TOOL_CODES = ['sword', 'pistol', 'map', 'compass', 'hands', 'axe', 'rifle', 'shotgun', 'bomb', 'rum'];
export const HELD_CODES = [null, 'bucket', 'plank', 'loot'];

const findBone = (root, name) => { let b = null; root.traverse((o) => { if (!b && o.isBone && o.name.replace(/[.\s]/g, '') === name) b = o; }); return b; };

function scrollMesh() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d'); g.fillStyle = '#ead6a6'; g.fillRect(0, 0, 64, 48);
  g.strokeStyle = '#8a6a3a'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(8, 10 + i * 7); g.lineTo(40 + Math.random() * 16, 10 + i * 7); g.stroke(); }
  g.strokeStyle = '#c0261d'; g.lineWidth = 3; g.beginPath(); g.moveTo(44, 30); g.lineTo(54, 40); g.moveTo(54, 30); g.lineTo(44, 40); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const grp = new THREE.Group();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.75), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 1 }));
  grp.add(m);
  return grp;
}
function compassMesh() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 16), new THREE.MeshStandardMaterial({ color: '#c99a3e', metalness: 0.6, roughness: 0.35 }));
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: '#f2e6c8' }));
  f.rotation.x = -Math.PI / 2; f.position.y = 0.105;
  g.add(b, f);
  return g;
}

export class BodyProps {
  constructor(body, A) {
    this.body = body;
    this.hands = { R: findBone(body, 'Middle1R') || findBone(body, 'LowerArmR'), L: findBone(body, 'Middle1L') || findBone(body, 'LowerArmL') };
    this.props = {};
    for (const [k, d] of Object.entries(PROP_DEFS)) {
      let o;
      if (d.model === 'map') o = scrollMesh();
      else if (d.model === 'compass') o = compassMesh();
      else if (A.models[d.model]) o = A.clone(d.model);
      else continue;
      // boyu normalize et
      const box = new THREE.Box3().setFromObject(o), s = box.getSize(V());
      const k0 = d.size / Math.max(s.x, s.y, s.z, 1e-3);
      const inner = new THREE.Group(); inner.add(o); o.scale.multiplyScalar(k0);
      const holder = new THREE.Group(); holder.add(inner);
      holder.userData = { d, inner };
      holder.visible = false;
      o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
      body.parent ? body.parent.add(holder) : null;
      this.props[k] = holder;
    }
    this.cur = null;
  }
  // gösterilecek eşya: elde tutulan (kova/tahta) önceliklidir, ganimet varken silah gizli
  set(tool, held, visible = true) {
    const want = !visible ? null : held === 'bucket' || held === 'plank' ? held : held === 'loot' ? null : tool === 'hands' ? null : tool;
    if (want === this.cur) return;
    if (this.cur && this.props[this.cur]) this.props[this.cur].visible = false;
    this.cur = want;
  }
  // her kare: eşyayı el kemiğinin dünya konum/dönüşüne taşı (gövdenin ebeveyni uzayında)
  update() {
    const p = this.cur && this.props[this.cur];
    if (!p) return;
    const par = this.body.parent; if (!par) return;
    if (p.parent !== par) par.add(p);
    const d = p.userData.d, bone = this.hands[d.hand]; if (!bone) return;
    bone.updateWorldMatrix(true, false);
    const wp = bone.getWorldPosition(_p), wq = bone.getWorldQuaternion(_q);
    // ebeveyn uzayına çevir
    par.updateWorldMatrix(true, false);
    _inv.copy(par.matrixWorld).invert();
    p.position.copy(wp).applyMatrix4(_inv);
    _pq.copy(par.getWorldQuaternion(_pq2)).invert();
    if (d.upright) p.quaternion.copy(_pq).multiply(this.body.getWorldQuaternion(_q)); // kova dik asılı
    else p.quaternion.copy(_pq).multiply(wq).multiply(d.rot);
    p.userData.inner.position.copy(d.pos);
    p.visible = true;
  }
  dispose() { for (const p of Object.values(this.props)) p.removeFromParent(); }
}
const _p = V(), _q = new THREE.Quaternion(), _inv = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pq2 = new THREE.Quaternion();
