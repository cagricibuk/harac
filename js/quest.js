// Sefer döngüsü: Mako'dan iş al → haritadaki sandığı kaz / lanetli kafatasını kap → gemiye taşı →
// limana dön → Mako'ya teslim et. Gün batana kadar kotayı tutturamazsan iskeleden yürürsün.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { waterHeight } from './ocean.js';
import { SHIP } from './ship.js';
import { Missions } from './missions.js';
import { Casino } from './casino.js';
import { WEAPONS, RARITY } from './combat.js';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// tohumlu rastgele: aynı odadaki herkes aynı haritayı kurar
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function seedFrom(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const r2 = (x) => Math.round(x * 100) / 100;
const rnd = (a, b) => a + Math.random() * (b - a);
const $ = (s) => document.querySelector(s);

// vm: kamera uzayında taşıma pozu (p: konum, s: ölçek, w: eller arası, hy: el yüksekliği)
export const ITEMS = {
  chest: { model: 'Prop_Chest_Closed', name: tr("Sandık"), value: 120, slow: 0.62, scale: 0.6, lift: 0.012, vm: { s: 0.27, p: [0, -0.5, -0.62], w: 0.2, hy: 0.06 } },
  goldchest: { model: 'Prop_Chest_Gold', name: tr("Altın sandık"), value: 200, slow: 0.5, scale: 0.5, lift: 0.01, vm: { s: 0.2, p: [0, -0.52, -0.64], w: 0.19, hy: 0.06 } },
  skull: { model: 'Prop_Skull', name: tr("Lanetli kafatası"), value: 150, slow: 0.95, scale: 0.75, lift: 0.19, cursed: true, vm: { s: 0.42, p: [0.1, -0.3, -0.46], oneHand: true, ry: Math.PI } },
  wood: { model: 'UI_Wood', name: tr("Odun demeti"), value: 0, slow: 0.72, scale: 1.25, lift: 0.05, vm: { s: 0.5, p: [0, -0.45, -0.55], w: 0.22, hy: 0.05 } },
  captain: { model: 'Prop_Chest_Gold', name: tr("Kaptanın sandığı"), value: 400, slow: 0.45, scale: 0.75, lift: 0.01, vm: { s: 0.24, p: [0, -0.52, -0.66], w: 0.22, hy: 0.07 } },
  bag: { model: 'Prop_GoldBag', name: tr("Altın kesesi"), value: 40, slow: 0.92, scale: 0.6, lift: 0.02, vm: { s: 0.32, p: [0.12, -0.42, -0.46], oneHand: true } },
};

// nadirlikli hazineler: mücevher (taşınır, teslim edilir) ve silah/bomba (anında envantere)
const GEMS = [['UI_Gem_Green', tr("Zümrüt"), 60], ['UI_Gem_Blue', tr("Safir"), 130], ['UI_Gem_Pink', tr("Ametist"), 250]];
GEMS.forEach(([model, name, value], r) => { ITEMS['gem' + r] = { model, name, value, slow: 0.97, scale: 0.55, lift: 0.35, rar: r, vm: { s: 0.4, p: [0.12, -0.34, -0.45], oneHand: true } }; });
for (const w of ['axe', 'rifle', 'shotgun', 'bomb']) for (let r = 0; r < 3; r++) {
  ITEMS[`${w}${r}`] = { model: WEAPONS[w].model, name: `${RARITY[r].name} ${WEAPONS[w].name}`, value: 0, slow: 1, scale: w === 'rifle' ? 0.6 : w === 'bomb' ? 0.8 : 0.9, lift: 0.25, rar: r, gear: w, vm: { s: 0.3, p: [0.1, -0.4, -0.5], oneHand: true } };
}
// zorluk kademesine göre zar: %55 mücevher, %45 silah; nadirlik ağırlıkları
const RAR_W = [[70, 25, 5], [50, 38, 12], [35, 45, 20], [20, 45, 35]];
export function rollLoot(rand, tier) {
  const w = RAR_W[Math.min(3, tier)], x = rand() * 100;
  const r = x < w[0] ? 0 : x < w[0] + w[1] ? 1 : 2;
  if (rand() < 0.55) return 'gem' + r;
  const y = rand();
  return (y < 0.3 ? 'axe' : y < 0.55 ? 'rifle' : y < 0.8 ? 'shotgun' : 'bomb') + r;
}

const LINES = {
  intro: [
    tr("Vay vay… borçlu tayfam sonunda uyanmış. Ben Barbarossa, alacaklınız!"),
    tr("Borcunuzu günlük taksitlerle ödeyeceksiniz. Bugünkü taksit 800 altın. Ödeyemezseniz iskeleden yürürsünüz."),
    tr("Al şu haritayı (M). Dört adada iş var, hangisinden başlayacağınız size kalmış."),
    tr("Palmiye kolaydır: X’i kazın. Kafatası Adası’nda totemler, Fırtına Burnu’nda sönmüş bir işaret ateşi var."),
    tr("Uçurum Adası’nın mağarasında Kemik Kaptan’ın hazinesi yatar. Yazıtları okumadan kapıyı açamazsınız. Hah!"),
  ],
  idle: [tr("Altın kokusu alamıyorum. Hadi!"), tr("Güneş seni beklemiyor."), tr("Teslim etmek istiyorsan elinde bir şey olsun.")],
  thanks: [tr("Hmm… fena değil."), tr("Bu bir başlangıç."), tr("Şimdi konuşuyoruz!"), tr("Kokusu bile güzel.")],
  win: [tr("Taksit tamam. Fazlası kasanıza; limandaki dükkânda harcayın.")],
  lose: [tr("Güneş battı, kesem boş. İskeleye buyurun!")],
  sunk: [tr("Gemiyi batırdınız mı?! Borcunuz da sizinle dibe!")],
};

function makeBeam(color = '#ffd76a', h = 26) {
  const g = new THREE.CylinderGeometry(0.3, 0.5, h, 10, 1, true); g.translate(0, h / 2, 0);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = 3;
  return m;
}
function gearInfo(d) {
  const W = WEAPONS[d.gear], m = RARITY[d.rar].mul;
  if (W.cls === 'melee') return tr("hasar ×{0}", (W.dmg * m).toFixed(2));
  if (W.cls === 'gun') return tr("{0}{1} hasar", Math.round(W.dmg * m), W.pellets > 1 ? '×' + W.pellets : '');
  return tr("{0} adet · {1} hasar", [2, 3, 5][d.rar], Math.round(W.dmg * m));
}
const P_held = (G, it) => G.player.held === 'loot' && G.player.heldItem === it;

export const quotaFor = (day) => Math.round(800 * 1.35 ** (day - 1) / 50) * 50;

export class Quest {
  constructor(game, A, seed = Math.floor(Math.random() * 1e9), carry = {}) {
    this.G = game; this.A = A; this.seed = seed;
    this.rand = mulberry(seed);
    const W = game.world;
    this.objs = []; // dispose için
    this.pend = new Map(); this.clock = 0; // istemci: yanıt beklenen ganimetler
    this.items = [];
    // koşu: gün gün artan taksit; teslim edilen altın aynı zamanda dükkân kasasına girer
    this.day = carry.day || 1; this.wallet = carry.wallet || 0; this.total = carry.total || 0;
    this.up = carry.up || { ship: { hull: 0, sail: 0, cannon: 0, bucket: 0 }, p: {} };
    this.phase = this.day > 1 ? 'hunt' : 'intro';
    this.quota = quotaFor(this.day); this.delivered = 0;
    this.dayLen = 60 * 60; this.dayT = 0;
    this.hasMap = this.day > 1; this.mapOpen = false;
    this.hunters = []; this.hunterCool = 0; this.skullOnShip = false;
    this.nightCool = 30;
    this.talkQ = []; this.talkT = 0;
    this.goldTriggered = false;

    // patron: Barbarossa (alacaklı)
    const g = A.models.Characters_Captain_Barbarossa;
    this.mako = SkeletonUtils.clone(g.scene);
    this.mako.scale.setScalar(1.3);
    this.mako.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.mako.position.copy(W.port.mako);
    this.mako.rotation.y = Math.atan2(W.port.u.x, W.port.u.z);
    this.makoMixer = new THREE.AnimationMixer(this.mako);
    this.makoActs = {};
    for (const c of g.animations) this.makoActs[c.name] = this.makoMixer.clipAction(c);
    this.makoActs.Idle?.play();
    game.scene.add(this.mako); this.objs.push(this.mako);
    // dükkân tezgâhı (Barbarossa'nın yanında)
    {
      const u = W.port.u, perp = W.port.perp, at = W.port.mako.clone().addScaledVector(u, -2.2).addScaledVector(perp, 3.2);
      at.y = game.world.groundHeight(at.x, at.z);
      const g = new THREE.Group(); g.position.copy(at); g.rotation.y = Math.atan2(u.x, u.z);
      const wood = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.9 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.9), wood); top.position.y = 1.05; g.add(top);
      const front = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 0.1), wood); front.position.set(0, 0.5, 0.4); g.add(front);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 0.06), new THREE.MeshStandardMaterial({ color: '#d8c49a' })); sign.position.set(0, 2.3, 0); g.add(sign);
      for (const x of [-1.2, 1.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.4, 0.1), wood); p.position.set(x, 1.2, 0); g.add(p); }
      const c = document.createElement('canvas'); c.width = 256; c.height = 72; const cx = c.getContext('2d');
      cx.fillStyle = '#4a2f12'; cx.font = '44px "Pirata One", serif'; cx.textAlign = 'center'; cx.fillText(tr("DÜKKÂN"), 128, 52);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.46), new THREE.MeshBasicMaterial({ map: t, transparent: true })); lab.position.set(0, 2.3, 0.04); g.add(lab);
      const bomb = A.clone('Prop_Bomb'); bomb.scale.setScalar(0.5); bomb.position.set(-0.6, 1.11, 0); g.add(bomb);
      const bot = A.clone('Prop_Bottle_1'); bot.scale.setScalar(0.5); bot.position.set(0.7, 1.11, 0.1); g.add(bot);
      game.scene.add(g); this.objs.push(g);
      this.shopPos = at;
    }

    // Palmiye adasında kazı noktası
    const palm = W.named.palm;
    this.digIsl = palm;
    this.dig = this.pickSpot(palm, 0.2, 0.6);
    this.dug = false;
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ color: '#d4b373', roughness: 1, flatShading: true }));
    mound.scale.set(1.0, 0.22, 1.0);
    mound.position.copy(this.dig);
    mound.receiveShadow = true;
    game.scene.add(mound); this.objs.push(mound);
    this.mound = mound;

    // Kafatası adası: kaide üstünde lanetli kafa + altın sandık
    const sk = W.named.skull;
    this.skullIsl = sk;
    const ped = this.pickSpot(sk, 0.18, 0.35, 4);
    const rock = A.clone('Environment_Rock_3'); rock.scale.setScalar(0.9); rock.position.copy(ped); game.scene.add(rock); this.objs.push(rock);
    const rb = new THREE.Box3().setFromObject(rock);
    this.skullHome = ped.clone();
    this.skull = this.spawnItem('skull', V(ped.x, rb.max.y, ped.z), false, 'skull');
    this.skull.onPedestal = true;
    this.skullLight = new THREE.PointLight('#b35cff', 0, 9);
    this.skullLight.position.copy(ped).add(V(0, rb.max.y - ped.y + 0.6, 0));
    game.scene.add(this.skullLight); this.objs.push(this.skullLight);
    this.skullMats = [];
    this.skull.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#7a2bd1'); this.skullMats.push(o.material); } });
    this.goldChest = this.spawnItem('goldchest', this.pickSpot(sk, 0.35, 0.6, 3), true, 'gold');

    // keseler
    [palm, sk, W.named.bar].forEach((isl, i) => this.spawnItem('bag', this.pickSpot(isl, 0.15, 0.65, 2), true, 'bag' + i));

    // sis perdesi: 20 m'lik hücreler, gezildikçe açılır
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const i of W.islands) { x0 = Math.min(x0, i.x - i.r - 120); x1 = Math.max(x1, i.x + i.r + 120); z0 = Math.min(z0, i.z - i.r - 120); z1 = Math.max(z1, i.z + i.r + 120); }
    this.mb = { x0, x1, z0, z1 };
    this.cell = 20;
    this.fw = Math.ceil((x1 - x0) / this.cell); this.fh = Math.ceil((z1 - z0) / this.cell);
    this.seen = new Uint8Array(this.fw * this.fh);
    this.reveal(W.port.end, 170);
    this.revealT = 0;

    this.missions = new Missions(this);
    this.casino = new Casino(game, A, W.named.casino);
    // adalara dağılmış nadirlikli hazineler
    const N = W.named, spots = [[N.palm, 2, 0], [N.skull, 3, 1], [N.bar, 3, 1], [N.big, 2, 3], [N.shark, 3, 2]];
    let li = 0;
    for (const [isl, n, tier] of spots) for (let i = 0; i < n; i++) this.spawnItem(rollLoot(this.rand, tier), this.pickSpot(isl, 0.15, 0.85, 2), true, 'loot' + li++);
    // zindanın hazine odasında kesin bir destansı
    const d = this.missions.O;
    const epic = this.spawnItem(['axe2', 'rifle2', 'shotgun2', 'gem2'][Math.floor(this.rand() * 4)], d.clone().add(V(90.5, 0, 0)), false, 'loot' + li++);
    epic.pos.y = -25; this.place(epic);
    this.ui();
  }

  reveal(p, r) {
    const c = this.cell, { x0, z0 } = this.mb;
    const i0 = Math.max(0, Math.floor((p.x - r - x0) / c)), i1 = Math.min(this.fw - 1, Math.floor((p.x + r - x0) / c));
    const j0 = Math.max(0, Math.floor((p.z - r - z0) / c)), j1 = Math.min(this.fh - 1, Math.floor((p.z + r - z0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = x0 + (i + 0.5) * c, cz = z0 + (j + 0.5) * c;
      if ((cx - p.x) ** 2 + (cz - p.z) ** 2 < r * r) this.seen[j * this.fw + i] = 1;
    }
  }
  seenAt(x, z) {
    const i = Math.floor((x - this.mb.x0) / this.cell), j = Math.floor((z - this.mb.z0) / this.cell);
    return i >= 0 && j >= 0 && i < this.fw && j < this.fh && this.seen[j * this.fw + i] === 1;
  }

  // belli bir yönde, kıyıdan içeride boş bir nokta
  pickSpotAround(isl, a0, f0, f1, clear = 2.5) {
    const cols = this.G.world.propColliders;
    for (let i = 0; i < 200; i++) {
      const a = a0 + (this.rand() - 0.5) * (0.4 + i * 0.02), d = isl.shore * (f0 + this.rand() * (f1 - f0));
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const h = isl.heightAt(x, z);
      if (h < 0.8) continue;
      if (cols.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + clear)) continue;
      return V(x, h, z);
    }
    return this.pickSpot(isl, f0, f1, clear);
  }
  pickSpot(isl, f0, f1, clear = 2.5) {
    const cols = this.G.world.propColliders;
    for (let i = 0; i < 200; i++) {
      const a = this.rand() * Math.PI * 2, d = isl.shore * (f0 + this.rand() * (f1 - f0));
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const h = isl.heightAt(x, z);
      if (h < 0.8) continue;
      if (cols.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + clear)) continue;
      return V(x, h, z);
    }
    return V(isl.x + 3, isl.heightAt(isl.x + 3, isl.z), isl.z);
  }

  // ---- ganimet nesneleri ----
  spawnItem(kind, pos, onGround = false, id = kind) {
    const def = ITEMS[kind];
    const obj = this.A.clone(def.model);
    obj.scale.setScalar(def.scale);
    obj.userData.loot = true;
    this.G.scene.add(obj);
    const it = { id, kind, def, obj, where: 'world', pos: pos.clone(), float: false, holder: null };
    if (onGround) it.pos.y = this.G.world.groundHeight(pos.x, pos.z);
    this.place(it);
    this.items.push(it);
    return it;
  }
  place(it) {
    if (it.where === 'world') { it.obj.position.copy(it.pos).add(V(0, it.def.lift, 0)); }
    else if (it.where === 'ship') { it.obj.position.copy(it.pos).add(V(0, it.def.lift, 0)); }
  }
  setWhere(it, where, pos) {
    it.where = where; it.pos.copy(pos);
    if (where !== 'held') it.holder = null;
    it.obj.rotation.set(0, 0, 0); it.obj.scale.setScalar(it.def.scale);
    if (where === 'ship') this.G.ship.root.add(it.obj);
    else if (where === 'world') this.G.scene.add(it.obj);
    else {
      it.obj.removeFromParent();
      // başka bir oyuncu taşıyorsa onun kucağında göster
      const r = it.holder && this.G.net?.remotes.get(it.holder);
      if (r) r.carry(it);
    }
    this.place(it);
  }
  me() { return this.G.net?.active ? this.G.net.me : 'me'; }
  myUp(k) { return this.up.p[this.me()]?.[k] || 0; }
  auth() { return !this.G.net?.client; }
  held() { const P = this.G.player; return P.held === 'loot' ? P.heldItem : null; }
  cursedHeld() { return this.held()?.def.cursed; }
  skullHolder() { const s = this.skull; return s && s.where === 'held' && !this.skullOnShip ? s.holder : null; }
  // bir oyuncunun dünya konumu (yerel veya uzak)
  posOf(id) {
    const G = this.G, P = G.player;
    if (id === this.me()) return P.mode === 'ship' ? G.ship.root.localToWorld(P.p.clone()) : P.p.clone();
    const r = G.net?.remotes.get(id);
    return r ? r.worldPos() : null;
  }
  skullGuardPos() { const s = this.skull; return s && s.where === 'world' ? s.pos : this.skullHome; }

  pickUp(it) {
    const G = this.G, P = G.player;
    if (P.held || it.where === 'held') return;
    this.holdLocal(it);
    if (it.def.cursed) G.toast(tr("Lanetli kafatası!"), tr("Kafasız sahibi seni kovalayacak. Gemiye koş!"));
    if (this.auth()) this.applyPick(it, this.me());
    else { it.onPedestal = false; it.holder = this.me(); this.setWhere(it, 'held', it.pos); this.pend.set(it.id, this.clock); G.net.send('q', { a: 'pick', id: it.id }); }
  }
  // kaptan: ganimeti bir oyuncuya ver, tetikleyicileri çalıştır
  applyPick(it, actor) {
    const G = this.G;
    if (it.where === 'held' && it.holder && it.holder !== actor) return false;
    it.onPedestal = false; it.holder = actor;
    this.setWhere(it, 'held', it.pos);
    const at = this.posOf(actor) || it.pos;
    if (it.def.cursed) {
      this.skullOnShip = false;
      if (!this.hunters.some((h) => !h.dead)) this.summonHunters(at);
    }
    if (it.kind === 'goldchest' && !this.goldTriggered) {
      this.goldTriggered = true;
      for (let i = 0; i < 2; i++) G.combat.spawn('skeleton', { isl: this.skullIsl, at: it.pos, dmin: 5, dmax: 9 });
      G.toast(tr("Bekçiler uyandı!"), tr("Sandığı bırak (Q) ve savaş, ya da kaç"));
    }
    this.dirty = true;
    return true;
  }
  // yerel oyuncunun eline al (görüntü)
  holdLocal(it) {
    const G = this.G, P = G.player;
    P.held = 'loot'; P.heldItem = it; P.carry = it.def.slow;
    // viewmodel kopyası
    if (P.items.loot) P.items.loot.removeFromParent();
    const vm = this.A.clone(it.def.model);
    vm.scale.setScalar(it.def.vm.s);
    vm.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; if (it.def.cursed) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#5a1fa0'); } } });
    vm.userData.vm = it.def.vm;
    P.items.loot = vm; P.vmRoot.add(vm);
    P.activity = { kind: 'grab', t: 0 };
    G.sfx.pickup(); if (it.def.slow < 0.8) G.sfx.heavy?.();
  }
  // silah/bomba: anında envantere; dünyadan kalkar
  takeGear(it) {
    this.G.addGear(it.def.gear, it.def.rar);
    this.removeItem(it); this.dirty = true;
    if (!this.auth()) { this.pend.set(it.id, this.clock); this.G.net.send('q', { a: 'take', id: it.id }); }
  }
  releaseLocal() {
    const P = this.G.player;
    P.held = null; P.heldItem = null; P.carry = 1;
    if (P.items.loot) { P.items.loot.removeFromParent(); delete P.items.loot; }
  }
  drop() {
    const G = this.G, P = G.player, it = P.heldItem;
    if (!it) return;
    this.releaseLocal();
    const fwd = V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    let where, pos, float = false;
    if (P.mode === 'ship') {
      where = 'ship'; pos = P.p.clone().addScaledVector(fwd, 0.7); pos.y = P.p.y;
    } else {
      where = 'world'; pos = P.p.clone().addScaledVector(fwd, 0.7);
      const df = G.world.dungeonFloor?.(P.p);
      const g = df ?? G.world.groundHeight(pos.x, pos.z);
      const h = waterHeight(pos.x, pos.z, G.t);
      float = g < h - 0.3;
      pos.y = float ? h : g;
    }
    G.sfx.drop();
    this.applyDrop(it, where, pos, float);
    if (!this.auth()) { this.pend.set(it.id, this.clock); G.net.send('q', { a: 'drop', id: it.id, w: where, p: [r2(pos.x), r2(pos.y), r2(pos.z)], f: float ? 1 : 0 }); }
  }
  applyDrop(it, where, pos, float) {
    it.float = float;
    this.setWhere(it, where, pos);
    if (this.auth() && where === 'ship' && it.def.cursed) this.skullAboard();
    this.dirty = true;
  }
  // oyuncu ayrıldı / öldü: elindekini olduğu yere bırak
  dropFrom(actor) {
    for (const it of this.items) {
      if (it.where !== 'held' || it.holder !== actor) continue;
      const r = this.G.net?.remotes.get(actor);
      if (r && r.mode === 0) this.applyDrop(it, 'ship', r.p.clone(), false);
      else {
        const p = (r ? r.worldPos() : it.pos.clone());
        const df = this.G.world.dungeonFloor?.(p);
        const g = df ?? this.G.world.groundHeight(p.x, p.z), h = waterHeight(p.x, p.z, this.G.t);
        const fl = df == null && g < h - 0.3; p.y = fl ? h : g;
        this.applyDrop(it, 'world', p, fl);
      }
    }
  }

  // ---- kafasız avcılar ----
  summonHunters(at) {
    const n = this.dayT / this.dayLen > 0.5 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const e = this.G.combat.spawn('headless', { isl: this.skullIsl, at, dmin: 6, dmax: 10, hunter: true });
      if (e) this.hunters.push(e);
    }
  }
  hunterDied() { this.hunterCool = 10; }
  skullAboard() {
    if (this.skullOnShip) return;
    this.skullOnShip = true;
    for (const h of this.hunters) {
      if (h.dead) continue;
      h.hp = 0; this.G.combat.kill(h, V(0, 0, 1), { kb: 0 });
    }
    this.hunters = [];
    this.G.toast(tr("Lanet dindi"), tr("Kafatası gemide. Kafasız avcı toza dönüştü."));
    this.dirty = true;
  }

  // ---- etkileşimler ----
  interactables() {
    const G = this.G, P = G.player, list = [];
    // Mako
    list.push({
      id: 'mako', world: this.mako.position.clone().add(V(0, 1.6, 0)), r: 1.2, reach: 3.8,
      text: this.phase === 'intro' ? tr("<b>[E]</b> Barbarossa ile konuş")
        : P.held === 'loot' ? tr("<b>[E]</b> Teslim et: {0} <b>+{1}</b>", P.heldItem.def.name, P.heldItem.def.value)
          : G.combat.gold > 0 ? tr("<b>[E]</b> Kesendeki <b>{0}</b> altını ver", G.combat.gold) : tr("<b>[E]</b> Barbarossa"),
      press: () => this.talk(),
    });
    if (this.phase === 'hunt' && this.delivered >= this.quota && !P.held && G.combat.gold <= 0) {
      list.push({
        id: 'endday', world: this.mako.position.clone().add(V(0, 0.9, 0)), r: 1.4, reach: 3.8, holdable: true,
        text: tr("<b>[E basılı]</b> Günü bitir → {0}. gün (taksit {1})", this.day + 1, quotaFor(this.day + 1)),
        hold: (dt, h) => { h.p = (h.p || 0) + dt / 1.5; if (h.p >= 1 && !h.done) { h.done = true; if (this.auth()) this.nextDay(); else G.net.send('q', { a: 'endday' }); } return h.p; },
      });
    }
    // kazı
    if (!this.dug && !this.digSent && P.mode === 'world' && !P.held) {
      list.push({
        id: 'dig', world: this.dig.clone().add(V(0, 0.2, 0)), r: 1.0, reach: 3.2,
        text: this.hasMap ? tr("<b>[E basılı]</b> Kaz") : tr("<b>[E basılı]</b> Kaz (burada bir şey var gibi)"), holdable: true,
        hold: (dt, h) => {
          h.p = (h.p || 0) + dt / 2.6; P.activity.kind = 'dig';
          h.snd = (h.snd || 0) - dt;
          if (h.snd < 0) {
            h.snd = 0.3; G.sfx.dig?.();
            G.combat.vfx.burstChunks(this.dig.clone().add(V(0, 0.2, 0)), { n: 5, color: '#d9bf86', size: 0.06, speed: 2, up: 3 });
          }
          if (h.p >= 1) {
            P.activity = { kind: 'idle', t: 0 };
            if (this.auth()) this.unearth();
            else { this.digSent = true; G.net.send('q', { a: 'unearth' }); }
          }
          return h.p;
        },
      });
    }
    // yerdeki / güvertedeki ganimet
    if (!P.held) {
      for (const it of this.items) {
        if (it.where === 'held' || it.rising > 0.3) continue;
        if (it.id === 'sharkchest' && (this.missions?.st.shk || 0) < 3) { list.push({ id: 'sealedS', world: it.obj.position.clone().add(V(0, 0.4, 0)), r: 1, reach: 3.2, text: tr("Sandık mühürlü: Köpekbalığı Reisi’ni yen") }); continue; }
        if (it === this.skull && it.onPedestal && !this.missions?.st.td) { list.push({ id: 'sealed', world: it.obj.position.clone().add(V(0, 0.3, 0)), r: 1, reach: 3.2, text: tr("Kafatası mühürlü: totemleri tabletteki sırayla uyandır") }); continue; }
        const col = it.def.rar !== undefined ? RARITY[it.def.rar].color : null;
        const nm = col ? `<span style="color:${col}">${it.def.name}</span>` : it.def.name;
        const e = it.def.gear
          ? { id: it, r: 0.8, reach: 3.0, text: tr("<b>[E]</b> Al: {0} <small>({1})</small>", nm, gearInfo(it.def)), press: () => this.takeGear(it) }
          : { id: it, r: 0.7, reach: 3.0, text: tr("<b>[E]</b> {0} al <b>({1})</b>", nm, it.def.value), press: () => this.pickUp(it) };
        if (it.where === 'ship') e.local = it.pos.clone().add(V(0, 0.35, 0));
        else e.world = it.obj.position.clone().add(V(0, 0.3, 0));
        list.push(e);
      }
    }
    if (this.shopPos && P.mode === 'world') list.push({ id: 'shop', world: this.shopPos.clone().add(V(0, 1.3, 0)), r: 1.4, reach: 3.6, text: tr("<b>[E]</b> Dükkân <small>(kasa: {0})</small>", this.wallet), press: () => G.shop.open() });
    list.push(...this.missions.interactables());
    list.push(...this.casino.interactables());
    return list;
  }

  unearth() {
    if (this.dug) return;
    const G = this.G;
    const p = this.dig.clone();
    this.unearthFx();
    const it = this.spawnItem('chest', p, false, 'chest');
    it.rising = 0.9;
    this.dirty = true;
    // pusu: uyuyan iskeletler
    for (let i = 0; i < 3; i++) G.combat.queueSpawn?.(0.8 + i * 0.6, 'skeleton', { isl: this.digIsl, at: p, dmin: 5, dmax: 9 });
  }
  unearthFx() {
    const G = this.G, p = this.dig.clone();
    this.dug = true;
    this.mound.removeFromParent();
    G.combat.vfx.puff(p.clone().add(V(0, 0.3, 0)), { n: 14, color: '#e6d09a', size: 0.45, spread: 2, rise: 0.6 });
    G.combat.vfx.burstChunks(p.clone().add(V(0, 0.3, 0)), { n: 30, color: '#d9bf86', size: 0.08, speed: 4, up: 4 });
    G.sfx.rise?.();
    G.toast(tr("Sandık bulundu!"), tr("Ama kum kıpırdıyor…"));
  }

  talk() {
    const G = this.G, P = G.player;
    G.sfx.mako?.();
    if (this.phase === 'intro') {
      this.say(LINES.intro);
      this.phase = 'hunt'; this.hasMap = true; this.dirty = true;
      if (!this.auth()) G.net.send('q', { a: 'talk' });
      return;
    }
    if (this.phase !== 'hunt') return;
    let gain = 0, it = null;
    if (P.held === 'loot' && P.heldItem.kind === 'wood') { this.say([tr("Odunla ne yapayım ben? Fırtına Burnu’ndaki ateşe götür onu!")]); return; }
    if (P.held === 'loot') { it = P.heldItem; gain += it.def.value; this.releaseLocal(); }
    const gold = G.combat.gold;
    if (gold > 0) { gain += gold; G.combat.gold = 0; }
    if (gain > 0) {
      G.sfx.sell?.();
      this.makoActs.Yes?.reset().setLoop(THREE.LoopOnce, 1).play();
      if (this.auth()) {
        this.applyDeliver(it, gold);
        if (this.phase !== 'hunt') return;
      } else {
        if (it) { this.removeItem(it); this.pend.set(it.id, this.clock); }
        this.delivered += gain;
        G.net.send('q', { a: 'deliver', id: it?.id ?? null, gold });
      }
      this.say([tr("{0} (+{1} altın · {2}/{3})", LINES.thanks[Math.floor(Math.random() * LINES.thanks.length)], gain, Math.min(this.delivered, this.quota), this.quota)]);
    } else this.say([LINES.idle[Math.floor(Math.random() * LINES.idle.length)]]);
  }
  removeItem(it) {
    if (it.beam) { it.beam.removeFromParent(); it.beam = null; }
    this.items = this.items.filter((x) => x !== it);
    it.obj.removeFromParent();
    it.where = 'gone';
  }
  // kaptan: teslimatı işle
  applyDeliver(it, gold, by = null) {
    if (it) {
      if (it.def.cursed) this.skullAboard();
      this.removeItem(it);
    }
    const gain = (it ? it.def.value : 0) + (gold || 0);
    this.delivered += gain; this.wallet += gain; this.total += gain;
    this.dirty = true;
    if (this.delivered >= this.quota && this.delivered - gain < this.quota) { this.G.toast(tr("Taksit tamam!"), tr("Barbarossa’ya gidip günü bitirebilirsin")); this.G.sfx.fixDone?.(); }
    if (by) {
      const r = this.G.net.remotes.get(by);
      this.G.toast(tr("{0} teslim etti", r ? r.name : tr("Tayfa")), tr("+{0} altın · {1}/{2}", gain, Math.min(this.delivered, this.quota), this.quota));
      this.makoActs.Yes?.reset().setLoop(THREE.LoopOnce, 1).play();
    }
  }
  // kaptan: günü bitir → yeni gün (aynı koşu)
  nextDay() {
    if (this.phase !== 'hunt' || this.delivered < this.quota) return;
    this.phase = 'next'; this.dirty = true;
    const carry = { day: this.day + 1, wallet: this.wallet, total: this.total, up: this.up };
    if (this.G.net?.active) this.G.net.sendQuestNow?.();
    this.G.newDay(carry);
  }

  // ---- ağ ----
  // kaptan → herkes: sefer durumu
  snapshot() {
    return {
      seed: this.seed, ph: this.phase, dl: this.delivered, day: this.day, wal: this.wallet, tot: this.total, up: this.up, why: this.why, dt: r2(this.dayT), dug: this.dug ? 1 : 0, gt: this.goldTriggered ? 1 : 0, so: this.skullOnShip ? 1 : 0,
      it: this.items.map((it) => [it.id, it.where, r2(it.pos.x), r2(it.pos.y), r2(it.pos.z), it.float ? 1 : 0, it.onPedestal ? 1 : 0, it.holder, it.kind]),
      ms: this.missions.snapshot(),
      bj: this.casino.snapshot(),
    };
  }
  applySnapshot(s) {
    const G = this.G, me = this.me(), now = this.clock;
    // yeni gün: kaptan bir sonraki güne geçti
    if (s.day > this.day) { G.newDay({ day: s.day, wallet: s.wal, total: s.tot, up: s.up }); return; }
    if (s.wal !== undefined) this.wallet = s.wal; if (s.tot !== undefined) this.total = s.tot; if (s.up) this.up = s.up;
    this.dayT = s.dt; this.goldTriggered = !!s.gt; this.skullOnShip = !!s.so;
    if (s.dl > this.delivered || !this.pend.size) this.delivered = s.dl;
    if (s.dug && !this.dug) this.unearthFx();
    if (s.ph !== this.phase) {
      if (s.ph === 'hunt' && this.phase === 'intro') { this.hasMap = true; this.phase = 'hunt'; G.toast(tr("Barbarossa haritayı verdi"), tr("M ile haritaya bak")); }
      else if (s.ph === 'lost') this.finish(false, s.why);
    }
    const ids = new Set();
    this.missions.applySnapshot(s.ms);
    this.casino.applySnapshot(s.bj);
    for (const [id, where, x, y, z, fl, ped, holder, knd] of s.it) {
      ids.add(id);
      if (this.pend.has(id) && now - this.pend.get(id) < 1.5) continue; // kendi isteğimiz yolda
      this.pend.delete(id);
      let it = this.items.find((i) => i.id === id);
      if (!it) {
        const kind = knd || (id === 'skull' ? 'skull' : id === 'gold' ? 'goldchest' : id.includes('chest') ? 'chest' : 'bag');
        it = this.spawnItem(kind, V(x, y, z), false, id);
        if (id === 'chest' && where === 'world') it.rising = 0.9;
        if (fl) it.float = true;
      }
      it.onPedestal = !!ped;
      const mine = P_held(G, it);
      if (where === 'held') {
        if (holder === me) { if (!mine) { /* kaptan bize verdi ama elimizde yok: geri bırak */ this.drop1(it); } continue; }
        if (mine) { this.releaseLocal(); G.toast(tr("Kaptırdın!"), tr("{0} senden önce aldı", G.net.remotes.get(holder)?.name || tr("Biri"))); }
        if (it.where !== 'held' || it.holder !== holder) { it.holder = holder; this.setWhere(it, 'held', V(x, y, z)); }
      } else {
        if (mine) this.releaseLocal();
        if (it.where !== where || it.pos.distanceToSquared(V(x, y, z)) > 0.01) { it.float = !!fl; this.setWhere(it, where, V(x, y, z)); }
      }
    }
    for (const it of [...this.items]) if (!ids.has(it.id) && !(this.pend.has(it.id) && now - this.pend.get(it.id) < 1.5)) { if (P_held(G, it)) this.releaseLocal(); this.removeItem(it); }
  }
  drop1(it) { this.G.net.send('q', { a: 'drop', id: it.id, w: 'world', p: [r2(it.pos.x), r2(it.pos.y), r2(it.pos.z)], f: 0 }); }
  // kaptan: istemci isteği
  onAction(m, from) {
    const it = m.id ? this.items.find((i) => i.id === m.id) : null;
    switch (m.a) {
      case 'talk': if (this.phase === 'intro') { this.phase = 'hunt'; this.hasMap = true; this.dirty = true; this.G.toast(tr("Barbarossa haritayı verdi"), tr("M ile haritaya bak")); } break;
      case 'pick': if (it) this.applyPick(it, from); this.dirty = true; break;
      case 'drop': if (it && (it.where !== 'held' || it.holder === from)) this.applyDrop(it, m.w, V(...m.p), !!m.f); this.dirty = true; break;
      case 'deliver': if (this.phase === 'hunt') this.applyDeliver(it && it.holder === from ? it : null, m.gold || 0, from); break;
      case 'unearth': this.unearth(); break;
      case 'endday': this.nextDay(); break;
      case 'buy': this.G.shop.apply(m.k, from); break;
      case 'take': if (it && it.where !== 'gone') { this.removeItem(it); this.dirty = true; } break;
      case 'm': this.missions.apply(m.op, m.arg, from); break;
      case 'bj': this.casino.apply(m.op, m.arg, from); break;
      case 'hook': if (it && it.where === 'world') this.applyDrop(it, 'ship', V(...m.p), false); break;
    }
  }
  dispose() {
    for (const o of this.objs) o.removeFromParent();
    for (const it of this.items) { it.obj.removeFromParent(); it.beam?.removeFromParent(); }
    this.missions?.dispose();
    this.casino?.dispose();
    if (this.G.player.held === 'loot') this.releaseLocal();
  }

  say(lines) { this.talkQ = [...lines]; this.talkT = 0; this.nextLine(); }
  nextLine() {
    const el = $('#talk');
    if (!this.talkQ.length) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.querySelector('p').textContent = this.talkQ.shift();
    this.talkT = 4.5;
  }

  finish(win, why = 'sunset') {
    const G = this.G;
    if (this.phase === 'lost') return;
    this.phase = win ? 'won' : 'lost'; this.why = why;
    this.dirty = true;
    this.say(why === 'sunk' ? LINES.sunk : LINES.lose);
    const el = $('#end');
    el.querySelector('h2').textContent = why === 'sunk' ? tr("Gemi battı!") : tr("İskeleden yürü!");
    el.querySelector('p').innerHTML = `${why === 'sunk' ? tr("Gemi dibi boyladı, koşu bitti.") : tr("Güneş battı; taksit eksik kaldı ({0} / {1}).", this.delivered, this.quota)}<br>`
      + tr("<b>{0}</b> gün taksit ödendi · toplam <b>{1}</b> altın teslim edildi.", this.day - 1, this.total);
    setTimeout(() => { el.style.display = 'flex'; document.exitPointerLock?.(); G.playing = false; }, 1800);
    if (win) G.sfx.fixDone(); else G.sfx.sinkJingle();
  }

  // ---- güncelleme ----
  update(dt, t) {
    const G = this.G, P = G.player;
    this.clock += dt;
    this.makoMixer.update(dt);
    // Mako oyuncuya döner
    const mp = this.mako.position;
    const pp = this.players().map((q) => q.p).sort((a, b) => a.distanceTo(mp) - b.distanceTo(mp))[0];
    if (pp.distanceTo(mp) < 14) {
      const want = Math.atan2(pp.x - mp.x, pp.z - mp.z);
      const d = Math.atan2(Math.sin(want - this.mako.rotation.y), Math.cos(want - this.mako.rotation.y));
      this.mako.rotation.y += d * Math.min(1, dt * 3);
    }
    // konuşma
    if (this.talkT > 0) { this.talkT -= dt; if (this.talkT <= 0) this.nextLine(); }
    // zaman (çok oyunculuda kaptan sayar)
    const auth = this.auth();
    if (this.phase === 'hunt') {
      this.dayT += dt;
      if (auth && this.dayT >= this.dayLen) { if (this.delivered >= this.quota) this.nextDay(); else this.finish(false, 'sunset'); }
    }
    G.setDaylight(Math.min(1, this.dayT / this.dayLen));
    // ganimetler: yükselen sandık, yüzen ganimet, kafatası parlaması
    for (const it of this.items) {
      if (it.rising > 0) { it.rising = Math.max(0, it.rising - dt * 1.2); it.obj.position.y = it.pos.y + it.def.lift - it.rising; }
      if (it.where === 'world' && it.float) { it.obj.position.y = waterHeight(it.pos.x, it.pos.z, t) - 0.15; it.obj.rotation.z = Math.sin(t * 1.3) * 0.15; }
      // denizdeki ganimet ve nadirlikli eşyalar: uzaktan görünen ışık sütunu (nadirlik renginde)
      const beam = it.where === 'world' && (it.float || it.def.rar !== undefined);
      if (beam && !it.beam) { it.beam = makeBeam(it.def.rar !== undefined ? RARITY[it.def.rar].color : '#ffd76a', it.float ? 26 : 9); this.G.scene.add(it.beam); }
      if (it.beam) {
        if (!beam) { it.beam.removeFromParent(); it.beam = null; }
        else { it.beam.position.set(it.pos.x, it.obj.position.y, it.pos.z); it.beam.material.opacity = 0.22 + Math.sin(t * 3) * 0.06; }
      }
    }
    const sk = this.skull;
    const glow = sk.where === 'world' || sk.where === 'held' ? 1 : 0;
    this.skullLight.intensity = sk.onPedestal ? 3 + Math.sin(t * 3) * 1.2 : 0;
    for (const m of this.skullMats) m.emissiveIntensity = glow * (0.6 + Math.sin(t * 4) * 0.4);
    if (sk.where === 'world' && Math.random() < dt * 4) G.combat.vfx.burstSparks(sk.obj.position.clone().add(V(rnd(-0.2, 0.2), 0.1, rnd(-0.2, 0.2))), { n: 1, color: '#c58bff', speed: 0.8, len: 0.15, width: 0.03, life: 0.8, gravity: -1.5 });
    // avcılar: kafatası gemide değilse ve öldüyse yeniden doğar (kaptan hesaplar)
    this.hunters = this.hunters.filter((h) => !h.remove);
    const holder = this.skullHolder();
    if (auth && holder && !this.hunters.some((h) => !h.dead)) {
      this.hunterCool -= dt;
      const hp = this.posOf(holder);
      const r = G.net?.remotes.get(holder);
      const onLand = holder === this.me() ? P.mode === 'world' : r && r.mode === 1;
      const onSkullIsl = hp && onLand && Math.hypot(hp.x - this.skullIsl.x, hp.z - this.skullIsl.z) < this.skullIsl.shore * 1.1;
      if (this.hunterCool <= 0 && onSkullIsl) { this.summonHunters(hp); this.hunterCool = 10; G.toast(tr("Kafasız geri döndü!"), tr("Kafatası gemiye ulaşana kadar peşini bırakmaz")); }
    }
    // akşam olunca oyuncuların bulunduğu adalarda başıboş iskeletler
    const k = this.dayT / this.dayLen;
    const players = this.players();
    if (auth && this.phase === 'hunt' && k > 0.65) {
      this.nightCool -= dt;
      const alive = G.combat.enemies.filter((e) => !e.dead && !e.hunter).length;
      const pl = players.find((q) => q.land && G.world.islands.some((i) => i !== G.world.named.port && Math.hypot(q.p.x - i.x, q.p.z - i.z) < i.shore));
      if (pl && this.nightCool <= 0 && alive < 1 + players.length) {
        const isl = G.world.islands.find((i) => i !== G.world.named.port && Math.hypot(pl.p.x - i.x, pl.p.z - i.z) < i.shore);
        this.nightCool = (k > 0.85 ? 30 : 45) / Math.sqrt(players.length);
        G.combat.spawn('skeleton', { isl, at: pl.p, dmin: 9, dmax: 14 });
        if (k > 0.8 && Math.random() < 0.5) G.combat.spawn('headless', { isl, at: pl.p, dmin: 9, dmax: 14 });
      }
    }
    // sis perdesi: tayfanın gördüğü her yer açılır
    this.revealT -= dt;
    if (this.revealT <= 0) {
      this.revealT = 0.5;
      for (const q of players) this.reveal(q.p, q.land ? 110 : 150);
    }
    this.missions.update(dt, t);
    this.casino.update(dt, t, this.G.input);
    if (this.mapOpen && (this._mapT = (this._mapT || 0) - dt) < 0) { this._mapT = 0.25; this.drawMap(); }
    this.hud();
  }

  // tüm oyuncular: dünya konumu, karada mı
  players() {
    const G = this.G, P = G.player;
    const list = [{ id: this.me(), p: P.mode === 'ship' ? G.ship.root.localToWorld(P.p.clone()) : P.p.clone(), land: P.mode === 'world' && !P.inWater && P.p.y > -10 }];
    if (G.net?.active) for (const r of G.net.remotes.values()) if (r.has) { const w = r.worldPos(); list.push({ id: r.id, p: w, land: r.mode === 1 && !r.inWater && !r.dead && w.y > -10 }); }
    return list;
  }

  // ---- arayüz ----
  ui() {
    if (document.getElementById('talk')) return;
    const talk = document.createElement('div'); talk.id = 'talk';
    talk.innerHTML = tr("<b>Barbarossa</b><p></p>");
    const map = document.createElement('div'); map.id = 'map';
    map.innerHTML = tr("<canvas width=\"760\" height=\"560\"></canvas><small>M: kapat</small>");
    const end = document.createElement('div'); end.id = 'end';
    end.innerHTML = tr("<div class=\"box\"><h2></h2><p></p><button>Yeniden dene</button></div>");
    end.querySelector('button').addEventListener('click', () => location.reload());
    document.getElementById('hud').append(talk, map);
    document.body.append(end);
  }
  toggleMap() {
    if (!this.hasMap) { this.G.toast(tr("Haritan yok"), tr("Önce iskeledeki Barbarossa ile konuş")); return; }
    this.mapOpen = !this.mapOpen;
    $('#map').style.display = this.mapOpen ? 'flex' : 'none';
    if (this.mapOpen) { this.drawMap(); this.G.sfx.sail(); }
  }
  hud() {
    const G = this.G;
    const left = Math.max(0, this.dayLen - this.dayT);
    const mm = Math.floor(left / 60), ss = Math.floor(left % 60).toString().padStart(2, '0');
    const done = (b) => (b ? 'ok' : '');
    const lines = [];
    if (this.phase === 'intro') lines.push(['', tr("İskeledeki Barbarossa ile konuş")]);
    else {
      lines.push(['info', tr("<b>{0}. gün</b> · taksit <b>{1} / {2}</b>{3}", this.day, Math.min(this.delivered, this.quota), this.quota, this.delivered >= this.quota ? ' ✓' : '')]);
      lines.push(['info', tr("Kasa: <b>{0}</b> altın <small>(dükkânda harca)</small>", this.wallet)]);
      lines.push(['info', tr("Gün batımına: <b>{0}:{1}</b>", mm, ss)]);
      if (G.combat.gold > 0) lines.push(['info', tr("Kesende: <b>{0}</b> altın", G.combat.gold)]);
      const Gl = G.goals;
      if (!Gl.done) {
        lines.push([done(Gl.anchor), tr("Çapayı kaldır (pruvadaki direk)")]);
        lines.push([done(Gl.sails), tr("Yelkenleri aç (direklerin dibi)")]);
        lines.push([done(Gl.wheel), tr("Dümene geç (kıç güverte)")]);
      }
      // adalar: durum özeti + bulunduğun adanın adımları
      const M = this.missions, P = G.player;
      const wp = P.mode === 'ship' ? G.ship.root.localToWorld(P.p.clone()) : P.p;
      const here = M.islandOf(wp);
      const ISL = [['palm', tr("Palmiye Adası"), tr("kolay")], ['skull', tr("Kafatası Adası"), tr("bulmaca")], ['bar', tr("Fırtına Burnu"), tr("savunma")], ['shark', tr("Köpekbalığı Resifi"), tr("kamp baskını")], ['big', tr("Uçurum Adası"), tr("zindan")]];
      for (const [k, name, tag] of ISL) {
        const st = M.status(k);
        lines.push([st === 2 ? 'ok' : k === here ? 'here' : 'isl', `${name} <small>· ${tag}</small>${st === 1 ? tr(" <small>· sürüyor</small>") : ''}`]);
        if (k === here && st !== 2) for (const [c, t] of M.lines(k)) lines.push([c + ' sub', t]);
      }
      lines.push(['info', tr("Ganimeti gemiyle limana getir, Barbarossa’ya teslim et")]);
    }
    const html = tr("<b>Haraç</b><ul>{0}</ul>", lines.map(([c, t]) => `<li class="${c}">${t}</li>`).join(''));
    const el = $('#goals');
    if (el._q !== html) { el.innerHTML = html; el._q = html; el.style.opacity = 1; }
  }

  drawFog(g, W, H, px, pz, sc) {
    if (!this.fogCv) {
      this.fogCv = document.createElement('canvas'); this.fogCv.width = W; this.fogCv.height = H;
      // bulut dokusu bir kez üretilir
      const t = document.createElement('canvas'); t.width = W; t.height = H;
      const tg = t.getContext('2d');
      tg.fillStyle = '#cdb68a'; tg.fillRect(0, 0, W, H);
      for (let i = 0; i < 260; i++) {
        const x = Math.random() * W, y = Math.random() * H, r = 20 + Math.random() * 60;
        const gr = tg.createRadialGradient(x, y, 0, x, y, r);
        const a = 0.05 + Math.random() * 0.08, light = Math.random() < 0.5;
        gr.addColorStop(0, light ? `rgba(240,226,190,${a})` : `rgba(140,110,60,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
        tg.fillStyle = gr; tg.beginPath(); tg.arc(x, y, r, 0, Math.PI * 2); tg.fill();
      }
      tg.strokeStyle = 'rgba(110,80,40,0.25)'; tg.lineWidth = 1.5;
      for (let i = 0; i < 40; i++) { // dalgalı "bilinmeyen sular" çizgileri
        const x = Math.random() * W, y = Math.random() * H;
        tg.beginPath(); tg.moveTo(x, y); tg.bezierCurveTo(x + 10, y - 6, x + 20, y + 6, x + 30, y); tg.stroke();
      }
      this.fogTex = t;
    }
    const f = this.fogCv.getContext('2d');
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, W, H); f.drawImage(this.fogTex, 0, 0);
    f.globalCompositeOperation = 'destination-out';
    const c = this.cell, r = c * sc * 1.8;
    for (let j = 0; j < this.fh; j++) for (let i = 0; i < this.fw; i++) {
      if (!this.seen[j * this.fw + i]) continue;
      const X = px(this.mb.x0 + (i + 0.5) * c), Z = pz(this.mb.z0 + (j + 0.5) * c);
      const gr = f.createRadialGradient(X, Z, r * 0.3, X, Z, r);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = gr; f.fillRect(X - r, Z - r, r * 2, r * 2);
    }
    g.drawImage(this.fogCv, 0, 0);
  }

  drawMap(cv = $('#map canvas')) {
    const g = cv.getContext('2d');
    if (!this.hasMap) {
      g.fillStyle = '#ead6a6'; g.fillRect(0, 0, cv.width, cv.height);
      g.fillStyle = '#4a2f12'; g.font = '40px "Pirata One", serif'; g.textAlign = 'center';
      g.fillText(tr("Boş parşömen"), cv.width / 2, cv.height / 2 - 10);
      g.font = '24px Nunito, sans-serif'; g.fillText(tr("Haritayı Barbarossa’dan al"), cv.width / 2, cv.height / 2 + 30);
      return;
    }
    const W = cv.width, H = cv.height, G = this.G;
    // parşömen
    g.fillStyle = '#ead6a6'; g.fillRect(0, 0, W, H);
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.7);
    vg.addColorStop(0, 'rgba(120,80,30,0)'); vg.addColorStop(1, 'rgba(120,80,30,0.45)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    // ölçek: tüm adalar
    const { x0, x1, z0, z1 } = this.mb;
    const sc = Math.min((W - 40) / (x1 - x0), (H - 40) / (z1 - z0));
    const ox = (W - (x1 - x0) * sc) / 2, oz = (H - (z1 - z0) * sc) / 2;
    const px = (x) => ox + (x - x0) * sc, pz = (z) => oz + (z - z0) * sc;
    g.strokeStyle = 'rgba(90,60,20,0.15)'; g.lineWidth = 1;
    for (let x = Math.ceil(x0 / 200) * 200; x <= x1; x += 200) { g.beginPath(); g.moveTo(px(x), 0); g.lineTo(px(x), H); g.stroke(); }
    for (let z = Math.ceil(z0 / 200) * 200; z <= z1; z += 200) { g.beginPath(); g.moveTo(0, pz(z)); g.lineTo(W, pz(z)); g.stroke(); }
    const names = new Map([[G.world.named.port, tr("Liman")], [G.world.named.palm, tr("Palmiye Adası")], [G.world.named.skull, tr("Kafatası Adası")], [G.world.named.bar, tr("Fırtına Burnu")], [G.world.named.big, tr("Uçurum Adası")], [G.world.named.shark, tr("Köpekbalığı Resifi")], [G.world.named.casino, tr("Kumar Koyu")]]);
    for (const isl of G.world.islands) {
      g.beginPath();
      for (let k = 0; k <= 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        let r = isl.shore * 1.1;
        for (; r > 0; r -= 1) if (isl.heightAt(isl.x + Math.cos(a) * r, isl.z + Math.sin(a) * r) > 0) break;
        const X = px(isl.x + Math.cos(a) * r), Z = pz(isl.z + Math.sin(a) * r);
        if (k === 0) g.moveTo(X, Z); else g.lineTo(X, Z);
      }
      g.closePath();
      g.fillStyle = '#d2b06d'; g.fill();
      g.strokeStyle = '#7a5528'; g.lineWidth = 2; g.stroke();
      const n = names.get(isl);
      if (n && this.seenAt(isl.x, isl.z)) (this._labels ||= []).push([n, px(isl.x), pz(isl.z) - isl.shore * sc - 8]);
    }
    // resifler
    g.fillStyle = '#6b5a40';
    for (const c of G.world.shipColliders) if (!c.island) { g.beginPath(); g.arc(px(c.x), pz(c.z), Math.max(2, c.r * sc), 0, Math.PI * 2); g.fill(); }
    // sis perdesi, sonra görülen adaların isimleri
    this.drawFog(g, W, H, px, pz, sc);
    g.fillStyle = '#4a2f12'; g.font = '20px "Pirata One", serif'; g.textAlign = 'center';
    for (const [n, X, Z] of this._labels || []) g.fillText(n, X, Z);
    this._labels = [];
    // X
    if (!this.dug) {
      const X = px(this.dig.x), Z = pz(this.dig.z);
      g.strokeStyle = '#c0261d'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(X - 9, Z - 9); g.lineTo(X + 9, Z + 9); g.moveTo(X + 9, Z - 9); g.lineTo(X - 9, Z + 9); g.stroke();
    }
    // kafatası işareti
    if (this.skull.onPedestal) {
      const X = px(this.skull.pos.x), Z = pz(this.skull.pos.z);
      g.fillStyle = '#3b1d56'; g.beginPath(); g.arc(X, Z - 2, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ead6a6'; g.fillRect(X - 4, Z - 4, 3, 3); g.fillRect(X + 1, Z - 4, 3, 3);
    }
    // gemi ve oyuncu
    const S = G.ship;
    const sx = px(S.pos.x), sz = pz(S.pos.z), f = S.forward(V());
    g.save(); g.translate(sx, sz); g.rotate(Math.atan2(f.z, f.x));
    g.fillStyle = '#1d3b4a'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-9, -6); g.lineTo(-9, 6); g.closePath(); g.fill();
    g.restore();
    const P = G.player;
    const pw = P.mode === 'ship' ? S.root.localToWorld(P.p.clone()) : P.p;
    if (G.net?.active) for (const r of G.net.remotes.values()) {
      if (!r.has) continue;
      const q = r.worldPos();
      g.fillStyle = '#1d6b8a'; g.beginPath(); g.arc(px(q.x), pz(q.z), 4, 0, Math.PI * 2); g.fill();
      g.font = '14px Nunito, sans-serif'; g.textAlign = 'center'; g.fillText(r.name, px(q.x), pz(q.z) - 8);
    }
    for (const p of G.naval?.pirates || []) {
      if (p.sinkT > 0 || !this.seenAt(p.pos.x, p.pos.z)) continue;
      const f = p.forward();
      g.save(); g.translate(px(p.pos.x), pz(p.pos.z)); g.rotate(Math.atan2(f.z, f.x));
      g.fillStyle = '#8a1c14'; g.beginPath(); g.moveTo(11, 0); g.lineTo(-8, -6); g.lineTo(-8, 6); g.closePath(); g.fill();
      g.restore();
    }
    g.fillStyle = '#c0261d'; g.beginPath(); g.arc(px(pw.x), pz(pw.z), 4, 0, Math.PI * 2); g.fill();
    // pusula
    const cx = W - 60, cy = 60;
    g.strokeStyle = '#4a2f12'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 30, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#4a2f12'; g.font = '18px "Pirata One", serif'; g.textAlign = 'center';
    g.fillText(tr("K"), cx, cy - 36); g.fillText(tr("G"), cx, cy + 48); g.fillText(tr("D"), cx + 44, cy + 6); g.fillText(tr("B"), cx - 44, cy + 6);
    g.beginPath(); g.moveTo(cx, cy - 26); g.lineTo(cx - 6, cy); g.lineTo(cx + 6, cy); g.closePath(); g.fill();
    g.fillStyle = '#4a2f12'; g.font = '26px "Pirata One", serif'; g.textAlign = 'left';
    g.fillText(tr("Barbarossa’nın haritası"), 24, H - 22);
  }
}
