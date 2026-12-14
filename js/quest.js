// Sefer döngüsü: Mako'dan iş al → haritadaki sandığı kaz / lanetli kafatasını kap → gemiye taşı →
// limana dön → Mako'ya teslim et. Gün batana kadar kotayı tutturamazsan iskeleden yürürsün.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { waterHeight } from './ocean.js';
import { SHIP } from './ship.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const $ = (s) => document.querySelector(s);

// vm: kamera uzayında taşıma pozu (p: konum, s: ölçek, w: eller arası, hy: el yüksekliği)
export const ITEMS = {
  chest: { model: 'Prop_Chest_Closed', name: 'Sandık', value: 120, slow: 0.62, scale: 0.6, lift: 0.012, vm: { s: 0.27, p: [0, -0.5, -0.62], w: 0.2, hy: 0.06 } },
  goldchest: { model: 'Prop_Chest_Gold', name: 'Altın sandık', value: 200, slow: 0.5, scale: 0.5, lift: 0.01, vm: { s: 0.2, p: [0, -0.52, -0.64], w: 0.19, hy: 0.06 } },
  skull: { model: 'Prop_Skull', name: 'Lanetli kafatası', value: 150, slow: 0.95, scale: 0.75, lift: 0.19, cursed: true, vm: { s: 0.42, p: [0.1, -0.3, -0.46], oneHand: true, ry: Math.PI } },
  bag: { model: 'Prop_GoldBag', name: 'Altın kesesi', value: 40, slow: 0.92, scale: 0.6, lift: 0.02, vm: { s: 0.32, p: [0.12, -0.42, -0.46], oneHand: true } },
};

const LINES = {
  intro: [
    'Vay vay… borçlu tayfam sonunda uyanmış.',
    'Gün batana kadar bana 300 altın getireceksiniz. Getirmezseniz iskeleden yürürsünüz.',
    'Al şu haritayı (M). Palmiye adasında gömülü bir sandık var. X’in üstünde E’ye basılı tut, kaz.',
    'Kafatası adasında bir de lanetli kafa var. Kafasız sahibi onu pek özler… Hah!',
  ],
  idle: ['Altın kokusu alamıyorum. Hadi!', 'Güneş seni beklemiyor.', 'Teslim etmek istiyorsan elinde bir şey olsun.'],
  thanks: ['Hmm… fena değil.', 'Bu bir başlangıç.', 'Şimdi konuşuyoruz!', 'Kokusu bile güzel.'],
  win: ['Haraç tamam. Bu seferlik paçayı kurtardınız.'],
  lose: ['Güneş battı, kesem boş. İskeleye buyurun!'],
};

export class Quest {
  constructor(game, A) {
    this.G = game; this.A = A;
    const W = game.world;
    this.items = [];
    this.phase = 'intro';
    this.quota = 300; this.delivered = 0;
    this.dayLen = 16 * 60; this.dayT = 0;
    this.hasMap = false; this.mapOpen = false;
    this.hunters = []; this.hunterCool = 0; this.skullOnShip = false;
    this.nightCool = 20;
    this.talkQ = []; this.talkT = 0;
    this.goldTriggered = false;

    // Mako
    const g = A.models.Characters_Mako;
    this.mako = SkeletonUtils.clone(g.scene);
    this.mako.scale.setScalar(1.35);
    this.mako.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.mako.position.copy(W.port.mako);
    this.mako.rotation.y = Math.atan2(W.port.u.x, W.port.u.z);
    this.makoMixer = new THREE.AnimationMixer(this.mako);
    this.makoActs = {};
    for (const c of g.animations) this.makoActs[c.name] = this.makoMixer.clipAction(c);
    this.makoActs.Idle?.play();
    game.scene.add(this.mako);

    // Palmiye adasında kazı noktası
    const palm = W.named.palm;
    this.digIsl = palm;
    this.dig = this.pickSpot(palm, 0.2, 0.6);
    this.dug = false;
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ color: '#d4b373', roughness: 1, flatShading: true }));
    mound.scale.set(1.0, 0.22, 1.0);
    mound.position.copy(this.dig);
    mound.receiveShadow = true;
    game.scene.add(mound);
    this.mound = mound;

    // Kafatası adası: kaide üstünde lanetli kafa + altın sandık
    const sk = W.named.skull;
    this.skullIsl = sk;
    const ped = this.pickSpot(sk, 0.18, 0.35, 4);
    const rock = A.clone('Environment_Rock_3'); rock.scale.setScalar(0.9); rock.position.copy(ped); game.scene.add(rock);
    const rb = new THREE.Box3().setFromObject(rock);
    this.skullHome = ped.clone();
    this.skull = this.spawnItem('skull', V(ped.x, rb.max.y, ped.z));
    this.skull.onPedestal = true;
    this.skullLight = new THREE.PointLight('#b35cff', 0, 9);
    this.skullLight.position.copy(ped).add(V(0, rb.max.y - ped.y + 0.6, 0));
    game.scene.add(this.skullLight);
    this.skullMats = [];
    this.skull.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#7a2bd1'); this.skullMats.push(o.material); } });
    this.goldChest = this.spawnItem('goldchest', this.pickSpot(sk, 0.35, 0.6, 3), true);

    // keseler
    for (const isl of [palm, sk, W.named.bar]) this.spawnItem('bag', this.pickSpot(isl, 0.15, 0.65, 2), true);

    // sis perdesi: 20 m'lik hücreler, gezildikçe açılır
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const i of W.islands) { x0 = Math.min(x0, i.x - i.r - 120); x1 = Math.max(x1, i.x + i.r + 120); z0 = Math.min(z0, i.z - i.r - 120); z1 = Math.max(z1, i.z + i.r + 120); }
    this.mb = { x0, x1, z0, z1 };
    this.cell = 20;
    this.fw = Math.ceil((x1 - x0) / this.cell); this.fh = Math.ceil((z1 - z0) / this.cell);
    this.seen = new Uint8Array(this.fw * this.fh);
    this.reveal(W.port.end, 170);
    this.revealT = 0;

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

  pickSpot(isl, f0, f1, clear = 2.5) {
    const cols = this.G.world.propColliders;
    for (let i = 0; i < 200; i++) {
      const a = Math.random() * Math.PI * 2, d = isl.shore * rnd(f0, f1);
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      const h = isl.heightAt(x, z);
      if (h < 0.8) continue;
      if (cols.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + clear)) continue;
      return V(x, h, z);
    }
    return V(isl.x + 3, isl.heightAt(isl.x + 3, isl.z), isl.z);
  }

  // ---- ganimet nesneleri ----
  spawnItem(kind, pos, onGround = false) {
    const def = ITEMS[kind];
    const obj = this.A.clone(def.model);
    obj.scale.setScalar(def.scale);
    this.G.scene.add(obj);
    const it = { kind, def, obj, where: 'world', pos: pos.clone(), float: false };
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
    if (where === 'ship') this.G.ship.root.add(it.obj);
    else if (where === 'world') this.G.scene.add(it.obj);
    else it.obj.removeFromParent();
    this.place(it);
  }
  held() { const P = this.G.player; return P.held === 'loot' ? P.heldItem : null; }
  cursedHeld() { return this.held()?.def.cursed; }
  skullGuardPos() { const s = this.skull; return s && s.where === 'world' ? s.pos : this.skullHome; }

  pickUp(it) {
    const G = this.G, P = G.player;
    if (P.held) return;
    P.held = 'loot'; P.heldItem = it; P.carry = it.def.slow;
    it.onPedestal = false;
    this.setWhere(it, 'held', it.pos);
    // viewmodel kopyası
    if (P.items.loot) P.items.loot.removeFromParent();
    const vm = this.A.clone(it.def.model);
    vm.scale.setScalar(it.def.vm.s);
    vm.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; if (it.def.cursed) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#5a1fa0'); } } });
    vm.userData.vm = it.def.vm;
    P.items.loot = vm; P.vmRoot.add(vm);
    P.activity = { kind: 'grab', t: 0 };
    G.sfx.pickup(); if (it.def.slow < 0.8) G.sfx.heavy?.();
    if (it.def.cursed) {
      this.skullOnShip = false;
      if (!this.hunters.some((h) => !h.dead)) this.summonHunters();
      G.toast('Lanetli kafatası!', 'Kafasız sahibi seni kovalayacak. Gemiye koş!');
    }
    if (it.kind === 'goldchest' && !this.goldTriggered) {
      this.goldTriggered = true;
      for (let i = 0; i < 2; i++) G.combat.spawn('skeleton', { isl: this.skullIsl, at: it.pos, dmin: 5, dmax: 9 });
      G.toast('Bekçiler uyandı!', 'Sandığı bırak (Q) ve savaş, ya da kaç');
    }
  }
  drop() {
    const G = this.G, P = G.player, it = P.heldItem;
    if (!it) return;
    P.held = null; P.heldItem = null; P.carry = 1;
    if (P.items.loot) { P.items.loot.removeFromParent(); delete P.items.loot; }
    const fwd = V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    if (P.mode === 'ship') {
      const local = P.p.clone().addScaledVector(fwd, 0.7); local.y = P.p.y;
      this.setWhere(it, 'ship', local);
      if (it.def.cursed) this.skullAboard();
    } else {
      const p = P.p.clone().addScaledVector(fwd, 0.7);
      const g = G.world.groundHeight(p.x, p.z);
      const h = waterHeight(p.x, p.z, G.t);
      it.float = g < h - 0.3;
      p.y = it.float ? h : g;
      this.setWhere(it, 'world', p);
    }
    G.sfx.drop();
  }

  // ---- kafasız avcılar ----
  summonHunters() {
    const n = this.dayT / this.dayLen > 0.5 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const e = this.G.combat.spawn('headless', { isl: this.skullIsl, at: this.G.player.p, dmin: 6, dmax: 10, hunter: true });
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
    this.G.toast('Lanet dindi', 'Kafatası gemide. Kafasız avcı toza dönüştü.');
  }

  // ---- etkileşimler ----
  interactables() {
    const G = this.G, P = G.player, list = [];
    // Mako
    list.push({
      id: 'mako', world: this.mako.position.clone().add(V(0, 1.6, 0)), r: 1.2, reach: 3.8,
      text: this.phase === 'intro' ? '<b>[E]</b> Mako ile konuş'
        : P.held === 'loot' ? `<b>[E]</b> Teslim et: ${P.heldItem.def.name} <b>+${P.heldItem.def.value}</b>`
          : G.combat.gold > 0 ? `<b>[E]</b> Kesendeki <b>${G.combat.gold}</b> altını ver` : '<b>[E]</b> Mako',
      press: () => this.talk(),
    });
    // kazı
    if (!this.dug && P.mode === 'world' && !P.held) {
      list.push({
        id: 'dig', world: this.dig.clone().add(V(0, 0.2, 0)), r: 1.0, reach: 3.2,
        text: this.hasMap ? '<b>[E basılı]</b> Kaz' : '<b>[E basılı]</b> Kaz (burada bir şey var gibi)', holdable: true,
        hold: (dt, h) => {
          h.p = (h.p || 0) + dt / 2.6; P.activity.kind = 'dig';
          h.snd = (h.snd || 0) - dt;
          if (h.snd < 0) {
            h.snd = 0.3; G.sfx.dig?.();
            G.combat.vfx.burstChunks(this.dig.clone().add(V(0, 0.2, 0)), { n: 5, color: '#d9bf86', size: 0.06, speed: 2, up: 3 });
          }
          if (h.p >= 1) { this.unearth(); P.activity = { kind: 'idle', t: 0 }; }
          return h.p;
        },
      });
    }
    // yerdeki / güvertedeki ganimet
    if (!P.held) {
      for (const it of this.items) {
        if (it.where === 'held') continue;
        const e = { id: it, r: 0.7, reach: 3.0, text: `<b>[E]</b> ${it.def.name} al <b>(${it.def.value})</b>`, press: () => this.pickUp(it) };
        if (it.where === 'ship') e.local = it.pos.clone().add(V(0, 0.35, 0));
        else e.world = it.obj.position.clone().add(V(0, 0.3, 0));
        list.push(e);
      }
    }
    return list;
  }

  unearth() {
    const G = this.G;
    this.dug = true;
    this.mound.removeFromParent();
    const p = this.dig.clone();
    const it = this.spawnItem('chest', p.clone().add(V(0, -0.9, 0)));
    it.rising = 0.9;
    G.combat.vfx.puff(p.clone().add(V(0, 0.3, 0)), { n: 14, color: '#e6d09a', size: 0.45, spread: 2, rise: 0.6 });
    G.combat.vfx.burstChunks(p.clone().add(V(0, 0.3, 0)), { n: 30, color: '#d9bf86', size: 0.08, speed: 4, up: 4 });
    G.sfx.rise?.();
    G.toast('Sandık bulundu!', 'Ama kum kıpırdıyor…');
    // pusu: uyuyan iskeletler
    for (let i = 0; i < 3; i++) G.combat.queueSpawn?.(0.8 + i * 0.6, 'skeleton', { isl: this.digIsl, at: p, dmin: 5, dmax: 9 });
  }

  talk() {
    const G = this.G, P = G.player;
    G.sfx.mako?.();
    if (this.phase === 'intro') {
      this.say(LINES.intro);
      this.phase = 'hunt'; this.hasMap = true;
      return;
    }
    if (this.phase !== 'hunt') return;
    let gain = 0;
    if (P.held === 'loot') {
      const it = P.heldItem;
      gain += it.def.value;
      P.held = null; P.heldItem = null; P.carry = 1;
      if (P.items.loot) { P.items.loot.removeFromParent(); delete P.items.loot; }
      this.items = this.items.filter((x) => x !== it);
      it.obj.removeFromParent();
      if (it.def.cursed) { this.skullOnShip = true; this.skullAboard(); }
    }
    if (G.combat.gold > 0) { gain += G.combat.gold; G.combat.gold = 0; }
    if (gain > 0) {
      this.delivered += gain;
      G.sfx.sell?.();
      this.makoActs.Yes?.reset().setLoop(THREE.LoopOnce, 1).play();
      if (this.delivered >= this.quota) { this.finish(true); return; }
      this.say([`${LINES.thanks[Math.floor(Math.random() * LINES.thanks.length)]} (+${gain} altın · ${this.delivered}/${this.quota})`]);
    } else this.say([LINES.idle[Math.floor(Math.random() * LINES.idle.length)]]);
  }

  say(lines) { this.talkQ = [...lines]; this.talkT = 0; this.nextLine(); }
  nextLine() {
    const el = $('#talk');
    if (!this.talkQ.length) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.querySelector('p').textContent = this.talkQ.shift();
    this.talkT = 4.5;
  }

  finish(win) {
    const G = this.G;
    this.phase = win ? 'won' : 'lost';
    this.say(win ? LINES.win : LINES.lose);
    const el = $('#end');
    el.querySelector('h2').textContent = win ? 'Haraç ödendi!' : 'İskeleden yürü!';
    el.querySelector('p').textContent = win
      ? `${this.delivered} altın teslim ettin, güneş batmadan ${Math.round((this.dayLen - this.dayT) / 60)} dk önce. Mako şimdilik memnun.`
      : `Güneş battı. Teslim edilen: ${this.delivered} / ${this.quota} altın.`;
    setTimeout(() => { el.style.display = 'flex'; document.exitPointerLock?.(); G.playing = false; }, 1800);
    if (win) G.sfx.fixDone(); else G.sfx.sinkJingle();
  }

  // ---- güncelleme ----
  update(dt, t) {
    const G = this.G, P = G.player;
    this.makoMixer.update(dt);
    // Mako oyuncuya döner
    const mp = this.mako.position;
    const pp = P.mode === 'ship' ? G.ship.root.localToWorld(P.p.clone()) : P.p;
    if (pp.distanceTo(mp) < 14) {
      const want = Math.atan2(pp.x - mp.x, pp.z - mp.z);
      const d = Math.atan2(Math.sin(want - this.mako.rotation.y), Math.cos(want - this.mako.rotation.y));
      this.mako.rotation.y += d * Math.min(1, dt * 3);
    }
    // konuşma
    if (this.talkT > 0) { this.talkT -= dt; if (this.talkT <= 0) this.nextLine(); }
    // zaman
    if (this.phase === 'hunt') {
      this.dayT += dt;
      if (this.dayT >= this.dayLen) this.finish(false);
    }
    G.setDaylight(Math.min(1, this.dayT / this.dayLen));
    // ganimetler: yükselen sandık, yüzen ganimet, kafatası parlaması
    for (const it of this.items) {
      if (it.rising > 0) { it.rising = Math.max(0, it.rising - dt * 1.2); it.obj.position.y = it.pos.y + it.def.lift - it.rising; }
      if (it.where === 'world' && it.float) { it.obj.position.y = waterHeight(it.pos.x, it.pos.z, t) - 0.15; it.obj.rotation.z = Math.sin(t * 1.3) * 0.15; }
    }
    const sk = this.skull;
    const glow = sk.where === 'world' || sk.where === 'held' ? 1 : 0;
    this.skullLight.intensity = sk.onPedestal ? 3 + Math.sin(t * 3) * 1.2 : 0;
    for (const m of this.skullMats) m.emissiveIntensity = glow * (0.6 + Math.sin(t * 4) * 0.4);
    if (sk.where === 'world' && Math.random() < dt * 4) G.combat.vfx.burstSparks(sk.obj.position.clone().add(V(rnd(-0.2, 0.2), 0.1, rnd(-0.2, 0.2))), { n: 1, color: '#c58bff', speed: 0.8, len: 0.15, width: 0.03, life: 0.8, gravity: -1.5 });
    // avcılar: kafatası gemide değilse ve öldüyse yeniden doğar
    this.hunters = this.hunters.filter((h) => !h.remove);
    if (this.cursedHeld() && !this.skullOnShip && !this.hunters.some((h) => !h.dead)) {
      this.hunterCool -= dt;
      const onSkullIsl = P.mode === 'world' && Math.hypot(P.p.x - this.skullIsl.x, P.p.z - this.skullIsl.z) < this.skullIsl.shore * 1.1;
      if (this.hunterCool <= 0 && onSkullIsl) { this.summonHunters(); this.hunterCool = 10; G.toast('Kafasız geri döndü!', 'Kafatası gemiye ulaşana kadar peşini bırakmaz'); }
    }
    // akşam olunca adalarda başıboş iskeletler
    const k = this.dayT / this.dayLen;
    if (this.phase === 'hunt' && k > 0.6 && P.mode === 'world' && !P.inWater) {
      this.nightCool -= dt;
      const isl = G.world.islands.find((i) => Math.hypot(P.p.x - i.x, P.p.z - i.z) < i.shore && i !== G.world.named.port);
      const alive = G.combat.enemies.filter((e) => !e.dead && !e.hunter).length;
      if (isl && this.nightCool <= 0 && alive < 4) {
        this.nightCool = k > 0.85 ? 14 : 24;
        G.combat.spawn('skeleton', { isl, near: true, dmin: 9, dmax: 14 });
        if (k > 0.8 && Math.random() < 0.5) G.combat.spawn(Math.random() < 0.5 ? 'headless' : 'sharky', { isl, near: true, dmin: 9, dmax: 14 });
      }
    }
    this.revealT -= dt;
    if (this.revealT <= 0) {
      this.revealT = 0.5;
      const wp = P.mode === 'ship' ? G.ship.root.localToWorld(P.p.clone()) : P.p;
      this.reveal(wp, P.mode === 'ship' ? 150 : 110);
    }
    if (this.mapOpen && (this._mapT = (this._mapT || 0) - dt) < 0) { this._mapT = 0.25; this.drawMap(); }
    this.hud();
  }

  // ---- arayüz ----
  ui() {
    const talk = document.createElement('div'); talk.id = 'talk';
    talk.innerHTML = '<b>Mako</b><p></p>';
    const map = document.createElement('div'); map.id = 'map';
    map.innerHTML = '<canvas width="760" height="560"></canvas><small>M: kapat</small>';
    const end = document.createElement('div'); end.id = 'end';
    end.innerHTML = '<div class="box"><h2></h2><p></p><button>Yeniden dene</button></div>';
    end.querySelector('button').addEventListener('click', () => location.reload());
    document.getElementById('hud').append(talk, map);
    document.body.append(end);
  }
  toggleMap() {
    if (!this.hasMap) { this.G.toast('Haritan yok', 'Önce iskeledeki Mako ile konuş'); return; }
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
    if (this.phase === 'intro') lines.push(['', 'İskeledeki Mako ile konuş']);
    else {
      lines.push(['info', `Teslim: <b>${this.delivered} / ${this.quota}</b> altın`]);
      lines.push(['info', `Gün batımına: <b>${mm}:${ss}</b>`]);
      if (G.combat.gold > 0) lines.push(['info', `Kesende: <b>${G.combat.gold}</b> altın`]);
      const Gl = G.goals;
      if (!Gl.done) {
        lines.push([done(Gl.anchor), 'Çapayı kaldır (pruvadaki direk)']);
        lines.push([done(Gl.sails), 'Yelkenleri aç (direklerin dibi)']);
        lines.push([done(Gl.wheel), 'Dümene geç (kıç güverte)']);
      }
      lines.push([done(this.dug), 'Palmiye adasındaki sandığı kaz (M: harita)']);
      lines.push([done(!this.skull.onPedestal), 'Kafatası adasındaki lanetli kafatasını al']);
      lines.push(['', 'Ganimeti gemiye taşı, limanda Mako’ya teslim et']);
    }
    const html = `<b>Haraç</b><ul>${lines.map(([c, t]) => `<li class="${c}">${t}</li>`).join('')}</ul>`;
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

  drawMap() {
    const cv = $('#map canvas'), g = cv.getContext('2d');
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
    const names = new Map([[G.world.named.port, 'Liman'], [G.world.named.palm, 'Palmiye Adası'], [G.world.named.skull, 'Kafatası Adası'], [G.world.named.bar, 'Kum Dili'], [G.world.named.big, 'Uçurum Adası']]);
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
    g.fillStyle = '#c0261d'; g.beginPath(); g.arc(px(pw.x), pz(pw.z), 4, 0, Math.PI * 2); g.fill();
    // pusula
    const cx = W - 60, cy = 60;
    g.strokeStyle = '#4a2f12'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 30, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#4a2f12'; g.font = '18px "Pirata One", serif'; g.textAlign = 'center';
    g.fillText('K', cx, cy - 36); g.fillText('G', cx, cy + 48); g.fillText('D', cx + 44, cy + 6); g.fillText('B', cx - 44, cy + 6);
    g.beginPath(); g.moveTo(cx, cy - 26); g.lineTo(cx - 6, cy); g.lineTo(cx + 6, cy); g.closePath(); g.fill();
    g.fillStyle = '#4a2f12'; g.font = '26px "Pirata One", serif'; g.textAlign = 'left';
    g.fillText('Mako’nun haritası', 24, H - 22);
  }
}
