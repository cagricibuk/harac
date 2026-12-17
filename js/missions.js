// Ada görevleri (serbest sıra):
//  Palmiye Adası  — kolay: X'i kaz, pusudan kurtul (quest.js'teki kazı)
//  Kafatası Adası — mekanizma: tabletteki sırayla 4 totemi uyandır → lanetli kafatasının mührü kırılır
//  Fırtına Burnu  — toplama + savunma: 4 odun demetini işaret ateşine taşı, ateşi 3 dalga boyunca koru → kayıp kargo
//  Uçurum Adası   — ipuçları + zindan: 3 işaret taşından şifreyi bul, kapıyı aç, kollar, mahzen, Kemik Kaptan, hazine
// Çok oyunculuda bütün durum kaptanda tutulur; diğerleri eylem yollar, durumu görüntü olarak uygular.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const SYMBOLS = ['☀', '☾', '⚓', '☠'];
export const FLOOR = -25; // zindan zemini
const WALL_H = 4.2;

function label(text, { color = '#ffe7a3', bg = 'rgba(20,14,8,0.65)', size = 1.0, font = 64 } = {}) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  sp.scale.set(size * 1.6, size * 0.8, 1);
  sp.userData.set = (t, col = color) => {
    const g = c.getContext('2d'); g.clearRect(0, 0, 256, 128);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(8, 8, 240, 112, 24); g.fill(); }
    g.fillStyle = col; g.font = `${font}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 128, 68);
    sp.material.map.needsUpdate = true;
  };
  sp.userData.set(text);
  return sp;
}

export class Missions {
  constructor(Q) {
    this.Q = Q; this.G = Q.G; this.A = Q.A;
    const G = this.G, W = G.world, R = Q.rand;
    this.objs = [];
    // paylaşılan durum (kaptan yazar)
    this.st = { tp: 0, tr: 0, td: 0, wood: 0, fire: 0, defT: 0, defW: 0, def: 0, clues: 0, dial: [0, 0, 0], door: 0, lev: [0, 0], gate: 0, crypt: 0, boss: 0, tdoor: 0, shk: 0 };
    // ---------- Kafatası Adası: totemler ----------
    const sk = W.named.skull;
    this.totemCode = [0, 1, 2, 3].sort(() => R() - 0.5);
    this.totems = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + R() * 0.8;
      const p = Q.pickSpotAround(sk, a, 0.55, 0.78, 3);
      const g = new THREE.Group(); g.position.copy(p);
      const stone = this.A.clone('Environment_Rock_4'); stone.scale.set(0.55, 1.6, 0.55); g.add(stone);
      const lab = label(SYMBOLS[i], { size: 0.9 }); lab.position.y = 3.4; g.add(lab);
      const glow = new THREE.PointLight('#b35cff', 0, 10); glow.position.y = 2.5; g.add(glow);
      this.add(g);
      this.col({ x: p.x, z: p.z, r: 0.9 });
      this.totems.push({ i, pos: p, g, glow, lab });
    }
    // tablet: kafatası kaidesinin yanında
    const tp = Q.skullHome.clone().add(V(2.6, 0, 1.2)); tp.y = sk.heightAt(tp.x, tp.z);
    const tab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 0.25), new THREE.MeshStandardMaterial({ color: '#8a8378', roughness: 1, flatShading: true }));
    tab.position.copy(tp).add(V(0, 0.55, 0)); tab.rotation.y = 0.6; this.add(tab);
    this.tablet = tp;
    // kafatası mührü: mor kalkan
    this.seal = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 12), new THREE.MeshBasicMaterial({ color: '#b35cff', transparent: true, opacity: 0.22, depthWrite: false }));
    this.seal.position.copy(Q.skull.pos).add(V(0, 0.3, 0)); this.add(this.seal);

    // ---------- Fırtına Burnu: işaret ateşi ve odunlar ----------
    const st = W.named.bar;
    this.firePos = Q.pickSpot(st, 0.0, 0.2, 4);
    const pit = new THREE.Group(); pit.position.copy(this.firePos);
    for (let i = 0; i < 8; i++) { const r = this.A.clone('Environment_Rock_1'); r.scale.setScalar(0.28); const a = i / 8 * Math.PI * 2; r.position.set(Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4); pit.add(r); }
    const logs = this.A.clone('UI_Wood'); logs.scale.setScalar(1.6); pit.add(logs); this.fireLogs = logs; logs.visible = false;
    this.fireLight = new THREE.PointLight('#ff8a3a', 0, 30); this.fireLight.position.y = 1.5; pit.add(this.fireLight);
    this.fireLab = label('0 / 4', { size: 1.1, font: 54 }); this.fireLab.position.y = 3.2; pit.add(this.fireLab);
    this.add(pit);
    this.col({ x: this.firePos.x, z: this.firePos.z, r: 1.2 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + R() * 1.2;
      const p = Q.pickSpotAround(st, a, 0.45, 0.85, 2);
      Q.spawnItem('wood', p, true, 'wood' + i);
    }

    // ---------- Köpekbalığı Resifi: kamp baskını ----------
    const sh = W.named.shark;
    this.camp = Q.pickSpot(sh, 0.0, 0.25, 3);
    const tent = new THREE.Group(); tent.position.copy(this.camp);
    const cloth = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3, 6, 1, true), new THREE.MeshStandardMaterial({ color: '#5a7f9a', side: THREE.DoubleSide, flatShading: true }));
    cloth.position.set(-4, 1.5, -2); tent.add(cloth);
    for (let i = 0; i < 6; i++) { const r = this.A.clone('Environment_Rock_1'); r.scale.setScalar(0.25); const a = i / 6 * Math.PI * 2; r.position.set(Math.cos(a) * 1.1 + 3, 0, Math.sin(a) * 1.1); tent.add(r); }
    const fl = new THREE.PointLight('#ff8a3a', 0, 12); fl.position.set(3, 1, 0); tent.add(fl); this.campFire = fl;
    this.add(tent);
    this.col({ x: this.camp.x - 4, z: this.camp.z - 2, r: 2.2 });
    const sc = Q.spawnItem('goldchest', this.camp.clone().add(V(0, 0, 2.5)), true, 'sharkchest');
    this.sharkChest = sc;
    this.sharkSeal = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 12), new THREE.MeshBasicMaterial({ color: '#3fa0ff', transparent: true, opacity: 0.2, depthWrite: false }));
    this.sharkSeal.position.copy(sc.pos).add(V(0, 0.4, 0)); this.add(this.sharkSeal);
    // adanın etrafında yüzen köpekbalıkları (yüzeni ısırır)
    this.sharks = [];
    const sg = this.A.models.Characters_Shark;
    if (sg) for (let i = 0; i < 3; i++) {
      const o = SkeletonUtils.clone(sg.scene); o.scale.setScalar(1.1);
      o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
      const mx = new THREE.AnimationMixer(o), acts = {};
      for (const c of sg.animations) acts[c.name] = mx.clipAction(c);
      acts.Swim?.play();
      this.add(o);
      this.sharks.push({ o, mx, acts, ph: i * 2.1, r: sh.shore + 10 + i * 6, bite: 0 });
    }

    // ---------- Uçurum Adası: ipucu taşları, şifreli kapı ----------
    const big = W.named.big;
    this.code = [0, 1, 2].map(() => Math.floor(R() * 4));
    this.clues = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + R();
      const p = Q.pickSpotAround(big, a, 0.35, 0.8, 3);
      const g = new THREE.Group(); g.position.copy(p);
      const r = this.A.clone('Environment_Rock_2'); r.scale.setScalar(0.7); g.add(r);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.08), new THREE.MeshStandardMaterial({ color: '#d8c49a', roughness: 1 }));
      sign.position.set(0, 1.6, 0.9); g.add(sign);
      const lab = label('?', { size: 0.7, font: 60 }); lab.position.set(0, 2.6, 0.9); g.add(lab);
      this.add(g);
      this.col({ x: p.x, z: p.z, r: 1.2 });
      this.clues.push({ i, pos: p, lab });
    }
    const da = R() * Math.PI * 2;
    this.doorPos = Q.pickSpotAround(big, da, 0.45, 0.6, 6);
    const ang = Math.atan2(big.x - this.doorPos.x, big.z - this.doorPos.z); // kapı adanın içine bakar
    this.doorFwd = V(Math.sin(ang), 0, Math.cos(ang));
    const door = new THREE.Group(); door.position.copy(this.doorPos); door.rotation.y = ang + Math.PI;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.6), new THREE.MeshBasicMaterial({ color: '#07090b' }));
    arch.position.set(0, 1.6, 0.2); door.add(arch);
    for (const s of [-1, 1]) { const c = this.A.clone('Environment_Cliff2'); c.scale.setScalar(1.4); c.position.set(s * 3.4, -0.5, 0.8); door.add(c); }
    this.boulder = this.A.clone('Environment_Rock_3'); this.boulder.scale.setScalar(1.15); this.boulder.position.set(0, 0, -0.4); door.add(this.boulder);
    this.dials = [];
    for (let i = 0; i < 3; i++) {
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#8a8378', flatShading: true }));
      pil.position.set((i - 1) * 1.3, 0.55, -2.4); door.add(pil);
      const lab = label(SYMBOLS[0], { size: 0.55, font: 66 }); lab.position.set((i - 1) * 1.3, 1.6, -2.4); door.add(lab);
      this.dials.push({ i, pil, lab });
    }
    this.door = door; this.add(door);
    door.updateMatrixWorld(true);
    this.dialWorld = this.dials.map((d) => d.pil.getWorldPosition(V()));
    this.caveIn = this.doorPos.clone().addScaledVector(this.doorFwd, -0.2);
    this.doorCol = this.col({ x: this.doorPos.x + this.doorFwd.x * 0.5, z: this.doorPos.z + this.doorFwd.z * 0.5, r: 1.6, door: true });

    this.buildDungeon(big);
    this.markT = 0;
  }
  add(o) { this.G.scene.add(o); this.objs.push(o); return o; }
  col(c) { this.G.world.propColliders.push(c); (this.cols ||= []).push(c); return c; }
  get auth() { return this.Q.auth(); }
  dispose() {
    for (const o of this.objs) o.removeFromParent(); this.lantern?.removeFromParent();
    const W = this.G.world; W.propColliders = W.propColliders.filter((c) => !(this.cols || []).includes(c));
  }

  // =================== ZİNDAN ===================
  buildDungeon(big) {
    const G = this.G;
    const O = V(big.x - 46, FLOOR, big.z); this.O = O;
    // odalar ve koridorlar (O'ya göre x0,x1,z0,z1)
    const R = {
      E: [-4, 4, -4, 4], C1: [4, 20, -1.6, 1.6], L: [20, 32, -6, 6], C2: [32, 44, -1.6, 1.6],
      K: [44, 58, -7, 7], C3: [58, 66, -1.6, 1.6], B: [66, 84, -9, 9], T: [84, 92, -3.5, 3.5],
    };
    this.rooms = R;
    const stone = new THREE.MeshStandardMaterial({ color: '#5f5a53', roughness: 1, flatShading: true });
    const floorM = new THREE.MeshStandardMaterial({ color: '#4a4540', roughness: 1 });
    const g = new THREE.Group(); g.position.copy(O);
    const box = (w, h, d, x, y, z, m = stone) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.receiveShadow = true; g.add(b); return b; };
    const list = Object.values(R);
    for (const [x0, x1, z0, z1] of list) {
      box(x1 - x0, 0.3, z1 - z0, (x0 + x1) / 2, -0.15, (z0 + z1) / 2, floorM);
      box(x1 - x0, 0.4, z1 - z0, (x0 + x1) / 2, WALL_H + 0.2, (z0 + z1) / 2);
    }
    // duvarlar: her kenar, komşu odaya açılan kısım çıkarılarak
    const T = 0.4;
    const sub = (a0, a1, holes) => {
      let segs = [[a0, a1]];
      for (const [h0, h1] of holes) segs = segs.flatMap(([s0, s1]) => (h1 <= s0 || h0 >= s1) ? [[s0, s1]] : [[s0, Math.max(s0, h0)], [Math.min(s1, h1), s1]].filter(([p, q]) => q - p > 0.05));
      return segs;
    };
    for (const r of list) {
      const [x0, x1, z0, z1] = r;
      for (const [xe, side] of [[x0, -1], [x1, 1]]) {
        const holes = list.filter((o) => o !== r && Math.abs((side > 0 ? o[0] : o[1]) - xe) < 0.01).map((o) => [Math.max(o[2], z0), Math.min(o[3], z1)]);
        for (const [a, b] of sub(z0, z1, holes)) box(T, WALL_H, b - a, xe + side * T / 2, WALL_H / 2, (a + b) / 2);
      }
      for (const [ze, side] of [[z0, -1], [z1, 1]]) {
        const holes = list.filter((o) => o !== r && Math.abs((side > 0 ? o[2] : o[3]) - ze) < 0.01).map((o) => [Math.max(o[0], x0), Math.min(o[1], x1)]);
        for (const [a, b] of sub(x0, x1, holes)) box(b - a, WALL_H, T, (a + b) / 2, WALL_H / 2, ze + side * T / 2);
      }
    }
    // kafesler (kapılar): kol kapısı, mahzen çıkışı, hazine kapısı
    const barsM = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.6, metalness: 0.5 });
    const gate = (x) => { const gg = new THREE.Group(); for (let z = -1.4; z <= 1.41; z += 0.35) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, WALL_H, 6), barsM); b.position.set(0, WALL_H / 2, z); gg.add(b); } gg.position.x = x; g.add(gg); return gg; };
    this.gates = { gate: gate(32), crypt: gate(58), tdoor: gate(84) };
    // merdiven (giriş odası)
    const lad = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#6b4523', roughness: 0.9 });
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, WALL_H, 0.08), wood); r.position.set(0, WALL_H / 2, s * 0.3); lad.add(r); }
    for (let y = 0.3; y < WALL_H; y += 0.35) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.6), wood); r.position.y = y; lad.add(r); }
    lad.position.set(-3.6, 0, 0); g.add(lad);
    // kollar
    this.levers = [V(25, 0, -5.6), V(28, 0, 5.6)].map((p, i) => {
      const base = box(0.5, 0.6, 0.3, p.x, 1.2, p.z + (i ? 0.05 : -0.05));
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.08), wood); arm.position.set(p.x, 1.6, p.z); g.add(arm);
      return { p, arm };
    });
    // meşaleler
    this.torches = [];
    const torch = (x, z) => {
      const l = new THREE.PointLight('#ff9a4a', 0, 14, 1.6); l.position.set(x, 2.8, z); g.add(l);
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb35c' })); f.position.copy(l.position); g.add(f);
      this.torches.push(l);
    };
    torch(0, 3.6); torch(26, 0); torch(51, -6.6); torch(75, -8.6); torch(75, 8.6); torch(88, 0);
    // hazine
    this.add(g); this.dg = g;
    const Q = this.Q, wp = (x, z) => O.clone().add(V(x, 0, z));
    Q.spawnItem('captain', wp(89, 0), false, 'captain').pos.y = FLOOR;
    Q.spawnItem('bag', wp(87, -2.4), false, 'dbag0').pos.y = FLOOR;
    Q.spawnItem('bag', wp(87, 2.4), false, 'dbag1').pos.y = FLOOR;
    for (const id of ['captain', 'dbag0', 'dbag1']) { const it = Q.items.find((i) => i.id === id); it.pos.y = FLOOR; Q.place(it); }
    // dövüş alanları (düşmanlar için sahte "ada")
    const arena = (r, rad) => ({ x: O.x + (r[0] + r[1]) / 2, z: O.z + (r[2] + r[3]) / 2, shore: rad, r: rad, floor: FLOOR, spawnMin: -999, heightAt: () => FLOOR });
    this.arenas = { K: arena(R.K, 6.6), B: arena(R.B, 8.6) };
    G.world.arenas = [this.arenas.K, this.arenas.B];
    // oyuncu feneri
    this.lantern = new THREE.PointLight('#ffd9a0', 0, 16, 1.4);
    G.scene.add(this.lantern);
    // dünya kancaları: zemin ve duvarlar
    const W = G.world;
    W.dungeonFloor = (p) => (p.y < FLOOR + 8 && this.walkable(p.x, p.z, 0) ? FLOOR : null);
    W.dungeonConstrain = (p, px, pz) => this.constrain(p, px, pz);
  }
  open(k) {
    const s = this.st;
    if (k === 'C2' || k === 'K') return !!s.gate;
    if (k === 'C3' || k === 'B') return !!s.gate && s.crypt >= 2;
    if (k === 'T') return !!s.gate && s.crypt >= 2 && !!s.tdoor;
    return true;
  }
  walkable(x, z, m = 0.3) {
    const lx = x - this.O.x, lz = z - this.O.z;
    for (const [k, [x0, x1, z0, z1]] of Object.entries(this.rooms)) {
      if (!this.open(k)) continue;
      if (lx > x0 + m && lx < x1 - m && lz > z0 + m && lz < z1 - m) return true;
    }
    // kapı geçişleri: bitişik iki oda açıksa sınırda da yürünebilir
    return false;
  }
  constrain(p, px, pz) {
    if (p.y > FLOOR + 8) return;
    if (this.walkable(p.x, p.z, 0.3) || this.walkableSeam(p.x, p.z)) return;
    if (this.walkable(px, p.z, 0.3) || this.walkableSeam(px, p.z)) { p.x = px; return; }
    if (this.walkable(p.x, pz, 0.3) || this.walkableSeam(p.x, pz)) { p.z = pz; return; }
    p.x = px; p.z = pz;
  }
  // koridor ağızları: komşu odalar birleşiminde kenar payı olmadan
  walkableSeam(x, z) {
    const lx = x - this.O.x, lz = z - this.O.z;
    let n = 0;
    for (const [k, [x0, x1, z0, z1]] of Object.entries(this.rooms)) {
      if (!this.open(k)) continue;
      if (lx > x0 - 0.35 && lx < x1 + 0.35 && lz > z0 + 0.3 && lz < z1 - 0.3) n++;
    }
    return n >= 2;
  }
  inDungeon(p) { return p.y < FLOOR + 8 && p.y > FLOOR - 4 && Math.abs(p.x - (this.O.x + 44)) < 52 && Math.abs(p.z - this.O.z) < 12; }
  roomOf(p) {
    if (!this.inDungeon(p)) return null;
    const lx = p.x - this.O.x, lz = p.z - this.O.z;
    for (const [k, [x0, x1, z0, z1]] of Object.entries(this.rooms)) if (lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1) return k;
    return null;
  }

  // =================== ETKİLEŞİMLER ===================
  interactables() {
    const G = this.G, P = G.player, Q = this.Q, s = this.st, list = [];
    if (P.mode !== 'world') return list;
    // totemler
    if (!s.td) for (const t of this.totems) {
      list.push({ id: 'totem' + t.i, world: t.pos.clone().add(V(0, 1.6, 0)), r: 1.2, reach: 3.5, text: s.tp > this.totemCode.indexOf(t.i) ? tr("Totem {0} uyanık", SYMBOLS[t.i]) : tr("<b>[E]</b> {0} totemini uyandır", SYMBOLS[t.i]), press: () => this.act('totem', t.i) });
    }
    list.push({ id: 'tablet', world: this.tablet.clone().add(V(0, 0.9, 0)), r: 1.0, reach: 3.2, text: tr("<b>[E]</b> Taş tableti oku"), press: () => this.act('tablet') });
    // ateş
    if (P.held === 'loot' && P.heldItem?.kind === 'wood' && !s.fire) list.push({ id: 'fire', world: this.firePos.clone().add(V(0, 0.8, 0)), r: 1.6, reach: 4, text: tr("<b>[E]</b> Odunu ateşe koy"), press: () => { const it = P.heldItem; Q.releaseLocal(); Q.removeItem(it); this.act('wood', it.id); } });
    // ipucu taşları
    for (const c of this.clues) list.push({ id: 'clue' + c.i, world: c.pos.clone().add(V(0, 1.6, 0.9)), r: 1.0, reach: 3.2, text: tr("<b>[E]</b> Yazıtı oku"), press: () => this.act('clue', c.i) });
    // şifre halkaları ve mağara
    if (!s.door) this.dialWorld.forEach((p, i) => list.push({ id: 'dial' + i, world: p.clone().add(V(0, 0.8, 0)), r: 0.6, reach: 3, text: tr("<b>[E]</b> {0}. halkayı çevir ({1})", i + 1, SYMBOLS[s.dial[i]]), press: () => this.act('dial', i) }));
    else if (!this.inDungeon(P.p)) list.push({ id: 'cave', world: this.doorPos.clone().add(V(0, 1.5, 0)), r: 1.8, reach: 4, text: tr("<b>[E]</b> Mağaraya gir"), press: () => this.enter(true) });
    // zindan içi
    if (this.inDungeon(P.p)) {
      const O = this.O;
      list.push({ id: 'exit', world: O.clone().add(V(-3.6, 1.6, 0)), r: 0.9, reach: 3, text: tr("<b>[E]</b> Yüzeye tırman"), press: () => this.enter(false) });
      if (!s.gate) this.levers.forEach((l, i) => list.push({ id: 'lever' + i, world: O.clone().add(l.p).setY(FLOOR + 1.5), r: 0.7, reach: 2.8, text: s.lev[i] > 0 ? tr("Kol çekili…") : tr("<b>[E]</b> Kolu çek"), press: () => this.act('lever', i) }));
    }
    return list;
  }
  enter(down) {
    const G = this.G, P = G.player;
    if (P.held === 'loot' && P.heldItem?.kind === 'captain' && !down) { /* sandıkla çıkılabilir */ }
    if (down) { P.p.copy(this.O).add(V(-1.5, 0.02, 0)); P.yaw = -Math.PI / 2; }
    else { P.p.copy(this.doorPos).addScaledVector(this.doorFwd, 4.2); P.p.y = G.world.groundHeight(P.p.x, P.p.z) + 0.05; }
    P.v.set(0, 0, 0);
    G.sfx.creak?.(); G.sfx.step?.('sand');
  }
  // yerel eylem: kaptansa uygula, değilse kaptana gönder
  act(op, arg) {
    if (op === 'tablet') { this.readTablet(); return; }
    if (op === 'clue') { this.readClue(arg); }
    if (this.auth) this.apply(op, arg, this.Q.me());
    else this.G.net.send('q', { a: 'm', op, arg });
  }
  readTablet() {
    const order = this.totemCode.map((i) => SYMBOLS[i]).join('  →  ');
    this.G.toast(tr("Taş tablet"), tr("Uyandırma sırası: {0}", order));
    this.tabletRead = true;
  }
  readClue(i) {
    this.G.toast(tr("{0}. yazıt", i + 1), tr("“Kapının {0}. halkası {1} ister.”", i + 1, SYMBOLS[this.code[i]]));
    this.G.sfx.pickup?.();
  }
  // kaptan: eylemi uygula
  apply(op, arg, from) {
    const G = this.G, Q = this.Q, s = this.st, C = G.combat;
    switch (op) {
      case 'totem': {
        if (s.td || this.totemCode.indexOf(arg) < s.tp) break;
        if (this.totemCode[s.tp] === arg) {
          s.tp++; G.sfx.bell?.();
          if (s.tp >= 4) { s.td = 1; G.toast(tr("Mühür kırıldı!"), tr("Lanetli kafatası artık alınabilir")); G.sfx.fixDone?.(); }
        } else {
          s.tp = 0; s.tr++;
          G.toast(tr("Yanlış sıra!"), tr("Totemler sustu… ve kum kıpırdıyor"));
          const at = this.totems[arg].pos;
          for (let i = 0; i < 2; i++) C.spawn('skeleton', { isl: G.world.named.skull, at, dmin: 5, dmax: 9 });
        }
        break;
      }
      case 'wood': {
        const it = Q.items.find((x) => x.id === arg);
        if (it) Q.removeItem(it);
        if (s.fire) break;
        s.wood = Math.min(4, s.wood + 1); G.sfx.thud?.();
        if (s.wood >= 4) { s.fire = 1; s.defT = 0; s.defW = 0; G.toast(tr("İşaret ateşi yandı!"), tr("Ateşi üç dalga boyunca koru")); G.sfx.horn?.(); }
        break;
      }
      case 'clue': s.clues |= 1 << arg; break;
      case 'dial': {
        if (s.door) break;
        s.dial[arg] = (s.dial[arg] + 1) % 4; G.sfx.knock?.();
        if (s.dial.every((d, i) => d === this.code[i])) { s.door = 1; G.toast(tr("Kaya yuvarlandı!"), tr("Uçurum Adası’nın mağarası açıldı")); G.sfx.slam?.(); }
        break;
      }
      case 'lever': {
        if (s.gate) break;
        s.lev[arg] = 7; G.sfx.chain?.();
        if (s.lev[0] > 0 && s.lev[1] > 0) { s.gate = 1; G.toast(tr("Kafes kalktı!"), tr("Daha derine")); G.sfx.chain?.(); }
        break;
      }
    }
    Q.dirty = true;
  }
  snapshot() { return { ...this.st, dial: [...this.st.dial], lev: this.st.lev.map((x) => Math.round(x * 10) / 10) }; }
  applySnapshot(s) {
    if (!s) return;
    const o = this.st;
    // olay bildirimleri (istemci)
    if (s.td && !o.td) this.G.toast(tr("Mühür kırıldı!"), tr("Lanetli kafatası artık alınabilir"));
    if (s.tr > o.tr) this.G.toast(tr("Yanlış sıra!"), tr("Totemler sustu… ve kum kıpırdıyor"));
    if (s.fire && !o.fire) this.G.toast(tr("İşaret ateşi yandı!"), tr("Ateşi üç dalga boyunca koru"));
    if (s.def && !o.def) this.G.toast(tr("Kargo kumdan çıktı!"), tr("Sandıkları gemiye taşı"));
    if (s.door && !o.door) this.G.toast(tr("Kaya yuvarlandı!"), tr("Uçurum Adası’nın mağarası açıldı"));
    if (s.gate && !o.gate) this.G.toast(tr("Kafes kalktı!"), tr("Daha derine"));
    if (s.boss === 2 && o.boss !== 2) this.G.toast(tr("Kemik Kaptan düştü!"), tr("Hazine odası açıldı"));
    if (s.shk === 1 && o.shk === 0) this.G.toast(tr("Köpekbalığı kampı!"), tr("Kampı temizle"));
    if (s.shk === 2 && o.shk === 1) this.G.toast(tr("KÖPEKBALIĞI REİSİ"), tr("Kampın sahibi geldi!"));
    if (s.shk === 3 && o.shk !== 3) this.G.toast(tr("Reis düştü!"), tr("Sandığın mührü kırıldı"));
    this.st = { ...s };
  }

  // =================== GÜNCELLEME ===================
  update(dt, t) {
    const G = this.G, Q = this.Q, s = this.st, P = G.player, C = G.combat;
    const auth = this.auth;
    // totem görselleri
    this.totems.forEach((tt) => {
      const lit = s.td || this.totemCode.indexOf(tt.i) < s.tp;
      tt.glow.intensity = lit ? 4 + Math.sin(t * 4 + tt.i) : 0;
      tt.lab.material.opacity = lit ? 1 : 0.55;
    });
    this.seal.visible = !s.td && Q.skull.onPedestal;
    this.seal.material.opacity = 0.18 + Math.sin(t * 3) * 0.06;
    // ateş
    this.fireLogs.visible = s.wood > 0;
    this.fireLab.userData.last !== `${s.wood}${s.fire}${s.def}` && (this.fireLab.userData.set(s.def ? '✓' : s.fire ? '🔥' : `${s.wood} / 4`), this.fireLab.userData.last = `${s.wood}${s.fire}${s.def}`);
    this.fireLight.intensity = s.fire ? 6 + Math.sin(t * 9) * 1.2 + Math.sin(t * 23) * 0.6 : 0;
    if (s.fire && Math.random() < dt * 25) {
      const p = this.firePos.clone().add(V((Math.random() - 0.5) * 1.2, 0.6, (Math.random() - 0.5) * 1.2));
      C.vfx.burstSparks(p, { n: 1, color: Math.random() < 0.5 ? '#ffb347' : '#ff6a2a', speed: 2.5, len: 0.25, width: 0.06, life: 0.7, gravity: -3 });
      if (Math.random() < 0.3) C.vfx.puff(p.add(V(0, 1.5, 0)), { n: 1, color: '#6b6560', size: 0.8, spread: 0.3, rise: 2, life: 2.5 });
    }
    // savunma (kaptan)
    if (auth && s.fire && !s.def) {
      const storm = G.world.named.bar;
      const anyone = Q.players().some((q) => q.land && Math.hypot(q.p.x - storm.x, q.p.z - storm.z) < storm.shore * 1.1);
      if (anyone) {
        s.defT += dt;
        const waves = [0, 32, 64];
        while (s.defW < 3 && s.defT >= waves[s.defW]) {
          const n = 2 + s.defW, pool = ['skeleton', 'skeleton', 'headless', 'headless'];
          for (let i = 0; i < n; i++) C.queueSpawn(i * 0.6, pool[Math.min(3, Math.floor(Math.random() * (2 + s.defW)))], { isl: storm, at: this.firePos, dmin: 10, dmax: 16 });
          s.defW++; G.toast(tr("Dalga {0} / 3", s.defW), tr("Ateşi koru!")); Q.dirty = true;
        }
        const alive = C.enemies.some((e) => !e.dead && e.isl === storm);
        if (s.defW >= 3 && s.defT > 75 && !alive) {
          s.def = 1; Q.dirty = true;
          G.toast(tr("Kargo kumdan çıktı!"), tr("Sandıkları gemiye taşı"));
          for (let i = 0; i < 2; i++) {
            const a = Math.random() * Math.PI * 2, p = this.firePos.clone().add(V(Math.cos(a) * 3.5, 0, Math.sin(a) * 3.5));
            const it = Q.spawnItem('chest', p, true, 'cargo' + i); it.rising = 0.9;
          }
          G.sfx.rise?.();
        }
      }
    }
    // Köpekbalığı Resifi (kaptan)
    const shI = G.world.named.shark;
    this.campFire.intensity = s.shk < 3 ? 4 + Math.sin(t * 9) : 0;
    this.sharkSeal.visible = s.shk < 3 && this.sharkChest.where === 'world';
    this.sharkSeal.material.opacity = 0.16 + Math.sin(t * 3) * 0.05;
    if (auth) {
      const near = Q.players().some((q) => q.land && Math.hypot(q.p.x - this.camp.x, q.p.z - this.camp.z) < 22);
      const alive = () => C.enemies.some((e) => !e.dead && e.isl === shI) || C.queue.some((q) => q.opts?.isl === shI);
      if (s.shk === 0 && near) {
        s.shk = 1; Q.dirty = true; G.toast(tr("Köpekbalığı kampı!"), tr("Kampı temizle"));
        for (let i = 0; i < 4; i++) C.queueSpawn(0.3 + i * 0.5, 'sharky', { isl: shI, at: this.camp, dmin: 5, dmax: 11 });
      } else if (s.shk === 1 && !alive()) {
        s.shk = 2; Q.dirty = true; G.toast(tr("KÖPEKBALIĞI REİSİ"), tr("Kampın sahibi geldi!")); G.sfx.horn?.();
        this.reis = C.spawn('mako', { isl: shI, at: this.camp, dmin: 3, dmax: 6 });
        for (let i = 0; i < 2; i++) C.queueSpawn(1 + i, 'sharky', { isl: shI, at: this.camp, dmin: 6, dmax: 10 });
      } else if (s.shk === 2 && (!this.reis || this.reis.dead || !C.enemies.includes(this.reis)) && !alive()) {
        s.shk = 3; Q.dirty = true; G.toast(tr("Reis düştü!"), tr("Sandığın mührü kırıldı")); G.sfx.fixDone?.();
      }
    }
    // yüzen köpekbalıkları: ada çevresinde döner, sudaki oyuncuyu ısırır (her ekran kendi oyuncusu için)
    for (const k of this.sharks) {
      k.mx.update(dt);
      const a = t * 0.12 + k.ph, x = shI.x + Math.cos(a) * k.r, z = shI.z + Math.sin(a) * k.r;
      let tx = x, tz = z;
      if (P.mode === 'world' && P.inWater && Math.hypot(P.p.x - x, P.p.z - z) < 18) { tx = P.p.x; tz = P.p.z; }
      k.o.position.x += (tx - k.o.position.x) * Math.min(1, dt * 1.2);
      k.o.position.z += (tz - k.o.position.z) * Math.min(1, dt * 1.2);
      k.o.position.y = -0.5 + Math.sin(t * 2 + k.ph) * 0.1;
      const hx = tx - k.o.position.x, hz = tz - k.o.position.z;
      if (Math.hypot(hx, hz) > 0.05) k.o.rotation.y = Math.atan2(hx, hz);
      k.bite = Math.max(0, k.bite - dt);
      if (P.mode === 'world' && P.inWater && k.bite <= 0 && Math.hypot(P.p.x - k.o.position.x, P.p.z - k.o.position.z) < 2.4) {
        k.bite = 2; k.acts.Swim_Bite?.reset().setLoop(THREE.LoopOnce, 1).play();
        C.hurt(15, V(P.p.x - k.o.position.x, 0, P.p.z - k.o.position.z).normalize(), false);
        G.toast(tr("Köpekbalığı!"), tr("Sudan çık!")); C.vfx.burstSparks(P.p.clone().add(V(0, 0.4, 0)), { n: 10, color: '#c0261d', speed: 4 });
      }
    }
    // ipucu taşları: okunanlar herkese görünür
    this.clues.forEach((c) => { const known = s.clues & (1 << c.i); const txt = known ? `${c.i + 1}: ${SYMBOLS[this.code[c.i]]}` : '?'; if (c.lab.userData.last !== txt) { c.lab.userData.set(txt); c.lab.userData.last = txt; } });
    this.dials.forEach((d) => { const txt = SYMBOLS[s.dial[d.i]]; if (d.lab.userData.last !== txt) { d.lab.userData.set(txt); d.lab.userData.last = txt; } });
    // kaya kapı
    const bx = s.door ? 3.6 : 0;
    this.boulder.position.x += (bx - this.boulder.position.x) * Math.min(1, dt * 1.5);
    this.doorCol.r = s.door ? 0 : 1.6;
    // zindan kolları ve kafesler
    if (auth) for (let i = 0; i < 2; i++) if (s.lev[i] > 0 && !s.gate) { s.lev[i] = Math.max(0, s.lev[i] - dt); if (s.lev[i] === 0) Q.dirty = true; }
    this.levers.forEach((l, i) => { l.arm.rotation.z = (s.gate || s.lev[i] > 0) ? 0.9 : -0.4; });
    for (const [k, gg] of Object.entries(this.gates)) {
      const open = k === 'gate' ? s.gate : k === 'crypt' ? s.crypt >= 2 : s.tdoor;
      gg.position.y += ((open ? WALL_H - 0.3 : 0) - gg.position.y) * Math.min(1, dt * 2);
    }
    // mahzen ve boss (kaptan)
    if (auth) {
      const inRoom = (k) => Q.players().some((q) => this.roomOf(q.p) === k);
      if (s.gate && s.crypt === 0 && inRoom('K')) {
        s.crypt = 1; Q.dirty = true;
        for (let i = 0; i < 5; i++) C.queueSpawn(0.3 + i * 0.5, i === 4 ? 'headless' : 'skeleton', { isl: this.arenas.K, at: V(this.arenas.K.x, FLOOR, this.arenas.K.z), dmin: 2, dmax: 5.5 });
        G.toast(tr("Mahzen uyandı!"), tr("Hepsini temizle"));
      }
      if (s.crypt === 1 && !C.queue.length && !C.enemies.some((e) => !e.dead && e.isl === this.arenas.K)) { s.crypt = 2; Q.dirty = true; G.toast(tr("Mahzen sustu"), tr("İleride bir şey homurdanıyor…")); }
      if (s.crypt >= 2 && s.boss === 0 && inRoom('B')) {
        s.boss = 1; Q.dirty = true;
        const A = this.arenas.B;
        this.bossE = C.spawn('boss', { isl: A, at: V(A.x + 4, FLOOR, A.z), dmin: 0.5, dmax: 2 });
        for (let i = 0; i < 2; i++) C.queueSpawn(1.5 + i, 'skeleton', { isl: A, at: V(A.x, FLOOR, A.z), dmin: 4, dmax: 7 });
        G.toast(tr("KEMİK KAPTAN"), tr("Hazinemi istiyorsan gel al!")); G.sfx.horn?.();
      }
      if (s.boss === 1 && this.bossE && (this.bossE.dead || !C.enemies.includes(this.bossE))) { s.boss = 2; s.tdoor = 1; Q.dirty = true; G.toast(tr("Kemik Kaptan düştü!"), tr("Hazine odası açıldı")); G.sfx.fixDone?.(); }
    }
    // zindan ışığı: yalnızca biri içerideyken
    const camIn = this.inDungeon(G.camera.position);
    for (const l of this.torches) l.intensity = camIn ? 7 + Math.sin(t * 8 + l.position.x) * 0.8 : 0;
    this.lantern.intensity = camIn ? 5.5 : 0;
    if (camIn) this.lantern.position.copy(G.camera.position).add(V(0, -0.2, 0));
  }

  // =================== ARAYÜZ ===================
  islandOf(p) {
    const W = this.G.world.named;
    if (this.inDungeon(p)) return 'big';
    for (const k of ['palm', 'skull', 'bar', 'shark', 'big', 'casino']) { const i = W[k]; if (Math.hypot(p.x - i.x, p.z - i.z) < i.shore * 1.6) return k; }
    return null;
  }
  // ada durumu: 0 başlamadı, 1 sürüyor, 2 bitti
  status(k) {
    const s = this.st, Q = this.Q;
    const has = (id) => Q.items.some((i) => i.id === id && i.where !== 'gone');
    if (k === 'palm') return Q.dug ? (has('chest') ? 1 : 2) : 0;
    if (k === 'skull') return s.td ? (Q.skull.where === 'gone' || !Q.items.includes(Q.skull) ? 2 : 1) : (s.tp > 0 || this.tabletRead ? 1 : 0);
    if (k === 'bar') return s.def ? (has('cargo0') || has('cargo1') ? 1 : 2) : (s.wood > 0 ? 1 : 0);
    if (k === 'big') return s.tdoor ? (has('captain') ? 1 : 2) : (s.clues || s.door ? 1 : 0);
    if (k === 'shark') return s.shk >= 3 ? (has('sharkchest') ? 1 : 2) : (s.shk > 0 ? 1 : 0);
    return 0;
  }
  lines(k) {
    const s = this.st, Q = this.Q, L = [];
    const ok = (b) => (b ? 'ok' : '');
    if (k === 'palm') {
      L.push([ok(Q.dug), tr("Haritadaki X’i bul ve kaz")]);
      L.push([ok(this.status('palm') === 2), tr("Sandığı gemiye taşı")]);
    } else if (k === 'skull') {
      L.push([ok(this.tabletRead || s.tp > 0 || s.td), tr("Kaidenin yanındaki taş tableti oku")]);
      L.push([ok(s.td), tr("Totemleri sırayla uyandır ({0}/4)", s.td ? 4 : s.tp)]);
      L.push([ok(!Q.skull.onPedestal), tr("Lanetli kafatasını al, kafasızdan kaç")]);
      L.push(['info', tr("Altın sandık bekçilerle korunuyor")]);
    } else if (k === 'bar') {
      L.push([ok(s.fire), tr("Odun demetlerini işaret ateşine taşı ({0}/4)", s.wood)]);
      L.push([ok(s.def), s.fire && !s.def ? tr("Ateşi koru: dalga {0}/3", Math.max(1, s.defW)) : tr("Ateşi üç dalga boyunca koru")]);
      L.push([ok(this.status('bar') === 2), tr("Kayıp kargoyu gemiye taşı")]);
    } else if (k === 'shark') {
      L.push([ok(s.shk >= 2), tr("Kamptaki köpekbalığı adamları temizle")]);
      L.push([ok(s.shk >= 3), tr("Köpekbalığı Reisi’ni yen")]);
      L.push([ok(this.status('shark') === 2), tr("Reis’in sandığını gemiye taşı")]);
      L.push(['info', tr("Suya girme: köpekbalıkları ısırır!")]);
    } else if (k === 'big') {
      const n = [0, 1, 2].filter((i) => s.clues & (1 << i)).length;
      L.push([ok(n === 3 || s.door), tr("Adadaki yazıtları oku ({0}/3)", n)]);
      L.push([ok(s.door), tr("Mağara kapısının halkalarını doğru işaretlere çevir")]);
      L.push([ok(s.gate), tr("Zindanda iki kolu aynı anda çekili tut")]);
      L.push([ok(s.crypt >= 2), tr("Mahzeni temizle")]);
      L.push([ok(s.boss === 2), tr("Kemik Kaptan’ı yen")]);
      L.push([ok(this.status('big') === 2), tr("Kaptanın sandığını gemiye taşı")]);
    }
    return L;
  }
}
