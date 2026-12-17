// Dövüş testi v2
// Oyuncu: pala (3'lü kombo, ağır vuruş, koşarak saldırı, blok/parry), tabanca, atılma (Q) + iptal pencereleri,
//         hedefe hamle (nişan yardımı), kamera yatma/FOV vuruşu, hit-stop ve öldürmede ağır çekim
// Düşman: saldırı jetonu, çember çizme ve alay, zaman bükülmüş hazırlık (yavaş hazırlık / hızlı vuruş),
//         atılma saldırısı (kafasız, Sharky), yere vurma (Mako, bloklanamaz), yönlü vuruş tepkisi, havaya kalkma
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { VFX } from './vfx.js';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (t) => t * t * (3 - 2 * t);
const easeIn = (t) => t * t * t;
const easeOut = (t) => 1 - (1 - t) ** 3;
const rnd = (a, b) => a + Math.random() * (b - a);

export const TYPES = {
  skeleton: { model: 'Characters_Skeleton', name: tr("İskelet"), hp: 60, speed: 3.6, dmg: 12, reach: 1.9, windup: 0.55, scale: 1.05, poise: 0, fx: 'bone', gold: [8, 15], moves: ['swing'] },
  headless: { model: 'Characters_Skeleton_Headless', name: tr("Kafasız İskelet"), hp: 40, speed: 4.8, dmg: 9, reach: 1.8, windup: 0.38, scale: 1.0, poise: 0, fx: 'bone', gold: [5, 10], moves: ['swing', 'lunge', 'lunge'] },
  sharky: { model: 'Characters_Sharky', name: tr("Sharky"), hp: 100, speed: 4.0, dmg: 16, reach: 2.0, windup: 0.5, scale: 1.1, poise: 1, fx: 'water', gold: [12, 22], moves: ['swing', 'swing', 'lunge'] },
  boss: { model: 'Characters_Skeleton', name: tr("Kemik Kaptan"), hp: 460, speed: 3.1, dmg: 26, reach: 2.7, windup: 0.7, scale: 1.9, poise: 2, fx: 'bone', gold: [70, 100], moves: ['swing', 'slam', 'swing'], cost: 2 },
  mako: { model: 'Characters_Mako', name: tr("Köpekbalığı Reisi"), hp: 240, speed: 3.2, dmg: 24, reach: 2.5, windup: 0.75, scale: 1.4, poise: 2, fx: 'water', gold: [40, 60], moves: ['swing', 'slam'], cost: 2 },
};
export const TYPE_LIST = Object.keys(TYPES);
// silahlar: yakın dövüş, ateşli, atılan. Nadirlik hasarı çarpar.
export const WEAPONS = {
  sword: { cls: 'melee', model: 'Weapon_Cutlass', scale: 0.95, dmg: 1, speed: 1, name: tr("Pala") },
  axe: { cls: 'melee', model: 'Weapon_Axe', scale: 1.05, dmg: 1.45, speed: 0.8, name: tr("Balta") },
  pistol: { cls: 'gun', model: 'Weapon_Pistol', scale: 0.36, dmg: 55, reload: 2.2, shells: 1, pellets: 1, spread: 0.015, range: 45, zoom: 14, name: tr("Tabanca") },
  rifle: { cls: 'gun', model: 'Weapon_Rifle', scale: 0.3, dmg: 105, reload: 2.8, shells: 1, pellets: 1, spread: 0.004, range: 95, zoom: 30, name: tr("Tüfek") },
  shotgun: { cls: 'gun', model: 'Weapon_DoubleShotgun', scale: 0.42, dmg: 20, reload: 2.6, shells: 2, pellets: 7, spread: 0.085, range: 20, zoom: 8, name: tr("Çift namlulu") },
  bomb: { cls: 'throw', model: 'Prop_Bomb', scale: 0.42, dmg: 150, radius: 5.5, name: tr("Bomba") },
};
export const RARITY = [
  { name: tr("Sıradan"), color: '#5fd068', mul: 1 },
  { name: tr("Nadir"), color: '#4aa3ff', mul: 1.25 },
  { name: tr("Destansı"), color: '#b45cff', mul: 1.55 },
];
const ANIM_LIST = ['Idle', 'Walk', 'Run', 'Sword', 'HitReact', 'Death', 'Punch', 'Jump', 'Duck', 'Wave', 'No', 'Yes', 'Jump_Land'];
const ONCE = new Set(['Sword', 'HitReact', 'Death', 'Punch', 'Jump', 'Duck', 'Wave', 'No', 'Yes', 'Jump_Land']);
const r2 = (x) => Math.round(x * 100) / 100;
// zindan odaları yeraltında: yüzeydeki ada ile aynı x,z'de olsa da ayrı sayılır
const sameLevel = (isl, y) => (isl.floor !== undefined ? Math.abs(y - isl.floor) < 6 : y > -10);
const islIndex = (G, isl) => { const i = G.world.islands.indexOf(isl); if (i >= 0) return i; const a = G.world.arenas || []; const j = a.indexOf(isl); return j >= 0 ? 100 + j : -1; };
const islFrom = (G, i) => (i >= 100 ? (G.world.arenas || [])[i - 100] : G.world.islands[i]);
const FX = {
  bone: { chunk: '#efe6cc', spark: '#fff1c8', puff: '#ddd6c4' },
  water: { chunk: '#6f9fc4', spark: '#bfe9ff', puff: '#cfe8f2' },
};

// ---- silah pozları (kamera uzayı): konum + bıçak yönü + ağız yönü ----
const P = (p, d, e) => ({ p: V(...p), q: basis(V(...d), V(...e)) });
function basis(d, e) {
  const y = d.clone().normalize();
  const z = new THREE.Vector3().crossVectors(e, y).normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const SW = {
  idle: P([0.26, -0.34, -0.34], [-0.25, 1, -0.55], [0, 0, -1]),
  block: P([0.05, -0.17, -0.34], [-1, 0.28, -0.15], [0, 1, 0]),
  // sağdan sola yatay: bıçak ekranı çapraz süpürür
  a0: P([0.34, -0.14, -0.3], [0.9, 0.35, -0.2], [0, 0, -1]),
  a1: P([0.06, -0.22, -0.4], [-0.55, 0.25, -0.8], [-0.6, 0, 0.8]),
  a2: P([-0.28, -0.3, -0.3], [-0.95, -0.05, -0.3], [0, 0, 1]),
  // soldan sağa
  b0: P([-0.22, -0.14, -0.32], [-0.85, 0.5, -0.15], [0, 0, -1]),
  b1: P([0.04, -0.22, -0.42], [0.6, 0.25, -0.8], [0.6, 0, 0.8]),
  b2: P([0.34, -0.32, -0.28], [0.95, -0.1, -0.25], [0, 0, 1]),
  // dürtme (hafif açılı ki bıçak görünsün)
  c0: P([0.28, -0.26, -0.16], [-0.1, 0.35, -0.95], [-1, 0, 0]),
  c1: P([0.1, -0.22, -0.46], [-0.3, 0.3, -0.9], [-1, 0, 0]),
  c2: P([0.2, -0.28, -0.38], [-0.2, 0.5, -0.85], [-1, 0, 0]),
  // ağır: omuzdan öne ve aşağı
  h0: P([0.28, -0.14, -0.3], [0.2, 0.75, 0.6], [0, 0, -1]),
  h1: P([0.06, -0.12, -0.42], [-0.05, 0.6, -0.8], [0, 0, -1]),
  h2: P([0.0, -0.42, -0.38], [-0.05, -0.5, -0.85], [0, 0, -1]),
};
// wind: hazırlık bitişi, act: vuruş penceresi, cancel: bu andan sonra iptal edilebilir
const SWINGS = [
  { name: tr("sağdan"), k: ['a0', 'a1', 'a2'], dur: 0.46, wind: 0.1, act: [0.15, 0.22], dmg: 20, kb: 2.4, roll: 0.07, stop: 0.055 },
  { name: tr("soldan"), k: ['b0', 'b1', 'b2'], dur: 0.46, wind: 0.1, act: [0.15, 0.22], dmg: 22, kb: 2.4, roll: -0.07, stop: 0.055 },
  { name: tr("dürtme"), k: ['c0', 'c1', 'c2'], dur: 0.55, wind: 0.13, act: [0.17, 0.25], dmg: 32, kb: 6.5, roll: 0.0, stop: 0.09, finisher: true },
];
const HEAVY = { name: tr("ağır"), k: ['h0', 'h1', 'h2'], dur: 0.64, wind: 0.0, act: [0.08, 0.18], dmg: 50, kb: 8, roll: 0.0, stop: 0.12, heavy: true, launch: true, cone: 50 };
const DASH = { name: tr("koşarak"), k: ['c0', 'c1', 'c2'], dur: 0.52, wind: 0.06, act: [0.11, 0.24], dmg: 34, kb: 7, roll: 0, stop: 0.08, dash: 8.5 };
const PI = {
  idle: { p: V(0.2, -0.3, -0.34), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, Math.PI / 2 + 0.1, 0)) },
  aim: { p: V(0.03, -0.2, -0.32), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)) },
  reload: { p: V(0.1, -0.42, -0.3), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9, Math.PI / 2 + 0.6, 0.4)) },
};

class Enemy {
  constructor(type, A, scene, pos) {
    this.type = type; this.T = TYPES[type];
    const g = A.models[this.T.model];
    this.obj = SkeletonUtils.clone(g.scene);
    this.obj.scale.setScalar(this.T.scale);
    this.mats = []; this.weapons = [];
    this.obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        o.material = o.material.clone();
        o.material.emissive = new THREE.Color(0, 0, 0);
        this.mats.push(o.material);
        if (!o.isSkinnedMesh) this.weapons.push(o);
      }
    });
    this.mixer = new THREE.AnimationMixer(this.obj);
    this.acts = {};
    for (const c of g.animations) this.acts[c.name] = this.mixer.clipAction(c);
    for (const n of ['Sword', 'HitReact', 'Death', 'Punch', 'Jump', 'Duck', 'Wave', 'No', 'Yes', 'Jump_Land']) {
      if (this.acts[n]) { this.acts[n].setLoop(THREE.LoopOnce, 1); this.acts[n].clampWhenFinished = true; }
    }
    this.cur = null;
    this.pos = pos.clone(); this.vel = V(); this.yaw = 0;
    this.hp = this.T.hp; this.state = 'move'; this.t = 0;
    this.flash = 0; this.dead = false; this.remove = false;
    this.r = 0.45 * this.T.scale;
    this.token = 0; this.wait = rnd(0, 1); this.aggro = 0;
    this.ringR = type === 'mako' ? 5 : rnd(3.6, 5.2);
    this.side = Math.random() < 0.5 ? -1 : 1; this.sideT = rnd(2, 4);
    this.taunt = 0; this.tauntCool = rnd(3, 7);
    this.leanB = 0; this.leanS = 0; this.sq = 0; this.sqv = 0;
    this.anim('Idle');
    scene.add(this.obj);
  }
  anim(name, fade = 0.15, speed = 1) {
    const a = this.acts[name]; if (!a) return null;
    a.timeScale = speed;
    if (this.cur === name) return a;
    a.reset().fadeIn(fade).play();
    if (this.cur && this.acts[this.cur]) this.acts[this.cur].fadeOut(fade);
    this.cur = name;
    return a;
  }
  restart(name, speed = 1, fade = 0.08) { this.cur = null; return this.anim(name, fade, speed); }
  // Sword klibini elle sür (zaman bükme)
  scrub(name, time) {
    const a = this.acts[name]; if (!a) return;
    if (this.cur !== name) this.restart(name, 0, 0.1);
    a.timeScale = 0; a.time = Math.min(time, a.getClip().duration - 0.001);
  }
  weaponPos() {
    if (!this.weapons.length) return this.pos.clone().add(V(0, 1.4 * this.T.scale, 0));
    return new THREE.Box3().setFromObject(this.weapons[0]).getCenter(V());
  }
}

export class Combat {
  constructor(game, A) {
    this.G = game; this.A = A;
    this.enemies = []; this.loot = []; this.queue = []; this.nextId = 1; this.nextLid = 1;
    this.hp = 100; this.maxHp = 100; this.god = false;
    this.weapon = 'sword';
    this.swing = null; this.combo = 0; this.comboT = 0; this.buffer = 0;
    this.charge = 0; this.charging = false; this.blocking = false; this.blockT = 0;
    this.loaded = true; this.reload = 0; this.aim = 0; this.recoil = 0;
    this.hitstop = 0; this.slowmo = 0; this.hurtT = 0; this.dead = 0;
    this.dodgeT = 0; this.dodgeCool = 0; this.iframe = 0;
    this.roll = 0; this.rollV = 0; this.fovKick = 0;
    this.tokCap = 2; this.tokUsed = 0; this.tokCool = 0;
    this.kills = 0; this.gold = 0; this.wave = 0; this.waveOn = false; this.waveT = 0;
    const isl = game.world.named.skull;
    this.arena = isl;
    this.testMode = false;
    this.vfx = new VFX(game.scene, game.vmScene, (x, z) => Math.max(game.world.groundHeight(x, z), -0.3));
    this.muzzle = new THREE.PointLight('#ffb35c', 0, 9);
    game.scene.add(this.muzzle);
    // engellerden en uzak açık doğuş noktası
    let best = null, bestD = -1;
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * Math.PI * 2 * 7, d = isl.shore * (0.25 + 0.4 * ((i * 0.618) % 1));
      const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
      if (isl.heightAt(x, z) < 1) continue;
      const m = Math.min(...game.world.propColliders.map((c) => Math.hypot(c.x - x, c.z - z) - c.r));
      if (m > bestD) { bestD = m; best = V(x, 0, z); }
    }
    this.spawnPos = best || V(isl.x - 22, 0, isl.z + 8);
    this.spawnYaw = Math.atan2(-(isl.x - this.spawnPos.x), -(isl.z - this.spawnPos.z));
    // silah modelleri (viewmodel)
    this.models = {};
    for (const [k, w] of Object.entries(WEAPONS)) {
      if (!A.models[w.model]) continue;
      const o = A.clone(w.model); o.scale.setScalar(w.scale); o.visible = false;
      o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
      this.models[k] = o;
    }
    this.cutlass = this.models.sword; this.pistol = this.models.pistol;
    this.shells = 1; this.bombs = [];
    this.wq = new THREE.Quaternion(); this.wp = V();
    this.ui();
  }

  // ---------- giriş / çıkış ----------
  enter() {
    const G = this.G, Pl = G.player;
    Pl.locked = null; Pl.held = null; Pl.activity = { kind: 'idle', t: 0 };
    if (Pl.mode === 'ship') Pl.toWorld(G.ship);
    Pl.p.copy(this.spawnPos); Pl.p.y = this.arena.heightAt(Pl.p.x, Pl.p.z) + 0.05;
    Pl.v.set(0, 0, 0); Pl.yaw = this.spawnYaw; Pl.pitch = -0.05;
    this.testMode = true;
    this.hp = this.maxHp; this.dead = 0;
    this.el.panel.style.display = 'block';
  }
  exit() {
    for (const e of this.enemies) e.obj.removeFromParent();
    for (const l of this.loot) l.obj.removeFromParent();
    this.enemies = []; this.loot = []; this.waveOn = false; this.queue = []; this.tokUsed = 0;
    this.testMode = false; this.hp = this.maxHp; this.dead = 0;
    const Pl = this.G.player;
    Pl.camRoll = 0; Pl.dash = null; Pl.animOverride = null;
    this.el.panel.style.display = 'none';
    for (const b of this.bars) b.style.display = 'none';
  }
  attach(Pl) {
    Pl.vmRoot.add(...Object.values(this.models));
    Pl.handOverride = (dt, L, R, walk) => this.hands(dt, L, R, walk);
    Pl.afterIK = () => this.placeWeapon();
  }

  // ---------- düşman çağırma ----------
  spawn(type, { isl = this.arena, at = null, near = true, hunter = false, dmin = 8, dmax = 15 } = {}) {
    const Pl = this.G.player;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const base = at || (near ? Pl.p : V(isl.x, 0, isl.z));
      const d = (at || near) ? rnd(dmin, dmax) : Math.random() * isl.shore * 0.7;
      const p = V(base.x + Math.cos(a) * d, 0, base.z + Math.sin(a) * d);
      const h = isl.heightAt(p.x, p.z);
      if (h < (isl.spawnMin ?? 0.6) || Math.hypot(p.x - isl.x, p.z - isl.z) > isl.shore * 0.85) continue;
      if (this.G.world.propColliders.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r + 1)) continue;
      p.y = h;
      const e = new Enemy(type, this.A, this.G.scene, p);
      e.id = this.nextId++;
      e.isl = isl; e.hunter = hunter; e.home = p.clone();
      e.yaw = Math.atan2(Pl.p.x - p.x, Pl.p.z - p.z);
      e.rise = 1; e.pos.y = h - 1.8;
      this.enemies.push(e);
      this.vfx.puff(V(p.x, h + 0.1, p.z), { n: 10, color: '#e9d7a5', size: 0.5, spread: 2, rise: 0.4, life: 1.1 });
      this.vfx.burstChunks(V(p.x, h + 0.2, p.z), { n: 14, color: '#e3cf98', size: 0.08, speed: 3, up: 3 });
      this.G.sfx.rise?.();
      return e;
    }
    return null;
  }
  startWave() {
    this.wave++; this.waveOn = true;
    const n = 2 + this.wave;
    const pool = ['skeleton', 'skeleton', 'headless', 'sharky'];
    for (let i = 0; i < n; i++) this.queue.push({ t: i * 0.5, type: pool[Math.floor(Math.random() * pool.length)] });
    if (this.wave % 3 === 0) this.queue.push({ t: n * 0.5 + 0.5, type: 'mako' });
    this.G.toast(tr("Dalga {0}", this.wave), tr("{0} düşman kumdan çıkıyor", n + (this.wave % 3 === 0 ? 1 : 0)));
  }
  queueSpawn(t, type, opts) { this.queue.push({ t, type, opts }); }
  clear() { for (const e of this.enemies) e.obj.removeFromParent(); this.enemies = []; this.waveOn = false; this.queue = []; this.tokUsed = 0; }

  // ---------- zaman ----------
  timeScale(realDt) {
    if (this.hitstop > 0) { this.hitstop -= realDt; return 0.03; }
    if (this.slowmo > 0) { this.slowmo -= realDt; return 0.35; }
    return 1;
  }

  // ---------- ana güncelleme ----------
  update(dt, t, I) {
    const G = this.G, Pl = G.player, cam = G.camera;
    if (I.w1 && Pl.tool !== 'sword') this.switchTo('sword');
    if (I.w2 && Pl.tool !== 'pistol') this.switchTo('pistol');
    if (I.wheel && !Pl.locked && WEAPONS[Pl.tool]) this.G.cycleWeapon?.(I.wheel);

    this.dodgeCool = Math.max(0, this.dodgeCool - dt);
    this.iframe = Math.max(0, this.iframe - dt);
    if (this.dodgeT > 0) this.dodgeT -= dt;

    if (this.dead > 0) {
      this.dead -= dt;
      if (this.dead <= 0) {
        this.hp = this.maxHp;
        if (this.testMode) {
          Pl.p.copy(this.spawnPos); Pl.p.y = this.arena.heightAt(Pl.p.x, Pl.p.z) + 0.05; Pl.v.set(0, 0, 0);
          G.toast(tr("Yeniden doğdun"), tr("Q ile atılmayı, sağ tıkla parry yapmayı dene"));
        } else G.respawnOnShip();
      }
    } else {
      const armed = this.armed();
      if (I.dodge && !Pl.held && !Pl.locked) this.tryDodge(I);
      if (armed) { const c = this.W().cls; if (c === 'melee') this.swordInput(dt, I); else if (c === 'gun') this.pistolInput(dt, I); else this.throwInput(dt, I); }
      else { this.swing = null; this.blocking = false; this.charging = false; this.charge = 0; this.aim = 0; }
    }

    // tabanca dolumu
    if (!this.loaded) {
      this.reload -= dt;
      if (this.reload <= 0.6 && !this.clicked) { this.clicked = true; G.sfx.reloadClick?.(); }
      if (this.reload <= 0) { this.loaded = true; this.clicked = false; this.shells = this.W().shells || 1; }
    }
    this.recoil = Math.max(0, this.recoil - dt * 5);
    this.muzzle.intensity = Math.max(0, this.muzzle.intensity - dt * 120);

    // kamera: yatma yayı + FOV vuruşu
    this.rollV += (-this.roll * 160 - this.rollV * 16) * dt;
    this.roll += this.rollV * dt;
    Pl.camRoll = this.roll;
    this.fovKick *= Math.exp(-dt * 10);
    const base = G.settings?.v.fov ?? 72;
    const fovT = (this.W().cls === 'gun' && this.aim > 0.5 ? base - (this.W().zoom || 14) : base) + this.fovKick + (this.dodgeT > 0 ? 4 : 0);
    cam.fov += (fovT - cam.fov) * Math.min(1, dt * 14); cam.updateProjectionMatrix();

    // jeton dağıtımı ve düşmanlar (çok oyunculuda yalnızca kaptan hesaplar, diğerleri kukla gösterir)
    this.tokCool -= dt;
    if (this.puppet()) for (const e of this.enemies) this.updatePuppet(e, dt);
    else {
      const T = this.targets();
      for (const e of this.enemies) if (!e.dead) e.tgt = this.pickTarget(e, T);
      this.grantTokens(T);
      for (const e of this.enemies) this.updateEnemy(e, dt, e.tgt || T[0]);
    }
    this.enemies = this.enemies.filter((e) => { if (e.remove) { this.release(e); e.obj.removeFromParent(); } return !e.remove; });

    // dalga
    if (!this.puppet()) for (const q of this.queue) { q.t -= dt; if (q.t <= 0) { this.spawn(q.type, q.opts); q.done = true; } }
    this.queue = this.queue.filter((q) => !q.done);
    if (this.waveOn && !this.queue.length && this.enemies.every((e) => e.dead)) {
      this.waveT += dt;
      if (this.waveT > 3) { this.waveT = 0; this.startWave(); }
    } else this.waveT = 0;

    // ganimet
    for (const l of this.loot) {
      l.t += dt;
      l.obj.rotation.y += dt * 2;
      l.obj.position.y = l.base + 0.35 + Math.sin(l.t * 3) * 0.12;
      if (l.kind === 'gold' && Math.random() < dt * 3) this.vfx.burstSparks(l.obj.position.clone().add(V(rnd(-0.3, 0.3), 0.2, rnd(-0.3, 0.3))), { n: 1, color: '#ffd76a', speed: 1, len: 0.12, width: 0.03, life: 0.5, gravity: -1 });
      if (Pl.mode === 'world' && this.dead <= 0 && Math.hypot(l.obj.position.x - Pl.p.x, l.obj.position.z - Pl.p.z) < 1.5 && l.t > 0.4) {
        l.gone = true; l.obj.removeFromParent();
        if (this.net()) { if (this.puppet()) this.G.net.send('take', l.lid); else this.G.net.event({ k: 'gone', lid: l.lid }); }
        if (l.kind === 'gold') {
          this.gold += l.value; G.sfx.coin?.(); this.float(l.obj.position, tr("+{0} altın", l.value), '#ffc94d');
          this.vfx.burstSparks(l.obj.position, { n: 14, color: '#ffd76a', speed: 4, len: 0.2, gravity: 4 });
        } else {
          this.hp = Math.min(this.maxHp, this.hp + 25); G.sfx.eat?.(); this.float(l.obj.position, tr("+25 can"), '#7ee08a');
        }
      }
    }
    this.loot = this.loot.filter((l) => !l.gone);

    Pl.animOverride = this.swing ? { name: 'Sword' } : null;
    if (!this.testMode && this.dead <= 0 && this.hurtT <= 0 && !this.enemies.some((e) => !e.dead && this.onIsland(e.isl))) this.hp = Math.min(this.maxHp, this.hp + dt * 4);
    this.updateBombs(dt);
    this.vfx.update(dt, cam);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.hud(dt);
  }

  W() { return WEAPONS[this.weapon] || WEAPONS.sword; }
  rar() { return RARITY[this.G.inv?.[this.weapon] ?? 0]?.mul || 1; }
  armed() { const Pl = this.G.player; return !!WEAPONS[Pl.tool] && (Pl.tool !== 'bomb' || (this.G.inv?.bombs || 0) > 0 || this.bombs.length > 0) && !Pl.emote && !Pl.held && !Pl.locked && !Pl.inWater && !['rope', 'capstan', 'hammer', 'dig'].includes(Pl.activity.kind); }
  switchTo(w) {
    if (this.swing && this.swing.t < this.swing.def.act[0]) this.swing = null;
    if (this.swing) return;
    this.weapon = w; this.G.player.tool = w; this.shells = this.loaded ? (WEAPONS[w]?.shells || 1) : 0; this.blocking = false; this.charging = false; this.charge = 0;
    this.G.sfx.draw?.();
  }

  // ---------- atılma ----------
  tryDodge(I) {
    if (this.dodgeCool > 0 || this.dodgeT > 0) return;
    // iptal: vuruş penceresi içindeyken atılınamaz
    if (this.swing) {
      const s = this.swing;
      if (s.t >= s.def.act[0] && s.t <= s.def.act[1]) { this.bufferDodge = 0.15; return; }
      this.swing = null;
    }
    const Pl = this.G.player;
    let fx = (I.f - I.b), rx = (I.r - I.l);
    if (!fx && !rx) fx = -1; // yön yoksa geri
    const f = V(-Math.sin(Pl.yaw), 0, -Math.cos(Pl.yaw)), r = V(Math.cos(Pl.yaw), 0, -Math.sin(Pl.yaw));
    const d = f.multiplyScalar(fx).add(r.multiplyScalar(rx)).normalize();
    Pl.dash = { vx: d.x * 10, vz: d.z * 10, t: 0.22 };
    this.dodgeT = 0.26; this.iframe = 0.24; this.dodgeCool = 0.45;
    this.blocking = false; this.charging = false; this.charge = 0;
    this.roll += rx * -0.05; this.rollV += rx * -1.5;
    this.G.sfx.dodge?.();
    const g = Math.max(this.G.world.groundHeight(Pl.p.x, Pl.p.z), Pl.p.y - 0.05);
    this.vfx.puff(V(Pl.p.x, g + 0.1, Pl.p.z), { n: 6, color: '#e9d7a5', size: 0.3, spread: 1, rise: 0.2, life: 0.6, vel: d.clone().multiplyScalar(-1.5) });
  }

  // ---------- pala ----------
  swordInput(dt, I) {
    const G = this.G, Pl = G.player;
    if (this.bufferDodge > 0) { this.bufferDodge -= dt; if (!this.swing || this.swing.t > this.swing.def.act[1]) { this.bufferDodge = 0; this.tryDodge(I); } }
    // blok: hazırlığı iptal eder
    const wantBlock = I.rmb && this.dodgeT <= 0;
    if (wantBlock && this.swing && this.swing.t < this.swing.def.act[0]) this.swing = null;
    if (wantBlock && !this.swing && !this.blocking) { this.blocking = true; this.blockT = 0; G.sfx.draw?.(); }
    if (!wantBlock) this.blocking = false;
    if (this.blocking) this.blockT += dt;
    // şarj
    if (I.lmb && !this.blocking && this.dodgeT <= 0) {
      this.charge += dt;
      if (this.charge > 0.3 && !this.swing && !this.charging) { this.charging = true; G.sfx.charge?.(); }
      if (this.charging && this.charge > 0.62 && !this.chargeFull) { this.chargeFull = true; G.sfx.glint?.(); }
    }
    if (I.lmbReleased) {
      if (this.charging) this.startSwing(HEAVY);
      else this.buffer = 0.28;
      this.charge = 0; this.charging = false; this.chargeFull = false;
    }
    if (this.buffer > 0 && !this.blocking) {
      this.buffer -= dt;
      const canChain = !this.swing || this.swing.t > this.swing.def.act[1] + 0.05;
      if (canChain && this.dodgeT <= 0) {
        if (I.run && Pl.moving && !this.swing) this.startSwing(DASH);
        else {
          this.combo = this.comboT > 0 || this.swing ? (this.combo + 1) % 3 : 0;
          this.startSwing(SWINGS[this.combo]);
        }
        this.buffer = 0;
      }
    }
    this.comboT = Math.max(0, this.comboT - dt);
    if (this.swing) {
      const s = this.swing; s.t += dt;
      if (s.t >= s.def.act[0] && s.t <= s.def.act[1]) this.swordHits(s);
      if (s.t >= s.def.dur) { this.swing = null; this.comboT = 0.4; }
    }
  }

  // en iyi hedef: önde, yakın, bakış açısına yakın
  target(range = 4.2, cone = 55) {
    const Pl = this.G.player;
    const f = V(-Math.sin(Pl.yaw), 0, -Math.cos(Pl.yaw));
    let best = null, bs = -1e9;
    for (const e of this.enemies) {
      if (e.dead || e.rise > 0) continue;
      const d = V(e.pos.x - Pl.p.x, 0, e.pos.z - Pl.p.z); const dist = d.length();
      if (dist > range + e.r) continue;
      const c = f.dot(d.normalize());
      if (c < Math.cos(THREE.MathUtils.degToRad(cone))) continue;
      const s = c * 2 - dist * 0.4;
      if (s > bs) { bs = s; best = { e, dist, dir: d }; }
    }
    return best;
  }

  startSwing(def) {
    const Pl = this.G.player;
    // balta: daha yavaş, daha ağır; nadirlik ve keskinlik yükseltmesi hasarı artırır
    const W = this.W(), sp = W.speed || 1, up = (1 + 0.15 * (this.G.quest?.myUp?.('blade') || 0)) * (1 + 0.2 * Math.min(1, this.G.drunk || 0));
    if (sp !== 1 || W.dmg !== 1 || this.rar() !== 1 || up !== 1) def = { ...def, dur: def.dur / sp, wind: (def.wind || 0) / sp, act: def.act.map((a) => a / sp), dmg: def.dmg * W.dmg * this.rar() * up, kb: (def.kb || 3) * (W.dmg > 1 ? 1.3 : 1) };
    this.swing = { def, t: 0, hit: new Set() };
    this.G.sfx.swoosh?.(def.heavy ? 1.4 : 1);
    this.rollV += (def.roll || 0) * 14;
    // hedefe hamle + yumuşak nişan yardımı
    const tg = this.target(def.dash ? 6 : 4.2);
    if (tg) {
      const want = Math.atan2(-tg.dir.x, -tg.dir.z);
      let dy = Math.atan2(Math.sin(want - Pl.yaw), Math.cos(want - Pl.yaw));
      Pl.yaw += clamp(dy, -0.25, 0.25);
      if (tg.dist > 1.7) Pl.dash = { vx: tg.dir.x * Math.min(9, (tg.dist - 1.5) / 0.14), vz: tg.dir.z * Math.min(9, (tg.dist - 1.5) / 0.14), t: 0.14 };
    }
    if (def.dash) { const f = V(-Math.sin(Pl.yaw), 0, -Math.cos(Pl.yaw)); Pl.dash = { vx: f.x * def.dash, vz: f.z * def.dash, t: 0.2 }; }
  }

  swordHits(s) {
    const Pl = this.G.player, cam = this.G.camera;
    const fwd = V(-Math.sin(Pl.yaw), 0, -Math.cos(Pl.yaw));
    const right = V(1, 0, 0).applyQuaternion(cam.quaternion);
    for (const e of this.enemies) {
      if (e.dead || s.hit.has(e) || e.rise > 0) continue;
      const d = V(e.pos.x - Pl.p.x, 0, e.pos.z - Pl.p.z);
      const dist = d.length();
      if (dist > 2.7 + e.r) continue;
      if (Math.abs(e.pos.y - Pl.p.y) > 2.4) continue;
      d.normalize();
      if (fwd.dot(d) < Math.cos(THREE.MathUtils.degToRad(s.def.cone || 65))) continue;
      s.hit.add(e);
      const dmg = s.def.dmg * rnd(0.9, 1.1);
      const at = e.pos.clone().add(V(0, 1.05 * e.T.scale, 0)).addScaledVector(d, -e.r * 0.8);
      // kıvılcımlar vuruş yönünde savrulur
      const swingDir = right.clone().multiplyScalar(s.def.roll > 0 ? -1 : s.def.roll < 0 ? 1 : 0).add(d.clone().multiplyScalar(0.8)).normalize();
      this.damageEnemy(e, dmg, d, s.def, at, swingDir);
      this.hitstop = Math.max(this.hitstop, s.def.stop);
      this.G.shake = Math.max(this.G.shake, s.def.heavy ? 0.55 : s.def.finisher ? 0.4 : 0.22);
      this.fovKick = s.def.heavy ? 6 : 3;
      this.rollV += (s.def.roll || 0.03) * 10;
    }
  }

  // ---------- tabanca ----------
  // ---------- bomba ----------
  throwInput(dt, I) {
    this.throwT = Math.max(0, (this.throwT || 0) - dt);
    if (I.lmbPressed && this.throwT <= 0 && (this.G.inv?.bombs || 0) > 0) this.throwBomb();
  }
  throwBomb() {
    const G = this.G, cam = G.camera;
    G.inv.bombs--; this.throwT = 0.45;
    const dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    const o = cam.position.clone().addScaledVector(dir, 0.6).add(V(0, -0.15, 0));
    const v = dir.multiplyScalar(14).add(V(0, 4, 0));
    if (G.player.mode === 'ship') v.add(G.ship.velocity);
    this.spawnBomb(o, v, true);
    G.sfx.swoosh?.(0.9);
    if (this.net()) G.net.fx({ k: 'bomb', o: [r2(o.x), r2(o.y), r2(o.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
    if ((G.inv.bombs || 0) <= 0) G.toast(tr("Bomba bitti"), tr("Hazinelerden ya da dükkândan yenisini bul"));
  }
  // mine: hasarı bu oyuncu hesaplar; diğerlerinde yalnızca görüntü
  spawnBomb(o, v, mine) {
    const m = this.A.clone('Prop_Bomb'); m.scale.setScalar(0.55); m.position.copy(o);
    this.G.scene.add(m);
    const spark = new THREE.PointLight('#ffb35c', 2, 4); m.add(spark);
    this.bombs.push({ m, p: o.clone(), v: v.clone(), t: 1.9, mine, spark, rar: RARITY[this.G.inv?.bomb ?? 0].mul });
  }
  updateBombs(dt) {
    const G = this.G;
    for (const b of this.bombs) {
      b.t -= dt; b.v.y -= 15 * dt; b.p.addScaledVector(b.v, dt);
      const g = G.world.dungeonFloor?.(b.p) ?? G.world.groundHeight(b.p.x, b.p.z);
      // gemi güvertesine de düşebilir
      const lp = G.ship.root.worldToLocal(b.p.clone());
      const onDeck = Math.abs(lp.z) < 4.6 && lp.x > -20 && lp.x < 12 && lp.y < 1.2 && lp.y > 0;
      if (b.p.y < g + 0.15 || onDeck) {
        if (!onDeck) b.p.y = g + 0.15;
        b.v.multiplyScalar(0.45); b.v.y = Math.abs(b.v.y) * 0.3;
      }
      b.m.position.copy(b.p); b.m.rotation.x += dt * 6;
      b.spark.intensity = 1.5 + Math.sin(b.t * 40);
      if (Math.random() < dt * 30) this.vfx.burstSparks(b.p.clone().add(V(0, 0.3, 0)), { n: 1, color: '#ffc061', speed: 2, len: 0.1, life: 0.3, gravity: -2 });
      if (b.t <= 0) { b.dead = true; this.explode(b); }
    }
    this.bombs = this.bombs.filter((b) => { if (b.dead) b.m.removeFromParent(); return !b.dead; });
  }
  explode(b) {
    const G = this.G, p = b.p.clone(), R = WEAPONS.bomb.radius;
    this.vfx.flash(p.clone().add(V(0, 0.5, 0)), { size: 3.2, color: '#ffcf6a', life: 0.18 });
    this.vfx.ring(p.clone().add(V(0, 0.1, 0)), { size: R * 2, color: '#ffcf8a', life: 0.5, ground: true });
    this.vfx.burstSparks(p, { n: 50, color: '#ffb347', speed: 16, len: 0.4 });
    this.vfx.burstChunks(p, { n: 30, color: '#6b5a40', size: 0.12, speed: 8, up: 7 });
    this.vfx.puff(p.clone().add(V(0, 0.6, 0)), { n: 22, color: '#55504a', size: 1.2, spread: 3, rise: 1.6, life: 2.4 });
    const d = G.camera.position.distanceTo(p);
    G.sfx.cannon?.(Math.max(0.15, 1 - d / 80));
    G.shake = Math.max(G.shake, Math.max(0, 1 - d / 25));
    if (!b.mine) return;
    for (const e of this.enemies) {
      if (e.dead || e.rise > 0) continue;
      const dist = e.pos.distanceTo(p);
      if (dist > R) continue;
      const dir = V(e.pos.x - p.x, 0, e.pos.z - p.z).normalize();
      this.damageEnemy(e, WEAPONS.bomb.dmg * b.rar * (1 - dist / R * 0.6), dir, { kb: 9, heavy: true, launch: true }, e.pos.clone().add(V(0, 1, 0)), dir);
    }
    // korsan gemisine isabet
    for (const pr of G.naval?.pirates || []) {
      if (pr.sinkT > 0) continue;
      const l = pr.root.worldToLocal(p.clone());
      if (Math.abs(l.z) < 6 && l.x > -21 && l.x < 13 && l.y > -2 && l.y < 4) G.naval.bombPirate?.(pr, 30 * b.rar);
    }
  }
  pistolInput(dt, I) {
    this.aim += ((I.rmb ? 1 : 0) - this.aim) * Math.min(1, dt * 12);
    if (I.lmbPressed) { if (this.loaded) this.fire(); else this.G.sfx.dryClick?.(); }
  }
  fire() {
    const G = this.G, cam = G.camera, W = this.W();
    const powder = G.quest?.myUp?.('powder') || 0;
    this.shells = (this.shells || 1) - 1;
    if (this.shells <= 0) { this.loaded = false; this.reload = W.reload * (1 - 0.15 * powder); }
    this.recoil = 1;
    G.sfx.gunshot?.(W.pellets > 1 ? 1.2 : 1);
    G.shake = Math.max(G.shake, W.pellets > 1 ? 0.5 : 0.35);
    G.player.pitch += W.pellets > 1 ? 0.07 : 0.045; this.rollV += 1.2; this.fovKick = 4;
    const origin = cam.position.clone();
    const dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    const right = V(1, 0, 0).applyQuaternion(cam.quaternion), upv = V(0, 1, 0).applyQuaternion(cam.quaternion);
    const pr = V(), ps = V();
    const dmgBase = W.dmg * this.rar() * (1 + 0.1 * powder);
    const hits = new Map();
    for (let k = 0; k < W.pellets; k++) {
      const spread = W.spread * (this.aim > 0.5 ? 0.5 : 1);
      const d = dir.clone().addScaledVector(right, rnd(-spread, spread)).addScaledVector(upv, rnd(-spread, spread)).normalize();
      const ray = new THREE.Ray(origin, d);
      let best = null, bestT = W.range;
      for (const e of this.enemies) {
        if (e.dead || e.rise > 0) continue;
        const a = e.pos.clone().add(V(0, 0.35 * e.T.scale, 0)), b = e.pos.clone().add(V(0, 1.4 * e.T.scale, 0));
        const d2 = ray.distanceSqToSegment(a, b, pr, ps);
        if (d2 < (e.r * 1.15) ** 2) { const tt = pr.distanceTo(origin); if (tt < bestT) { bestT = tt; best = e; } }
      }
      if (best) { const h = hits.get(best) || { n: 0, t: bestT, d }; h.n++; hits.set(best, h); }
      else if (W.pellets > 1) { const end = origin.clone().addScaledVector(d, 12); this.vfx.burstSparks(end, { n: 2, color: '#e9d7a5', speed: 3, len: 0.1 }); }
    }
    const mz = origin.clone().addScaledVector(dir, 0.85).addScaledVector(right, 0.06 * (1 - this.aim)).add(V(0, -0.1, 0));
    this.muzzle.position.copy(mz); this.muzzle.intensity = 8;
    this.vfx.flash(mz, { size: 0.55, color: '#ffb347', life: 0.07 });
    if (this.net()) this.G.net.fx({ k: 'gun', o: [r2(mz.x), r2(mz.y), r2(mz.z)], d: [r2(dir.x), r2(dir.y), r2(dir.z)] });
    this.vfx.burstSparks(mz, { n: 12, color: '#ffc061', speed: 14, len: 0.3, dir, cone: 0.35, life: 0.18 });
    this.vfx.puff(mz.clone().addScaledVector(dir, 0.3), { n: 7, color: '#d9d6cf', size: 0.16, spread: 0.6, rise: 0.4, life: 1.1, vel: dir.clone().multiplyScalar(3) });
    for (const [e, h] of hits) {
      const hit = origin.clone().addScaledVector(h.d, h.t);
      const fall = W.pellets > 1 ? 1 : (h.t > W.range * 0.4 ? 0.6 : 1);
      this.damageEnemy(e, dmgBase * h.n * fall, dir.clone().setY(0).normalize(), { kb: W.pellets > 1 ? 4 + h.n : 5, heavy: true, stop: 0.05 }, hit, dir);
      this.hitstop = Math.max(this.hitstop, 0.05);
    }
    if (!hits.size) {
      const end = origin.clone().addScaledVector(dir, 30);
      const g = this.G.world.groundHeight(end.x, end.z);
      if (end.y < g + 0.5) this.vfx.puff(V(end.x, g, end.z), { n: 5, color: '#e9d7a5', size: 0.25 });
    }
  }

  // ---------- hasar ----------
  damageEnemy(e, dmg, dir, def, at, sparkDir, from = null) {
    const G = this.G;
    dmg = Math.round(dmg);
    if (this.puppet()) {
      // vuruşu hemen göster, hasarı kaptana bildir
      this.hitFx(e, dmg, dir, def, at, sparkDir, true);
      G.net.send('dmg', { id: e.id, dmg, d: [r2(dir.x), r2(dir.z)], at: [r2(at.x), r2(at.y), r2(at.z)], kb: def.kb || 3, h: def.heavy ? 1 : 0, f: def.finisher ? 1 : 0, l: def.launch ? 1 : 0 });
      return;
    }
    e.hp -= dmg; e.aggro = 1.5;
    e.vel.addScaledVector(dir, (def.kb || 3) / (1 + e.T.poise * 0.8));
    this.hitFx(e, dmg, dir, def, at, sparkDir, from === null);
    if (this.net()) this.G.net.event({ k: 'hit', id: e.id, dmg, d: [r2(dir.x), r2(dir.z)], at: [r2(at.x), r2(at.y), r2(at.z)], h: def.heavy ? 1 : 0, f: def.finisher ? 1 : 0, by: from || this.G.net.me });
    if (e.hp <= 0) { this.kill(e, dir, def, from); return; }
    // kesintiler
    const interrupt = def.heavy || e.T.poise === 0 || (e.T.poise === 1 && (def.finisher || Math.random() < 0.35));
    if (def.launch && e.T.poise < 2) {
      this.release(e); e.state = 'air'; e.vel.y = 5.5; e.restart('HitReact', 0.8);
    } else if (interrupt && (e.state !== 'slam' || def.heavy)) {
      this.release(e); e.state = 'stagger'; e.t = def.heavy ? 0.75 : 0.45; e.restart('HitReact', 1.1);
    }
  }
  // vuruşun görüntü ve sesi (hasar hesabı yok)
  hitFx(e, dmg, dir, def, at, sparkDir, mine) {
    const G = this.G;
    e.flash = 1;
    const f = V(Math.sin(e.yaw), 0, Math.cos(e.yaw)), r = V(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
    const pow = def.heavy ? 1.6 : def.finisher ? 1.2 : 0.8;
    e.leanB += -f.dot(dir) * pow; e.leanS += r.dot(dir) * pow;
    e.sqv += (def.heavy ? 14 : 9);
    const fx = FX[e.T.fx];
    this.vfx.flash(at, { size: def.heavy ? 0.75 : 0.5, color: '#fff6dc', life: def.heavy ? 0.14 : 0.1 });
    this.vfx.ring(at, { size: def.heavy ? 1.8 : 1.1, color: '#fff1c8', life: 0.2, ground: false, opacity: 0.5 });
    this.vfx.burstSparks(at, { n: def.heavy ? 26 : 16, color: fx.spark, speed: def.heavy ? 12 : 9, dir: sparkDir, cone: 0.7 });
    this.vfx.burstChunks(at, { n: def.heavy ? 14 : 7, color: fx.chunk, size: e.T.fx === 'bone' ? 0.07 : 0.05, speed: 4, up: 2.5, vel: dir.clone().multiplyScalar(2) });
    if (e.T.fx === 'water') G.drops.emit(at, dir.clone().multiplyScalar(2).add(V(0, 2, 0)), def.heavy ? 30 : 16, 3, 0.09, 0.7);
    this.float(at, String(dmg), def.heavy || def.finisher ? '#ffcf5a' : mine ? '#ffffff' : '#cfe3ff', def.heavy || def.finisher);
    if (mine) this.marker = 0.18;
    if (e.T.fx === 'bone') G.sfx.hitBone?.(def.heavy); else G.sfx.hitFlesh?.(def.heavy);
  }
  kill(e, dir, def, from = null) {
    const G = this.G;
    this.deathFx(e, dir, def.heavy, from === null);
    if (this.net()) G.net.event({ k: 'kill', id: e.id, d: [r2(dir.x), r2(dir.z)], h: def.heavy ? 1 : 0, by: from || G.net.me });
    const [g0, g1] = e.T.gold;
    this.drop('gold', e.pos, g0 + Math.floor(Math.random() * (g1 - g0)), e.isl);
    if (Math.random() < 0.3) this.drop('food', e.pos.clone().add(V(0.8, 0, 0.5)), 0, e.isl);
    if (e.hunter) this.G.quest?.hunterDied(e);
  }
  deathFx(e, dir, heavy, mine) {
    const G = this.G;
    e.dead = true; e.state = 'dead'; e.t = 0;
    this.release(e);
    e.restart('Death', 1.1);
    e.vel.addScaledVector(dir, heavy ? 6 : 3); e.vel.y = heavy ? 3 : 1;
    if (mine) { this.kills++; this.slowmo = 0.22; }
    G.sfx.enemyDie?.(e.T.fx);
  }
  drop(kind, pos, value = 0, isl = this.arena, lid = null) {
    const obj = this.A.clone(kind === 'gold' ? 'Prop_Coins' : 'UI_ChickenLeg');
    obj.scale.setScalar(kind === 'gold' ? 0.75 : 0.9);
    const base = isl.heightAt(pos.x, pos.z);
    obj.position.set(pos.x, base + 0.3, pos.z);
    this.G.scene.add(obj);
    lid = lid ?? this.nextLid++;
    this.loot.push({ obj, kind, value, base, t: 0, lid });
    if (this.net() && !this.puppet()) this.G.net.event({ k: 'drop', lid, kind, x: r2(pos.x), z: r2(pos.z), v: value, i: islIndex(this.G, isl) });
  }

  // ---------- jeton ----------
  release(e) { if (e.token) { this.tokUsed -= e.token; e.token = 0; e.wait = 0; this.tokCool = 0.3; } }
  grantTokens(T) {
    if (this.tokCool > 0) return;
    // her savaşan oyuncu için 2 jeton: kalabalık tayfa = daha çok saldıran düşman
    const fighting = new Set(this.enemies.filter((e) => !e.dead && e.tgt && e.tgt.ok(e.isl)).map((e) => e.tgt));
    const cap = this.tokCap * Math.max(1, fighting.size);
    let best = null, bs = -1e9;
    for (const e of this.enemies) {
      if (e.dead || e.rise > 0 || e.token || e.hunter || e.state !== 'move' || e.taunt > 0 || !e.tgt || !e.tgt.ok(e.isl)) continue;
      const cost = e.T.cost || 1;
      if (this.tokUsed + cost > cap) continue;
      const dist = Math.hypot(e.pos.x - e.tgt.p.x, e.pos.z - e.tgt.p.z);
      if (dist > 14) continue;
      const s = e.wait + e.aggro * 2 - dist * 0.15;
      if (s > bs) { bs = s; best = e; }
    }
    if (best && bs > 0.6) {
      best.token = best.T.cost || 1; this.tokUsed += best.token; this.tokCool = 0.35;
      best.plan = best.T.moves[Math.floor(Math.random() * best.T.moves.length)];
      best.engageT = 0;
    }
  }

  net() { return !!this.G.net?.active && !this.testMode; }
  puppet() { return this.net() && this.G.net.client; }
  byId(id) { return this.enemies.find((e) => e.id === id); }
  // saldırılabilir oyuncular: yerel oyuncu + uzak oyuncular
  targets() {
    const G = this.G, Pl = G.player;
    const list = [{ id: G.net?.me || 'me', local: true, p: Pl.p, get yaw() { return Pl.yaw; }, ok: (isl) => this.onIsland(isl) }];
    if (this.net()) for (const r of G.net.remotes.values()) {
      if (!r.has) continue;
      list.push({ id: r.id, local: false, p: r.p, get yaw() { return r.yaw; }, ok: (isl) => r.mode === 1 && !r.inWater && !r.dead && sameLevel(isl, r.p.y) && Math.hypot(r.p.x - isl.x, r.p.z - isl.z) < isl.shore * 1.08 });
    }
    return list;
  }
  pickTarget(e, T) {
    if (e.hunter) {
      const h = this.G.quest?.skullHolder();
      return (h && T.find((t) => t.id === h)) || T[0];
    }
    let best = null, bd = 1e9;
    for (const t of T) {
      if (!t.ok(e.isl)) continue;
      const d = Math.hypot(t.p.x - e.pos.x, t.p.z - e.pos.z) - (t.id === e.tgt?.id ? 2.5 : 0); // hedefte kalma eğilimi
      if (d < bd) { bd = d; best = t; }
    }
    if (best && e.tgt && best.id !== e.tgt.id && e.token) this.release(e);
    return best || T[0];
  }

  // ---- ağ: kaptan → herkes ----
  snapshot() {
    const W = this.G.world.islands;
    return this.enemies.filter((e) => !e.dead).map((e) => {
      const a = e.cur ? e.acts[e.cur] : null;
      return [e.id, TYPE_LIST.indexOf(e.type), islIndex(this.G, e.isl), r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r2(e.yaw), Math.max(0, ANIM_LIST.indexOf(e.cur)), a ? r2(a.time) : 0, Math.round(e.hp), e.rise > 0 ? 1 : 0, e.hunter ? 1 : 0];
    });
  }
  applySnapshot(list) {
    const seen = new Set();
    for (const [id, ti, ii, x, y, z, yaw, ai, at, hp, rise, hunter] of list) {
      seen.add(id);
      let e = this.byId(id);
      if (!e) {
        const type = TYPE_LIST[ti]; if (!type) continue;
        e = new Enemy(type, this.A, this.G.scene, V(x, y, z));
        e.id = id; e.isl = islFrom(this.G, ii) || this.arena; e.home = V(x, y, z); e.yaw = yaw;
        this.enemies.push(e);
        if (rise) {
          const h = e.isl.heightAt(x, z);
          this.vfx.puff(V(x, h + 0.1, z), { n: 10, color: '#e9d7a5', size: 0.5, spread: 2, rise: 0.4, life: 1.1 });
          this.vfx.burstChunks(V(x, h + 0.2, z), { n: 14, color: '#e3cf98', size: 0.08, speed: 3, up: 3 });
          this.G.sfx.rise?.();
        }
      }
      if (e.dead) continue;
      e.np = V(x, y, z); e.nyaw = yaw; e.na = ANIM_LIST[ai]; e.nt = at; e.hp = hp; e.rise = rise; e.hunter = !!hunter; e.state = 'move';
    }
    for (const e of this.enemies) if (!seen.has(e.id) && !e.dead) e.remove = true;
  }
  updatePuppet(e, dt) {
    e.mixer.update(dt);
    e.flash = Math.max(0, e.flash - dt * 9);
    for (const m of e.mats) m.emissive.setRGB(e.flash * 0.6, e.flash * 0.55, e.flash * 0.5);
    if (e.glow > 0) { e.glow -= dt * 2.5; for (const w of e.weapons) w.material.emissive.setRGB(e.glowCol.r * e.glow, e.glowCol.g * e.glow, e.glowCol.b * e.glow); }
    if (e.dead) {
      const ground = e.isl.heightAt(e.pos.x, e.pos.z);
      e.t += dt;
      e.vel.x *= Math.exp(-dt * 4); e.vel.z *= Math.exp(-dt * 4); e.vel.y -= 14 * dt;
      e.pos.addScaledVector(e.vel, dt);
      if (e.pos.y < ground) { e.pos.y = ground; e.vel.y = 0; }
      if (e.t > 0.95 && !e.poofed) {
        e.poofed = true; e.remove = true;
        const c = e.pos.clone().add(V(0, 0.7 * e.T.scale, 0)), fx = FX[e.T.fx];
        this.vfx.burstChunks(c, { n: e.T.fx === 'bone' ? 26 : 14, color: fx.chunk, size: e.T.fx === 'bone' ? 0.09 : 0.07, speed: 3.5, up: 3 });
        this.vfx.puff(c, { n: 14, color: fx.puff, size: 0.45 * e.T.scale, spread: 1.6, rise: 0.8, life: 0.9 });
        this.G.sfx.poof?.();
      }
      this.place(e, dt);
      return;
    }
    if (e.np) {
      const k = 1 - Math.exp(-14 * dt);
      if (e.pos.distanceTo(e.np) > 6) e.pos.copy(e.np); else e.pos.lerp(e.np, k);
      e.yaw += Math.atan2(Math.sin(e.nyaw - e.yaw), Math.cos(e.nyaw - e.yaw)) * k;
    }
    if (e.na) {
      if (e.na === 'Sword') e.scrub('Sword', e.nt);
      else if (e.cur !== e.na) { if (ONCE.has(e.na)) e.restart(e.na, 1); else e.anim(e.na, 0.15, 1.1); }
    }
    this.place(e, dt);
  }
  // kaptandan gelen olaylar
  onEvent(m) {
    const G = this.G, me = G.net.me;
    const e = m.id !== undefined ? this.byId(m.id) : null;
    switch (m.k) {
      case 'tel': if (e) this.telegraphFx(e, !!m.u); break;
      case 'slam': this.slamAt(V(...m.c)); break;
      case 'hit': if (e && m.by !== me) this.hitFx(e, m.dmg, V(m.d[0], 0, m.d[1]), { heavy: m.h, finisher: m.f }, V(...m.at), V(m.d[0], 0, m.d[1]), false); break;
      case 'kill': if (e && !e.dead) this.deathFx(e, V(m.d[0], 0, m.d[1]), !!m.h, m.by === me); break;
      case 'drop': if (!this.loot.some((l) => l.lid === m.lid)) this.drop(m.kind, V(m.x, 0, m.z), m.v, islFrom(G, m.i) || this.arena, m.lid); break;
      case 'ball': G.naval?.onBall(m); break;
      case 'gone': for (const l of this.loot) if (l.lid === m.lid && !l.gone) { l.gone = true; l.obj.removeFromParent(); } break;
    }
  }
  // kaptan: istemcinin vuruşu
  remoteDamage(m, from) {
    const e = this.byId(m.id);
    if (!e || e.dead || e.rise > 0) return;
    const dir = V(m.d[0], 0, m.d[1]);
    this.damageEnemy(e, m.dmg, dir, { kb: m.kb, heavy: !!m.h, finisher: !!m.f, launch: !!m.l }, V(...m.at), dir, from);
  }
  remoteTake(lid) {
    for (const l of this.loot) if (l.lid === lid && !l.gone) { l.gone = true; l.obj.removeFromParent(); }
    this.G.net.event({ k: 'gone', lid });
  }

  onIsland(isl) {
    const Pl = this.G.player;
    return Pl.mode === 'world' && !Pl.inWater && sameLevel(isl, Pl.p.y) && Math.hypot(Pl.p.x - isl.x, Pl.p.z - isl.z) < isl.shore * 1.08 && this.dead <= 0;
  }

  // ---------- düşman AI ----------
  updateEnemy(e, dt, Pl) {
    const G = this.G, isl = e.isl, T = e.T;
    e.mixer.update(dt);
    e.flash = Math.max(0, e.flash - dt * 9);
    e.aggro = Math.max(0, e.aggro - dt * 0.5);
    for (const m of e.mats) m.emissive.setRGB(e.flash * 0.6, e.flash * 0.55, e.flash * 0.5);
    // telegraf parlaması (silah)
    if (e.glow > 0) { e.glow -= dt * 2.5; for (const w of e.weapons) w.material.emissive.setRGB(e.glowCol.r * e.glow, e.glowCol.g * e.glow, e.glowCol.b * e.glow); }
    const ground = isl.heightAt(e.pos.x, e.pos.z);
    if (e.rise > 0) {
      e.rise -= dt * 1.3;
      e.pos.y = ground - Math.max(0, e.rise) * 1.8;
      if (Math.random() < 0.5) this.vfx.burstChunks(V(e.pos.x, ground + 0.1, e.pos.z), { n: 2, color: '#e3cf98', size: 0.06, speed: 1.5, up: 2.5 });
      if (e.rise <= 0) this.vfx.puff(V(e.pos.x, ground, e.pos.z), { n: 6, color: '#e9d7a5', size: 0.4, spread: 1.4, rise: 0.2 });
      this.place(e, dt);
      return;
    }
    if (e.dead) {
      e.t += dt;
      e.vel.x *= Math.exp(-dt * 4); e.vel.z *= Math.exp(-dt * 4); e.vel.y -= 14 * dt;
      e.pos.addScaledVector(e.vel, dt);
      if (e.pos.y < ground) { e.pos.y = ground; e.vel.y = 0; }
      if (e.t > 0.95 && !e.poofed) {
        e.poofed = true; e.remove = true;
        const c = e.pos.clone().add(V(0, 0.7 * T.scale, 0)), fx = FX[T.fx];
        this.vfx.burstChunks(c, { n: T.fx === 'bone' ? 26 : 14, color: fx.chunk, size: T.fx === 'bone' ? 0.09 : 0.07, speed: 3.5, up: 3 });
        this.vfx.puff(c, { n: 14, color: fx.puff, size: 0.45 * T.scale, spread: 1.6, rise: 0.8, life: 0.9 });
        G.sfx.poof?.();
      }
      this.place(e, dt);
      return;
    }
    const to = V(Pl.p.x - e.pos.x, 0, Pl.p.z - e.pos.z);
    const dist = to.length();
    const toN = to.clone().divideScalar(dist || 1);
    const want = Math.atan2(to.x, to.z);
    const turn = (rate) => { const d = Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw)); e.yaw += clamp(d, -rate * dt, rate * dt); };
    const hunting = e.hunter && !!G.quest?.skullHolder();
    const playerOk = Pl.ok(isl) && (!e.hunter || hunting);
    let mv = null, speed = 0;
    switch (e.state) {
      case 'move': {
        if (!playerOk) {
          this.release(e);
          // yuvasına (avcıysa kafatasının yanına) dön
          const home = (e.hunter && G.quest?.skullGuardPos()) || e.home;
          const hd = V(home.x - e.pos.x, 0, home.z - e.pos.z);
          if (hd.length() > 2.5) { mv = hd.normalize(); speed = T.speed * 0.7; e.anim('Walk', 0.2, 1.1); e.yaw = Math.atan2(hd.x, hd.z); }
          else e.anim('Idle');
          break;
        }
        turn(7);
        if (e.taunt > 0) { e.taunt -= dt; break; }
        if (hunting && !e.plan) { e.plan = T.moves[Math.floor(Math.random() * T.moves.length)]; e.engageT = 0; }
        if (e.token || hunting) {
          e.engageT += dt;
          if (e.engageT > 4) { this.release(e); e.plan = null; break; }
          if (e.plan === 'lunge' && dist > 2.8 && dist < 7) { e.state = 'lungeWind'; e.t = 0; e.restart('Duck', 1.4); this.telegraph(e, false); break; }
          if (dist > T.reach * 0.85) { mv = toN; speed = T.speed * 1.1; e.anim('Run', 0.15, speed / 3.2); }
          else if (e.plan === 'slam') { e.state = 'slamWind'; e.t = 0; G.sfx.growl?.(T.fx); }
          else { e.state = 'windup'; e.t = 0; e.wind = T.windup * rnd(0.95, 1.25); G.sfx.growl?.(T.fx); }
        } else {
          e.wait += dt;
          e.sideT -= dt; if (e.sideT <= 0) { e.side *= -1; e.sideT = rnd(2, 4.5); }
          if (dist > e.ringR + 3) { mv = toN; speed = T.speed; e.anim('Run', 0.15, speed / 3.2); }
          else {
            // çember: oyuncunun etrafında yana kay, mesafeyi koru
            const ang = Math.atan2(e.pos.z - Pl.p.z, e.pos.x - Pl.p.x) + e.side * 0.5;
            const tgt = V(Pl.p.x + Math.cos(ang) * e.ringR, 0, Pl.p.z + Math.sin(ang) * e.ringR);
            const d = V(tgt.x - e.pos.x, 0, tgt.z - e.pos.z);
            if (d.length() > 0.3) { mv = d.normalize(); speed = T.speed * 0.6; e.anim('Walk', 0.2, 1.1); } else e.anim('Idle');
            e.tauntCool -= dt;
            if (e.tauntCool <= 0 && dist < 7) {
              e.tauntCool = rnd(5, 10); e.taunt = 1.4;
              e.restart(['Wave', 'No', 'Yes'][Math.floor(Math.random() * 3)], 1);
              G.sfx.taunt?.(T.fx);
            }
          }
        }
        break;
      }
      case 'windup': {
        turn(2.6);
        e.t += dt;
        const u = clamp(e.t / e.wind, 0, 1);
        e.scrub('Sword', 0.40 * easeOut(u));
        if (u > 0.66 && !e.glinted) { e.glinted = true; this.telegraph(e, false); }
        if (u >= 1) { e.state = 'strike'; e.t = 0; e.glinted = false; e.struck = false; }
        break;
      }
      case 'strike': {
        e.t += dt;
        e.scrub('Sword', 0.40 + 0.22 * easeIn(clamp(e.t / 0.1, 0, 1)));
        if (e.t >= 0.06 && !e.struck) {
          e.struck = true; this.enemyStrike(e, dist, toN, false);
          if (e.state !== 'strike') break; // parry ile sendeledi
          e.vel.addScaledVector(V(Math.sin(e.yaw), 0, Math.cos(e.yaw)), 2.5);
        }
        if (e.t >= 0.1) { e.state = 'recover'; e.t = 0; }
        break;
      }
      case 'recover': {
        e.t += dt;
        if (e.cur === 'Sword') e.scrub('Sword', 0.62 + Math.max(0, e.t) * 0.6);
        if (e.t > 0.55) { this.release(e); e.state = 'move'; if (e.hunter) { e.plan = null; e.wait = 0; } }
        break;
      }
      case 'lungeWind': {
        turn(5); e.t += dt;
        if (e.t > 0.42) {
          e.state = 'lunge'; e.t = 0; e.restart('Jump', 1.3); e.struck = false;
          e.lungeDir = V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
          G.sfx.swoosh?.(0.9);
        }
        break;
      }
      case 'lunge': {
        e.t += dt;
        mv = e.lungeDir; speed = 9.5;
        if (!e.struck && (dist < T.reach * 0.85 || e.t > 0.45)) {
          e.struck = true; this.enemyStrike(e, dist, toN, false);
          mv = null;
          if (e.state !== 'lunge') break;
          e.state = 'recover'; e.t = 0; e.restart('Jump_Land', 1);
        }
        break;
      }
      case 'slamWind': {
        turn(2); e.t += dt;
        const u = clamp(e.t / 1.0, 0, 1);
        e.scrub('Sword', 0.42 * easeOut(u));
        if (u > 0.55 && !e.glinted) { e.glinted = true; this.telegraph(e, true); }
        if (u >= 1) { e.state = 'slam'; e.t = 0; e.glinted = false; e.struck = false; }
        break;
      }
      case 'slam': {
        e.t += dt;
        e.scrub('Sword', 0.42 + 0.25 * easeIn(clamp(e.t / 0.1, 0, 1)));
        if (!e.struck && e.t > 0.08) { e.struck = true; this.slam(e); }
        if (e.t > 0.1) { e.state = 'recover'; e.t = -0.4; }
        break;
      }
      case 'stagger': {
        e.t -= dt;
        if (e.t <= 0) { e.state = 'move'; e.wait = 0; }
        break;
      }
      case 'air': {
        e.vel.y -= 16 * dt;
        if (e.pos.y <= ground && e.vel.y < 0) {
          e.state = 'stagger'; e.t = 0.6; e.vel.y = 0; e.restart('Jump_Land', 1);
          this.vfx.puff(V(e.pos.x, ground, e.pos.z), { n: 8, color: '#e9d7a5', size: 0.35, spread: 1.5, rise: 0.2 });
          G.sfx.thud?.();
        }
        break;
      }
    }
    if (mv) e.pos.addScaledVector(mv, speed * dt);
    // fizik
    if (e.state !== 'air') { e.vel.x *= Math.exp(-dt * 7); e.vel.z *= Math.exp(-dt * 7); }
    e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
    if (e.state === 'air') e.pos.y += e.vel.y * dt;
    // ayrışma
    for (const o of this.enemies) {
      if (o === e || o.dead || o.rise > 0) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz), m = e.r + o.r;
      if (d < m && d > 1e-3) { e.pos.x += (dx / d) * (m - d) * 0.5; e.pos.z += (dz / d) * (m - d) * 0.5; }
    }
    if (dist < e.r + 0.4 && dist > 1e-3) { e.pos.x -= toN.x * (e.r + 0.4 - dist); e.pos.z -= toN.z * (e.r + 0.4 - dist); }
    for (const c of G.world.propColliders) {
      const dx = e.pos.x - c.x, dz = e.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + e.r;
      if (d < m && d > 1e-3) { e.pos.x += (dx / d) * (m - d); e.pos.z += (dz / d) * (m - d); }
    }
    const dc = Math.hypot(e.pos.x - isl.x, e.pos.z - isl.z), lim = isl.shore * 0.92;
    if (dc > lim) { e.pos.x = isl.x + ((e.pos.x - isl.x) / dc) * lim; e.pos.z = isl.z + ((e.pos.z - isl.z) / dc) * lim; }
    const g2 = isl.heightAt(e.pos.x, e.pos.z);
    if (e.state !== 'air') e.pos.y = g2; else e.pos.y = Math.max(e.pos.y, g2 - 0.01);
    this.place(e, dt);
  }

  place(e, dt) {
    // yön bağımlı yatma ve ezilme yayları
    e.leanB *= Math.exp(-dt * 7); e.leanS *= Math.exp(-dt * 7);
    e.sqv += (-e.sq * 220 - e.sqv * 14) * dt; e.sq += e.sqv * dt;
    const s = e.T.scale;
    e.obj.position.copy(e.pos);
    e.obj.rotation.set(-clamp(e.leanB, -1, 1) * 0.35, e.yaw, clamp(e.leanS, -1, 1) * 0.3, 'YXZ');
    e.obj.scale.set(s * (1 + e.sq * 0.012), s * (1 - e.sq * 0.016), s * (1 + e.sq * 0.012));
  }

  telegraph(e, unblockable) {
    this.telegraphFx(e, unblockable);
    if (this.net()) this.G.net.event({ k: 'tel', id: e.id, u: unblockable ? 1 : 0 });
  }
  telegraphFx(e, unblockable) {
    e.glow = 1.6; e.glowCol = unblockable ? new THREE.Color(1, 0.15, 0.1) : new THREE.Color(1, 0.85, 0.4);
    const p = e.weaponPos();
    this.vfx.flash(p, { size: unblockable ? 1.0 : 0.6, color: unblockable ? '#ff3b2f' : '#ffe08a', life: 0.3 });
    this.G.sfx.glint?.(unblockable);
  }

  enemyStrike(e, dist, toN, unblockable) {
    const G = this.G, Pl = G.player;
    const f = V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    G.sfx.swoosh?.(0.8);
    const tg = e.tgt;
    if (tg && !tg.local) {
      // uzak oyuncu: kesin menzil ve blok kontrolünü kurban kendi ekranında yapar
      if (dist < e.T.reach + 1.3) G.net.send('strike', { id: e.id, f: [r2(f.x), r2(f.z)], ep: [r2(e.pos.x), r2(e.pos.z)], dmg: e.T.dmg, u: unblockable ? 1 : 0 }, tg.id);
      return;
    }
    if (this.dead > 0 || Pl.mode !== 'world') return;
    const ok = dist < e.T.reach + 0.45 && f.dot(toN) > 0.45;
    if (!ok) return;
    if (this.receive(f, toN, unblockable, e.T.dmg) === 'parry') this.parried(e);
  }
  parried(e) {
    if (!e || e.dead) return;
    const f = V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    this.release(e); e.state = 'stagger'; e.t = 1.2; e.restart('HitReact', 0.8);
    e.vel.addScaledVector(f, -5); e.leanB += 1.4;
  }
  // istemci: kaptandan gelen düşman saldırısı
  incoming(m) {
    const G = this.G, Pl = G.player;
    if (this.dead > 0 || Pl.mode !== 'world') return;
    const e = this.byId(m.id);
    const f = V(m.f[0], 0, m.f[1]);
    const to = V(Pl.p.x - m.ep[0], 0, Pl.p.z - m.ep[1]); const dist = to.length();
    const toN = to.divideScalar(dist || 1);
    if (dist > (e ? e.T.reach : 2) + 0.9 || f.dot(toN) < 0.3) return;
    if (this.receive(f, toN, !!m.u, m.dmg) === 'parry') { if (e) e.leanB += 1.4; G.net.send('parried', m.id); }
  }
  // yerel oyuncuya gelen darbe: kaçış / parry / blok / hasar
  receive(f, toN, unblockable, dmg) {
    const G = this.G, Pl = G.player;
    if (this.iframe > 0) { this.float(Pl.p.clone().add(V(0, 1.7, 0)), tr("kaçtın!"), '#9fe7ff'); return 'dodge'; }
    const pf = V(-Math.sin(Pl.yaw), 0, -Math.cos(Pl.yaw));
    const facing = pf.dot(toN.clone().negate()) > 0.5;
    const guardPt = Pl.p.clone().add(V(0, 1.3, 0)).addScaledVector(pf, 0.8);
    if (!unblockable && this.blocking && facing && this.W().cls === 'melee') {
      if (this.blockT < 0.42) {
        G.sfx.parry?.();
        this.float(guardPt.clone().add(V(0, 0.3, 0)), tr("PARRY!"), '#7fe3ff', true);
        this.hitstop = 0.14; this.slowmo = 0.3; G.shake = Math.max(G.shake, 0.35); this.fovKick = 5;
        this.vfx.flash(guardPt, { size: 0.9, color: '#9fe7ff', life: 0.18 });
        this.vfx.ring(guardPt, { size: 2.8, color: '#9fe7ff', life: 0.3, ground: false });
        this.vfx.burstSparks(guardPt, { n: 36, color: '#cfefff', speed: 12 });
        return 'parry';
      }
      G.sfx.clang?.();
      this.hurt(Math.round(dmg * 0.25), f, true);
      this.vfx.burstSparks(guardPt, { n: 18, color: '#ffe0a0', speed: 9 });
      this.vfx.flash(guardPt, { size: 0.5, color: '#ffe0a0', life: 0.1 });
      return 'block';
    }
    this.hurt(dmg, f, false);
    return 'hit';
  }
  slam(e) {
    const f = V(Math.sin(e.yaw), 0, Math.cos(e.yaw));
    const c = e.pos.clone().addScaledVector(f, 1.6); c.y = e.isl.heightAt(c.x, c.z) + 0.05;
    this.slamAt(c);
    if (this.net()) this.G.net.event({ k: 'slam', c: [r2(c.x), r2(c.y), r2(c.z)] });
  }
  // yere vuruş: görüntü + yerel oyuncuya hasar (her ekran kendisi için hesaplar)
  slamAt(c) {
    const G = this.G, Pl = G.player;
    this.vfx.ring(c, { size: 9, color: '#ffcf8a', life: 0.5, ground: true });
    this.vfx.puff(c, { n: 18, color: '#e9d7a5', size: 0.6, spread: 4, rise: 0.4, life: 1.2 });
    this.vfx.burstChunks(c, { n: 24, color: '#e3cf98', size: 0.1, speed: 6, up: 5 });
    G.sfx.slam?.();
    const pd = Math.hypot(Pl.p.x - c.x, Pl.p.z - c.z);
    G.shake = Math.max(G.shake, clamp(1.1 - pd * 0.08, 0.2, 1));
    if (this.dead > 0 || Pl.mode !== 'world') return;
    if (pd < 3.6) {
      if (this.iframe > 0) { this.float(Pl.p.clone().add(V(0, 1.7, 0)), tr("kaçtın!"), '#9fe7ff'); return; }
      this.hurt(30, V(Pl.p.x - c.x, 0, Pl.p.z - c.z).normalize(), false);
      Pl.v.y = 4;
    }
  }
  hurt(dmg, dir, blocked) {
    const G = this.G, Pl = G.player;
    // zırh ve rom cesareti hasarı azaltır
    dmg *= (this.armor ?? 1) * (1 - 0.1 * Math.min(1, G.drunk || 0));
    if (!this.god) this.hp -= dmg;
    this.hurtT = blocked ? 0.25 : 0.6;
    G.shake = Math.max(G.shake, blocked ? 0.2 : 0.55);
    this.rollV += (Math.random() < 0.5 ? -1 : 1) * (blocked ? 1 : 2.5);
    Pl.dash = { vx: dir.x * (blocked ? 1.5 : 3.5), vz: dir.z * (blocked ? 1.5 : 3.5), t: 0.1 };
    if (!blocked) G.sfx.hurt?.();
    this.swing = this.swing && this.swing.t > this.swing.def.act[0] ? this.swing : null;
    if (this.hp <= 0 && this.dead <= 0) {
      this.hp = 0; this.dead = 3; this.swing = null; this.blocking = false;
      G.toast(tr("Öldün!"), tr("{0} düşman · {1} altın", this.kills, this.gold));
      G.sfx.sinkJingle();
    }
  }

  // ---------- eller ve silah ----------
  hands(dt, L, R, walk) {
    let pose, k = 18;
    const tool = this.G.player.tool;
    for (const m of Object.values(this.models)) m.visible = false;
    if (!WEAPONS[tool]) return null;
    const cls = this.W().cls, model = this.models[this.weapon];
    if (cls === 'throw') {
      // bomba: sağ elde, atarken öne savrulur
      if (model) model.visible = (this.G.inv?.bombs || 0) > 0;
      const th = this.throwT > 0 ? Math.sin(Math.min(1, (0.45 - this.throwT) / 0.45) * Math.PI) : 0;
      const p = V(0.2, -0.3 + walk * 0.012 + th * 0.18, -0.4 - th * 0.25);
      this.wp.lerp(p, 1 - Math.exp(-20 * dt)); this.wq.identity();
      R.copy(this.wp); L.set(-0.27, -0.62 + walk * 0.04, -0.28);
      return { k: 22 };
    }
    if (cls === 'melee') {
      if (model) model.visible = true;
      if (this.swing) {
        const s = this.swing, d = s.def, t = s.t;
        const [k0, k1, k2] = d.k.map((n) => SW[n]);
        let a, b, u;
        if (t < d.wind) { a = SW.idle; b = k0; u = easeOut(t / Math.max(0.001, d.wind)); }
        else if (t < d.act[1]) {
          const tt = (t - d.wind) / (d.act[1] - d.wind);
          if (tt < 0.5) { a = k0; b = k1; u = easeIn(tt * 2) * 0.6 + tt * 0.8; u = clamp(u, 0, 1); } else { a = k1; b = k2; u = easeOut((tt - 0.5) * 2); }
        } else { a = k2; b = SW.idle; u = ease((t - d.act[1]) / (d.dur - d.act[1])); }
        pose = { p: a.p.clone().lerp(b.p, u), q: a.q.clone().slerp(b.q, u) };
        k = 70;
      } else if (this.charging) {
        const c = clamp((this.charge - 0.3) / 0.32, 0, 1);
        const sh = Math.sin(this.charge * 45) * 0.005 * c;
        pose = { p: SW.idle.p.clone().lerp(SW.h0.p, ease(c)).add(V(sh, sh, 0)), q: SW.idle.q.clone().slerp(SW.h0.q, ease(c)) };
        k = 25;
      } else if (this.blocking) { pose = SW.block; k = 35; }
      else pose = { p: SW.idle.p.clone().add(V(0, walk * 0.012, 0)), q: SW.idle.q };
      if (this.dodgeT > 0) pose = { p: pose.p.clone().add(V(0, -0.08, 0.05)), q: pose.q };
      if (this.dead > 0) pose = { p: V(0.3, -0.8, -0.2), q: SW.idle.q };
      this.wp.lerp(pose.p, 1 - Math.exp(-k * dt)); this.wq.slerp(pose.q, 1 - Math.exp(-k * dt));
      R.copy(this.wp);
      L.set(-0.27, -0.62 + walk * 0.04, -0.28);
    } else {
      if (model) model.visible = true;
      let p, q;
      if (!this.loaded) {
        const r = this.reload / (this.W().reload || 2.2);
        const u = Math.sin(clamp(1 - r, 0, 1) * Math.PI);
        p = PI.idle.p.clone().lerp(PI.reload.p, u); q = PI.idle.q.clone().slerp(PI.reload.q, u);
        L.set(-0.1 + u * 0.15, -0.4 + u * 0.05 + Math.sin(this.reload * 18) * 0.03 * u, -0.32);
      } else {
        p = PI.idle.p.clone().lerp(PI.aim.p, this.aim); q = PI.idle.q.clone().slerp(PI.aim.q, this.aim);
        L.set(-0.27, -0.62 + walk * 0.04, -0.28);
      }
      p.add(V(0, walk * 0.01 * (1 - this.aim), this.recoil * 0.08));
      q = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.recoil * 0.35));
      this.wp.lerp(p, 1 - Math.exp(-25 * dt)); this.wq.slerp(q, 1 - Math.exp(-25 * dt));
      R.copy(this.wp);
      k = 30;
    }
    return { k };
  }
  placeWeapon() {
    const Pl = this.G.player;
    if (!this.armed() || Pl.external()) { for (const m of Object.values(this.models)) m.visible = false; return; }
    const end = Pl.bones.R.end.getWorldPosition(V());
    const w = this.models[this.weapon]; if (!w) return;
    const cls = this.W().cls;
    w.position.copy(end);
    w.quaternion.copy(this.wq);
    if (cls === 'gun') w.position.add(V(0.01, 0.075, -0.05));
    else if (cls === 'throw') w.position.add(V(0, 0.02, -0.04));
    else w.position.add(V(0, -0.02, 0).applyQuaternion(this.wq));
    w.visible = w.visible && !Pl.thirdPerson;
    // pala izi: vuruş penceresinde bıçağın ucunu kaydet
    const s = this.swing;
    if (this.W().cls === 'melee' && s && s.t > s.def.wind * 0.5 && s.t < s.def.act[1] + 0.06 && !Pl.thirdPerson) {
      w.updateMatrixWorld(true);
      this.vfx.trailPush(w.localToWorld(V(0, 1.05, 0)), w.localToWorld(V(0, 0.2, 0)));
    }
  }

  // ---------- arayüz ----------
  ui() {
    const root = document.createElement('div');
    root.id = 'combat';
    root.innerHTML = tr("\n      <div class=\"panel\"><b>Antrenman</b>\n        <div class=\"kv\"><kbd>Sol tık</kbd> kombo (3. vuruş bitirici) · <b2>basılı tut</b2>: ağır vuruş, havaya kaldırır</div>\n        <div class=\"kv\"><kbd>Shift</kbd>+<kbd>Sol tık</kbd> koşarak saldırı · <kbd>Q</kbd> atıl (dokunulmaz)</div>\n        <div class=\"kv\"><kbd>Sağ tık</kbd> blok · parlamayı görünce blok = <b2>parry</b2> · kırmızı parlama bloklanmaz, atıl!</div>\n        <div class=\"kv\"><kbd>1</kbd> Pala <kbd>2</kbd> Tabanca <kbd>Teker</kbd> değiştir</div>\n        <hr>\n        <div class=\"kv\"><kbd>Z</kbd> İskelet <kbd>X</kbd> Kafasız <kbd>C</kbd> Sharky <kbd>B</kbd> Mako</div>\n        <div class=\"kv\"><kbd>N</kbd> dalga <kbd>K</kbd> temizle <kbd>I</kbd> ölümsüz: <span id=\"cgod\">kapalı</span></div>\n        <hr>\n        <div class=\"stats\"><span>Öldürülen <b id=\"ckills\">0</b></span><span>Altın <b id=\"cgold\">0</b></span><span>Dalga <b id=\"cwave\">0</b></span><span>Düşman <b id=\"calive\">0</b></span></div>\n      </div>\n      <div class=\"hpbox\"><div class=\"hp\"><i></i></div><span id=\"chp\">100</span></div>\n      <div class=\"weap\" id=\"cweap\"></div>\n      <div class=\"hitmark\" id=\"chit\">✕</div>\n      <div class=\"vig\" id=\"cvig\"></div>\n      <div id=\"cfloats\"></div><div id=\"cbars\"></div>");
    document.getElementById('hud').append(root);
    this.el = {
      root, panel: root.querySelector('.panel'), hpbox: root.querySelector('.hpbox'), kills: root.querySelector('#ckills'), gold: root.querySelector('#cgold'), wave: root.querySelector('#cwave'), alive: root.querySelector('#calive'),
      god: root.querySelector('#cgod'), hp: root.querySelector('.hp i'), hpn: root.querySelector('#chp'), weap: root.querySelector('#cweap'),
      hit: root.querySelector('#chit'), vig: root.querySelector('#cvig'), floats: root.querySelector('#cfloats'), bars: root.querySelector('#cbars'),
    };
    this.floats = []; this.bars = [];
    this.el.panel.style.display = 'none';
  }
  float(pos, text, color, big = false) {
    const d = document.createElement('div');
    d.className = 'fnum' + (big ? ' big' : '');
    d.textContent = text; d.style.color = color;
    this.el.floats.append(d);
    this.floats.push({ d, pos: pos.clone(), t: 0, vx: rnd(-0.3, 0.3) });
  }
  project(p) {
    const v = p.clone().project(this.G.camera);
    if (v.z > 1) return null;
    return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight];
  }
  hud(dt) {
    const E = this.el;
    const Pl = this.G.player;
    const fighting = this.enemies.some((e) => !e.dead && this.onIsland(e.isl));
    E.hpbox.style.display = this.testMode || fighting || this.hp < this.maxHp ? 'flex' : 'none';
    E.weap.style.display = this.armed() && (this.testMode || Pl.mode === 'world') ? 'block' : 'none';
    E.kills.textContent = this.kills; E.gold.textContent = this.gold; E.wave.textContent = this.wave;
    E.alive.textContent = this.enemies.filter((e) => !e.dead).length;
    E.god.textContent = this.god ? tr("açık") : tr("kapalı");
    E.hp.style.width = `${(this.hp / this.maxHp) * 100}%`; E.hpn.textContent = Math.ceil(this.hp);
    const Wd = this.W(), rr = RARITY[this.G.inv?.[this.weapon] ?? 0];
    const nm = `<span style="color:${rr.color}">${rr.name} ${Wd.name}</span>`;
    const w = Wd.cls === 'melee'
      ? `${nm}${this.blocking ? tr(" · blok") : ''}${this.charging ? (this.chargeFull ? tr(" · HAZIR") : tr(" · şarj")) : ''}${this.swing ? ' · ' + this.swing.def.name : ''}`
      : Wd.cls === 'gun' ? `${nm} · ${this.loaded ? (Wd.shells > 1 ? `${this.shells}/${Wd.shells}` : 'dolu') : tr("doluyor…")}`
        : tr("{0} · {1} adet", nm, this.G.inv?.bombs || 0);
    if (E.weap._t !== w) { E.weap.innerHTML = w; E.weap._t = w; }
    this.marker = Math.max(0, (this.marker || 0) - dt);
    E.hit.style.opacity = this.marker > 0 ? 1 : 0;
    E.vig.style.opacity = this.hurtT > 0 ? Math.min(1, this.hurtT * 1.6) : (this.hp < 30 ? 0.35 + Math.sin(performance.now() / 200) * 0.1 : 0);
    for (const f of this.floats) {
      f.t += dt;
      const s = this.project(f.pos.clone().add(V(f.vx * f.t, f.t * 1.1, 0)));
      if (!s || f.t > 0.9) { f.d.remove(); f.dead = true; continue; }
      f.d.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.3 - f.t) * 1.5})`;
      f.d.style.opacity = 1 - Math.max(0, f.t - 0.5) / 0.4;
    }
    this.floats = this.floats.filter((f) => !f.dead);
    const live = this.enemies.filter((e) => !e.dead && e.hp < e.T.hp && e.rise <= 0);
    while (this.bars.length < live.length) { const b = document.createElement('div'); b.className = 'ebar'; b.innerHTML = '<i></i>'; E.bars.append(b); this.bars.push(b); }
    this.bars.forEach((b, i) => {
      const e = live[i];
      if (!e) { b.style.display = 'none'; return; }
      const s = this.project(e.pos.clone().add(V(0, 1.95 * e.T.scale, 0)));
      if (!s) { b.style.display = 'none'; return; }
      b.style.display = 'block';
      b.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -50%)`;
      b.firstChild.style.width = `${(e.hp / e.T.hp) * 100}%`;
    });
  }
}
