// Ambar (geminin alt katı): ambar kapağından merdivenle inilir.
// İçeride: tahta fıçısı, erzak fıçısı (can), harita masası, gülle yığını, fener. Su basınca ambar da dolar.
import * as THREE from 'three';
import { SHIP } from './ship.js';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const HOLD = { floor: -1.3, ceil: 0.8, x0: -4.6, x1: 5.6, z: 2.4, hatch: V(-0.77, 1.02, 0) };

export class Hold {
  constructor(game, A) {
    this.G = game; this.A = A;
    const S = game.ship, root = new THREE.Group();
    this.root = root; S.root.add(root);
    const { floor, ceil, x0, x1, z } = HOLD;
    const w = x1 - x0, h = ceil - floor, cx = (x0 + x1) / 2;
    // içten görülen oda (dışarıdan görünmez: BackSide)
    const wall = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.95, side: THREE.BackSide });
    const room = new THREE.Mesh(new THREE.BoxGeometry(w, h, z * 2), wall);
    room.position.set(cx, floor + h / 2, 0); room.receiveShadow = true;
    root.add(room);
    // tahta zemin şeritleri ve kirişler
    const plank = new THREE.MeshStandardMaterial({ color: '#8d6238', roughness: 0.9 });
    for (let i = 0; i < 9; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.03, z * 2 / 9 - 0.04), plank);
      p.position.set(cx, floor + 0.015, -z + (i + 0.5) * (z * 2 / 9)); p.receiveShadow = true; root.add(p);
    }
    const beam = new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.9 });
    for (let x = x0 + 1; x < x1; x += 2.2) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, z * 2), beam); b.position.set(x, ceil - 0.1, 0); root.add(b);
      for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), beam); c.position.set(x, floor + h / 2, s * (z - 0.1)); root.add(c); }
    }
    // merdiven
    const lad = new THREE.Group();
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, h + 0.3, 0.07), beam); r.position.set(0, h / 2, s * 0.28); lad.add(r); }
    for (let y = 0.3; y < h; y += 0.32) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.6), beam); r.position.set(0, y, 0); lad.add(r); }
    lad.position.set(HOLD.hatch.x + 0.45, floor, 0); lad.rotation.z = 0.25;
    root.add(lad);
    // fıçılar ve eşyalar
    const put = (name, x, y, zz, s = 1, ry = 0) => { const o = A.clone(name); o.scale.setScalar(s); o.position.set(x, y, zz); o.rotation.y = ry; root.add(o); return o; };
    this.plankSpot = V(4.6, floor, 1.55); this.foodSpot = V(4.6, floor, -1.55); this.tableSpot = V(2.0, floor, 0);
    put('Prop_Barrel', this.plankSpot.x, floor, this.plankSpot.z);
    put('UI_Wood', this.plankSpot.x, floor + 0.88, this.plankSpot.z, 1.1);
    put('Prop_Barrel', this.foodSpot.x, floor, this.foodSpot.z);
    put('UI_ChickenLeg', this.foodSpot.x, floor + 0.95, this.foodSpot.z, 0.9);
    for (let i = 0; i < 7; i++) put('Prop_CannonBall', -3.6 + (i % 3) * 0.36 + (i > 4 ? 0.18 : 0), floor + 0.18 + (i > 2 ? 0.3 : 0) + (i > 4 ? 0.3 : 0), 1.7 + ((i % 2) * 0.3), 0.9);
    put('Prop_Chest_Closed', -3.4, floor, -1.75, 0.6, 0.4);
    put('Prop_Barrel', -2.4, floor, -1.9, 0.9);
    // harita masası: üstünde canlı harita
    const table = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.1), beam); top.position.y = 0.85; table.add(top);
    for (const [a, b] of [[-0.65, -0.45], [0.65, -0.45], [-0.65, 0.45], [0.65, 0.45]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), beam); l.position.set(a, 0.42, b); table.add(l); }
    this.mapCv = document.createElement('canvas'); this.mapCv.width = 760; this.mapCv.height = 560;
    this.mapTex = new THREE.CanvasTexture(this.mapCv); this.mapTex.colorSpace = THREE.SRGBColorSpace;
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.96), new THREE.MeshBasicMaterial({ map: this.mapTex }));
    paper.rotation.x = -Math.PI / 2; paper.rotation.z = Math.PI / 2; paper.position.y = 0.895; table.add(paper);
    table.position.copy(this.tableSpot); root.add(table);
    // fener
    this.lamp = new THREE.PointLight('#ffb35c', 6, 11, 1.6);
    this.lamp.position.set(1.0, ceil - 0.45, 0); root.add(this.lamp);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
    glow.position.copy(this.lamp.position); root.add(glow);
    // su
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(w, z * 2), new THREE.MeshStandardMaterial({ color: '#2a9fb5', transparent: true, opacity: 0.78, roughness: 0.15 }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.set(cx, floor, 0); this.water.visible = false;
    root.add(this.water);
    // çarpışma: zemin, duvarlar, tavan gemi çarpışma geometrisine eklenir
    const col = new THREE.BoxGeometry(w, h, z * 2); col.translate(cx, floor + h / 2, 0);
    S.addCollider(col);
    this.mapT = 0; this.eatCool = 0;
  }
  inside(p) { return p.y < HOLD.ceil && p.x > HOLD.x0 - 0.3 && p.x < HOLD.x1 + 0.3 && Math.abs(p.z) < HOLD.z + 0.3; }
  interactables() {
    const G = this.G, P = G.player, list = [];
    if (P.mode !== 'ship' || P.locked) return list;
    const inHold = this.inside(P.p);
    if (!inHold) {
      list.push({ id: 'hatch', local: HOLD.hatch.clone().add(V(0, 0.1, 0)), r: 0.8, text: tr("<b>[E]</b> Ambara in"), press: () => this.go(true) });
      return list;
    }
    list.push({ id: 'ladder', local: V(HOLD.hatch.x + 0.45, HOLD.floor + 1.2, 0), r: 0.7, text: tr("<b>[E]</b> Güverteye çık"), press: () => this.go(false) });
    if (!P.held) list.push({ id: 'hplank', local: this.plankSpot.clone().add(V(0, 0.9, 0)), r: 0.55, text: tr("<b>[E]</b> Tahta al"), press: () => { P.held = 'plank'; P.activity = { kind: 'grab', t: 0 }; G.sfx.pickup(); } });
    list.push({ id: 'food', local: this.foodSpot.clone().add(V(0, 0.95, 0)), r: 0.55, text: G.combat.hp < G.combat.maxHp ? tr("<b>[E]</b> Erzaktan ye (+40 can)") : tr("Erzak fıçısı (canın dolu)"), press: () => this.eat() });
    list.push({ id: 'rumbar', local: V(-2.4, HOLD.floor + 0.95, -1.9), r: 0.6, text: tr("<b>[E]</b> Rom fıçısından bir yudum"), press: () => { if (this.rumCool > 0) return; this.rumCool = 4; G.drink(true); } });
    list.push({ id: 'table', local: this.tableSpot.clone().add(V(0, 0.9, 0)), r: 0.8, text: tr("<b>[E]</b> Harita masası"), press: () => G.quest.toggleMap() });
    return list;
  }
  go(down) {
    const G = this.G, P = G.player;
    G.fadeFlash?.();
    if (down) P.p.set(HOLD.hatch.x + 1.1, HOLD.floor + 0.02, 0.6);
    else P.p.set(HOLD.hatch.x + 1.3, SHIP.mainDeckY + 0.05, 0.9);
    P.v.set(0, 0, 0); P.onGround = true; P.wasGround = true;
    G.sfx.creak?.(); G.sfx.step?.('wood');
  }
  eat() {
    const G = this.G, C = G.combat;
    if (C.hp >= C.maxHp || this.eatCool > 0) return;
    this.eatCool = 1; C.hp = Math.min(C.maxHp, C.hp + 40);
    G.sfx.eat?.(); G.player.activity = { kind: 'grab', t: 0 };
  }
  update(dt) {
    const G = this.G, S = G.ship, P = G.player;
    this.eatCool = Math.max(0, this.eatCool - dt); this.rumCool = Math.max(0, (this.rumCool || 0) - dt);
    // su: güverteden önce ambar dolar
    const lvl = Math.min(1, S.flood * 1.5);
    this.water.visible = lvl > 0.01;
    this.water.position.y = HOLD.floor + 0.03 + lvl * (HOLD.ceil - HOLD.floor - 0.3);
    // harita masası yalnızca içerideyken güncellenir
    const inHold = P.mode === 'ship' && this.inside(P.p);
    this.lamp.intensity = inHold ? 5.5 + Math.sin(G.t * 7) * 0.3 + Math.sin(G.t * 13) * 0.2 : 0;
    if (inHold) { this.mapT -= dt; if (this.mapT <= 0) { this.mapT = 0.5; G.quest.drawMap(this.mapCv); this.mapTex.needsUpdate = true; } }
  }
}
