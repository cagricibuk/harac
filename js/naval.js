// Deniz savaşı: gemi topları, gülleler, rastgele korsan gemileri.
// Çok oyunculuda korsanlar ve gerçek (hasar veren) gülleler kaptanda hesaplanır;
// diğerleri aynı gülleleri görüntü olarak uçurur.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { waterHeight } from './ocean.js';
import { SHIP, K } from './ship.js';
import { rollLoot } from './quest.js';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (x) => Math.round(x * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const BALL_SPEED = 52;
const GRAV = 9.8;
const CANNON_SCALE = 1.15;
// gemi-lokal top yerleri: [x, z]; +z / -z yanları
const SPOTS = [[-1.12, 3.45], [4.3, 3.45], [-1.12, -3.45], [4.3, -3.45]];
const PIRATE_NAMES = [tr("Kara Yüzgeç"), tr("Paslı Çapa"), tr("Tuzlu Diş"), tr("Gece Martısı"), tr("Kanlı Midye"), tr("Yarım Ay")];

// gövde içinde mi? (gemi-lokal nokta)
function inHull(l) {
  const x0 = -9.3 * K, x1 = 5.8 * K;
  if (l.x < x0 || l.x > x1 || l.y < -2.2 || l.y > 3.4) return false;
  const bowT = clamp((-l.x - 4 * K) / (5.3 * K), 0, 1); // pruvaya doğru daralır
  const half = SHIP.halfW * (1 - bowT * 0.75);
  return Math.abs(l.z) < half;
}

// gemi topu modeli: dış grup yöne döner, iç grup namluyu kaldırır
function makeCannon(A) {
  const holder = new THREE.Group(), inner = new THREE.Group();
  const m = A.clone('Prop_Cannon');
  m.scale.setScalar(CANNON_SCALE);
  inner.add(m); holder.add(inner);
  return { holder, inner };
}

class Pirate {
  constructor(N, id, pos, yaw) {
    this.N = N; this.id = id;
    this.name = PIRATE_NAMES[id % PIRATE_NAMES.length];
    this.pos = pos.clone(); this.yaw = yaw; this.speed = 4; this.yawRate = 0;
    this.hp = 100; this.sinkT = 0; this.fireQ = []; this.reload = { 1: rnd(1, 3), '-1': rnd(1, 3) }; this.alerted = false;
    this.heave = 0; this.pitch = 0; this.roll = 0; this.flash = 0;
    this.root = N.makeHull();
    // tayfa: köpekbalığı adamlar ve iskeletler
    this.mixers = [];
    const crew = [['Characters_Skeleton', SHIP.helm.clone(), Math.PI / 2], ['Characters_Skeleton', V(-1.12, SHIP.mainDeckY, 1.9), 0], ['Characters_Skeleton_Headless', V(4.3, SHIP.mainDeckY, -1.9), Math.PI], ['Characters_Skeleton_Headless', V(-12.5, SHIP.foreDeckY + 0.4, 0), -Math.PI / 2]];
    for (const [name, p, ry] of crew) {
      const g = N.A.models[name]; if (!g) continue;
      const o = SkeletonUtils.clone(g.scene);
      o.position.copy(p); o.rotation.y = ry;
      o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
      const mx = new THREE.AnimationMixer(o);
      const clip = g.animations.find((c) => c.name === 'Idle');
      if (clip) { const a = mx.clipAction(clip); a.time = Math.random(); a.play(); }
      this.mixers.push(mx);
      this.root.add(o);
    }
    this.cannons = SPOTS.map(([x, z]) => {
      const c = makeCannon(N.A);
      const side = Math.sign(z);
      c.holder.position.set(x, SHIP.mainDeckY + 0.47 * CANNON_SCALE, z);
      c.holder.rotation.y = side * Math.PI / 2;
      c.inner.rotation.z = -0.12;
      c.side = side;
      this.root.add(c.holder);
      return c;
    });
    N.G.scene.add(this.root);
    this.place(0, N.G.t);
    // sağlık çubuğu
    this.bar = document.createElement('div'); this.bar.className = 'pbar';
    this.bar.innerHTML = `<span>${this.name}</span><div><i></i></div>`;
    document.getElementById('hud').append(this.bar);
  }
  forward() { return V(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }
  sideN(s) { return V(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(s); }
  place(dt, t) {
    const f = this.forward(), r = this.sideN(1);
    const S = (lx, lz) => waterHeight(this.pos.x - f.x * lx + r.x * lz, this.pos.z - f.z * lx + r.z * lz, t);
    const hb = S(-6 * K, 0), hs = S(4.5 * K, 0), hp = S(0, -2.2 * K), hst = S(0, 2.2 * K), hc = S(0, 0);
    const mean = (hb + hs + hp + hst + hc * 2) / 6;
    const sink = this.sinkT * this.sinkT * 0.12;
    const heaveT = mean + 1.7 - sink;
    const pitchT = -Math.atan2(hb - hs, 10.5 * K) + this.sinkT * 0.04;
    const rollT = -Math.atan2(hst - hp, 4.4 * K) * 0.9 + this.yawRate * this.speed * 0.05 + this.sinkT * 0.05;
    const k = dt ? 1 - Math.exp(-4 * dt) : 1;
    this.heave += (heaveT - this.heave) * k; this.pitch += (pitchT - this.pitch) * k; this.roll += (rollT - this.roll) * k;
    this.root.position.set(this.pos.x, this.heave, this.pos.z);
    this.root.rotation.set(this.roll, this.yaw, this.pitch, 'YZX');
    this.root.updateMatrixWorld(true);
  }
  dispose() { this.root.removeFromParent(); this.bar.remove(); }
}

export class Naval {
  constructor(game, A) {
    this.G = game; this.A = A;
    const S = game.ship;
    this.balls = []; this.pirates = []; this.nextId = 1;
    // tehdit düzeni: sakin dönem → korsan → çatışma biter → yine sakin dönem
    this.calm = 240; this.mounted = null; this.hook = null;
    // oyuncu gemisinin topları
    this.cannons = SPOTS.map(([x, z], i) => {
      const c = makeCannon(A);
      const side = Math.sign(z);
      c.i = i; c.side = side; c.baseYaw = side > 0 ? Math.PI : 0; // oyuncunun dışarı bakış açısı
      c.holder.position.set(x, SHIP.mainDeckY + 0.47 * CANNON_SCALE, z);
      c.holder.rotation.y = side * Math.PI / 2;
      c.seat = V(x, SHIP.mainDeckY + 0.02, z - side * 2.3);
      c.reload = 0; c.recoil = 0;
      S.root.add(c.holder);
      return c;
    });
    // gülle modeli
    this.ballProto = A.clone('Prop_CannonBall');
    this.ballProto.scale.setScalar(0.9);
    // yörünge önizlemesi
    const pts = new Float32Array(48 * 3);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.arc = new THREE.Points(lg, new THREE.PointsMaterial({ color: '#ffe7a3', size: 0.22, transparent: true, opacity: 0.85, depthWrite: false }));
    this.arc.frustumCulled = false; this.arc.visible = false;
    game.scene.add(this.arc);
    this.landMark = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.7, 24), new THREE.MeshBasicMaterial({ color: '#ffe7a3', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    this.landMark.rotation.x = -Math.PI / 2; this.landMark.visible = false;
    game.scene.add(this.landMark);
  }

  get auth() { return !this.G.net?.client; }
  net() { return !!this.G.net?.active; }

  // ---- korsan gövdesi: oyuncu gemisinin parçalarından koyu renkli kopya ----
  makeHull() {
    const S = this.G.ship;
    const root = new THREE.Group();
    if (!this.hullMat) {
      let src = null;
      S.parts.static.traverse((o) => { if (o.isMesh && !src) src = o.material; });
      this.hullMat = src.clone();
      this.hullMat.color = new THREE.Color(0.8, 0.64, 0.62);
    }
    for (const [k, p] of Object.entries(S.parts)) {
      const c = p.clone(true);
      c.traverse((o) => { if (o.isMesh) { o.material = this.hullMat; o.castShadow = true; } });
      if (k.startsWith('sail')) c.scale.set(1.05, 1, 1);
      if (k.startsWith('sail') || k.startsWith('yard')) c.rotation.y = 0;
      if (k.startsWith('anchor')) c.position.y = 0;
      root.add(c);
    }
    // kara bayrak
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ color: '#15151a', side: THREE.DoubleSide, roughness: 1 }));
    const skull = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), new THREE.MeshBasicMaterial({ color: '#efe6cc', side: THREE.DoubleSide }));
    skull.position.z = 0.01; flag.add(skull);
    flag.rotation.y = Math.PI / 2;
    const top = S.parts.flagMain?.position || V(4, 18, 0);
    flag.position.set(top.x + 1.3, top.y - 0.3, 0);
    root.add(flag);
    root.userData.flag = flag;
    return root;
  }

  // ---- etkileşim ----
  interactables() {
    const G = this.G, P = G.player, list = [];
    if (P.mode !== 'ship' || P.locked || P.held) return list;
    // kanca: denizde yüzen ganimeti güverteye çek
    const me = G.ship.root.localToWorld(P.p.clone());
    for (const it of G.quest.items) {
      if (it.where !== 'world' || !it.float) continue;
      const d = Math.hypot(it.pos.x - me.x, it.pos.z - me.z);
      if (d > 22) continue;
      list.push({
        id: 'hook' + it.id, world: it.obj.position.clone().add(V(0, 0.4, 0)), r: 2.2, reach: 26, holdable: true,
        text: tr("<b>[E basılı]</b> Kancayla çek: {0} <b>({1})</b>", it.def.name, it.def.value),
        hold: (dt, h) => {
          h.p = (h.p || 0) + dt / 1.4;
          this.hook = { it, t: 0.15 };
          h.snd = (h.snd || 0) - dt; if (h.snd < 0) { h.snd = 0.25; G.sfx.chain?.(); }
          if (h.p >= 1) {
            const fwd = V(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
            const local = P.p.clone().addScaledVector(fwd, 0.9); local.y = P.p.y;
            G.quest.applyDrop(it, 'ship', local, false);
            if (G.net?.client) { G.quest.pend.set(it.id, G.quest.clock); G.net.send('q', { a: 'hook', id: it.id, p: [r2(local.x), r2(local.y), r2(local.z)] }); }
            G.sfx.splash(0.6); G.sfx.pickup();
            this.hook = null;
          }
          return h.p;
        },
      });
    }
    for (const c of this.cannons) {
      list.push({ id: 'cannon' + c.i, local: c.holder.position.clone().add(V(0, 0.4, 0)), r: 0.9, reach: 2.6, text: tr("<b>[E]</b> Topa geç"), press: () => this.mount(c) });
    }
    return list;
  }
  mount(c) {
    const P = this.G.player;
    this.mounted = c;
    P.locked = 'cannon'; P.seat = c.seat; P.activity = { kind: 'idle', t: 0 };
    P.yaw = c.baseYaw; P.pitch = 0.08;
    this.G.sfx.knock();
  }
  dismount() {
    const P = this.G.player;
    this.mounted = null; P.locked = null; P.seat = null;
    this.arc.visible = false; this.landMark.visible = false;
  }

  // ---- her kare: girişten sonra, oyuncu hareketinden önce ----
  update(dt, t, I) {
    const G = this.G, P = G.player, S = G.ship;
    const live = G.mode === 'sail' && !G.combat.testMode;
    if (this.mounted && (P.locked !== 'cannon' || P.mode !== 'ship' || !live)) this.dismount();
    // top
    for (const c of this.cannons) {
      c.reload = Math.max(0, c.reload - dt);
      c.recoil *= Math.exp(-dt * 6);
      c.inner.position.x = c.recoil * 0.55;
    }
    const m = this.mounted;
    if (m) {
      P.yaw = m.baseYaw + clamp(wrap(P.yaw - m.baseYaw), -0.7, 0.7);
      P.pitch = clamp(P.pitch, -0.12, 0.42);
      m.holder.rotation.y = P.yaw - Math.PI / 2;
      m.inner.rotation.z = -Math.max(0, P.pitch + 0.05);
      if (I.lmbPressed) { if (m.reload <= 0) this.fireCannon(m); else G.sfx.dryClick?.(); }
    }
    if (live) {
      if (this.auth) this.updateAI(dt, t); else this.clientMove(dt);
      for (const p of this.pirates) this.animatePirate(p, dt, t);
    }
    this.updateBalls(dt, t);
    this.updateHook(dt);
    this.hud();
  }
  // topun arkasından biraz yukarıdan bak
  cameraAdjust(cam) {
    if (!this.mounted) return;
    cam.position.y += 0.6;
  }
  // kamera hazır olduktan sonra: yörünge önizlemesi
  afterCamera() {
    const m = this.mounted;
    if (!m) { this.arc.visible = false; this.landMark.visible = false; return; }
    const { o, v } = this.shot(m);
    const pos = this.arc.geometry.attributes.position;
    const p = o.clone(), vel = v.clone();
    let landed = null, n = 0;
    for (let i = 0; i < 48; i++) {
      pos.setXYZ(i, p.x, p.y, p.z); n = i;
      for (let k = 0; k < 3; k++) { vel.y -= GRAV * 0.025; p.addScaledVector(vel, 0.025); }
      if (p.y < waterHeight(p.x, p.z, this.G.t)) { landed = p.clone(); break; }
    }
    for (let i = n + 1; i < 48; i++) pos.setXYZ(i, p.x, p.y, p.z);
    pos.needsUpdate = true;
    this.arc.visible = true;
    this.landMark.visible = !!landed;
    if (landed) this.landMark.position.set(landed.x, waterHeight(landed.x, landed.z, this.G.t) + 0.1, landed.z);
  }
  // namlu ağzı ve atış hızı (kamera yönünde)
  shot(c) {
    const G = this.G, cam = G.camera;
    const o = c.inner.localToWorld(V(-0.95, 0.18, 0));
    const dir = V(0, 0, -1).applyQuaternion(cam.quaternion);
    const v = dir.multiplyScalar(BALL_SPEED).add(G.ship.velocity);
    return { o, v };
  }
  fireCannon(c) {
    const G = this.G;
    const { o, v } = this.shot(c);
    c.reload = 3.2 * (1 - 0.15 * (this.G.ship.upg?.cannon || 0)); c.recoil = 1;
    G.shake = Math.max(G.shake, 0.45);
    G.player.pitch += 0.03;
    this.muzzleFx(o, v.clone().normalize());
    const mine = { owner: 'crew', by: G.net?.me || 'me' };
    if (!this.net() || this.auth) {
      this.spawnBall(o, v, { ...mine, auth: true });
      if (this.net()) G.net.event({ k: 'ball', o: [r2(o.x), r2(o.y), r2(o.z)], v: [r2(v.x), r2(v.y), r2(v.z)], ow: 'crew', by: mine.by });
    } else {
      this.spawnBall(o, v, { ...mine, auth: false });
      G.net.send('fire', { o: [r2(o.x), r2(o.y), r2(o.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
    }
  }
  // kaptan: istemcinin atışı
  remoteFire(m, from) {
    const o = V(...m.o), v = V(...m.v);
    this.spawnBall(o, v, { owner: 'crew', by: from, auth: true, silent: true });
    this.G.net.event({ k: 'ball', o: m.o, v: m.v, ow: 'crew', by: from });
  }
  // herkese gelen gülle olayı
  onBall(m) {
    const me = this.G.net?.me;
    if (m.by === me) return;
    const o = V(...m.o), v = V(...m.v);
    this.spawnBall(o, v, { owner: m.ow, by: m.by, auth: false, silent: true });
    this.muzzleFx(o, v.clone().normalize());
  }
  muzzleFx(o, d) {
    const G = this.G, fx = G.combat.vfx;
    fx.flash(o, { size: 1.6, color: '#ffb347', life: 0.12 });
    fx.burstSparks(o, { n: 18, color: '#ffc061', speed: 16, len: 0.4, dir: d, cone: 0.3, life: 0.22 });
    fx.puff(o.clone().addScaledVector(d, 0.6), { n: 14, color: '#dedad2', size: 0.7, spread: 1.4, rise: 0.6, life: 2.2, vel: d.clone().multiplyScalar(5) });
    const cam = G.camera.position;
    G.sfx.cannon?.(clamp(1 - cam.distanceTo(o) / 260, 0.15, 1));
  }
  spawnBall(o, v, opts) {
    const mesh = this.ballProto.clone(true);
    mesh.position.copy(o);
    this.G.scene.add(mesh);
    this.balls.push({ mesh, p: o.clone(), v: v.clone(), life: 9, ...opts });
  }

  // ---- gülleler ----
  updateBalls(dt, t) {
    const G = this.G, S = G.ship;
    for (const b of this.balls) {
      b.v.y -= GRAV * dt;
      b.p.addScaledVector(b.v, dt);
      b.mesh.position.copy(b.p);
      b.life -= dt;
      if (Math.random() < dt * 30) G.combat.vfx.puff(b.p.clone(), { n: 1, color: '#cfcac0', size: 0.25, spread: 0.1, rise: 0.1, life: 0.6 });
      // çarpma: korsan gövdesi (mürettebat güllesi), oyuncu gemisi (korsan güllesi)
      if (b.owner === 'crew') {
        for (const p of this.pirates) {
          if (p.sinkT > 0) continue;
          const l = p.root.worldToLocal(b.p.clone());
          if (inHull(l)) { this.hitPirate(p, b); b.dead = true; break; }
        }
      } else {
        const l = S.root.worldToLocal(b.p.clone());
        if (inHull(l)) { this.hitShip(b, l); b.dead = true; }
        else if (b.auth) this.hitPlayers(b);
      }
      if (b.dead) continue;
      const wh = waterHeight(b.p.x, b.p.z, t);
      const gh = G.world.groundHeight(b.p.x, b.p.z);
      if (b.p.y < Math.max(wh, gh) || b.life <= 0) {
        b.dead = true;
        if (gh > wh) {
          G.combat.vfx.puff(b.p.clone(), { n: 14, color: '#e9d7a5', size: 0.8, spread: 2.5, rise: 0.6, life: 1.4 });
          G.combat.vfx.burstChunks(b.p.clone(), { n: 16, color: '#d9bf86', size: 0.12, speed: 6, up: 5 });
          G.sfx.thud?.();
        } else {
          G.drops.emit(V(b.p.x, wh, b.p.z), V(0, 7, 0), 46, 4.5, 0.16, 1.4);
          G.foam?.spawn(b.p.x, b.p.z, 1.6, 6);
          G.combat.vfx.ring(V(b.p.x, wh + 0.05, b.p.z), { size: 5, color: '#ffffff', life: 0.6, ground: true, opacity: 0.6 });
          const d = G.camera.position.distanceTo(b.p);
          if (d < 160) G.sfx.splash(clamp(1.6 - d / 80, 0.3, 1.6));
        }
      }
    }
    this.balls = this.balls.filter((b) => { if (b.dead) b.mesh.removeFromParent(); return !b.dead; });
  }
  hitFx(p, big = true) {
    const G = this.G, fx = G.combat.vfx;
    fx.flash(p, { size: 1.2, color: '#ffd28a', life: 0.12 });
    fx.burstChunks(p, { n: big ? 30 : 14, color: '#8a5a2b', size: 0.16, speed: 8, up: 5 });
    fx.puff(p, { n: 12, color: '#bdb5a6', size: 0.9, spread: 2, rise: 0.6, life: 1.6 });
    const d = G.camera.position.distanceTo(p);
    G.sfx.woodHit?.(clamp(1.4 - d / 120, 0.2, 1.4));
  }
  // bomba hasarı (kaptan uygular)
  bombPirate(p, dmg) {
    if (!this.auth) { this.G.net.send('pdmg', { id: p.id, dmg }); return; }
    p.hp -= dmg; p.flash = 1;
    if (p.hp <= 0 && p.sinkT <= 0) this.sinkPirate(p);
  }
  hitPirate(p, b) {
    this.hitFx(b.p);
    p.flash = 1;
    if (!b.auth) return;
    p.hp -= 13 * (1 + 0.2 * (this.G.ship.upg?.cannon || 0));
    if (b.by === (this.G.net?.me || 'me')) this.G.combat.marker = 0.25;
    if (p.hp <= 0 && p.sinkT <= 0) this.sinkPirate(p);
  }
  hitShip(b, local) {
    const G = this.G, S = G.ship, P = G.player;
    this.hitFx(b.p);
    if (P.mode === 'ship') G.shake = Math.max(G.shake, clamp(1 - P.p.distanceTo(local) / 25, 0.25, 0.9));
    if (!b.auth) return;
    const fr = SHIP.floodRect;
    const x = clamp(local.x, fr.x0 + 0.6, fr.x1 - 0.6), z = clamp(local.z, -fr.z + 0.8, fr.z - 0.8);
    if (Math.random() < 0.6) S.addHole(V(x, SHIP.mainDeckY, z));
    this.hitPlayers(b, 4.5);
  }
  // güllenin yakınındaki oyuncular yaralanır
  hitPlayers(b, radius = 1.6) {
    const G = this.G;
    for (const q of G.quest.players()) {
      if (q.p.distanceTo(b.p) > radius || b['hit' + q.id]) continue;
      b['hit' + q.id] = true;
      const dir = b.v.clone().setY(0).normalize();
      if (q.id === G.quest.me()) G.combat.hurt(28, dir, false);
      else G.net.send('hurt', { dmg: 28, d: [r2(dir.x), r2(dir.z)] }, q.id);
    }
  }

  // ---- korsanlar (kaptan hesaplar) ----
  updateAI(dt, t) {
    const G = this.G, S = G.ship, Q = G.quest;
    // ortaya çıkma
    const k = Q.dayT / Q.dayLen;
    const alive = this.pirates.filter((p) => p.sinkT <= 0);
    const W = G.world, nearPort = Math.hypot(W.port.end.x - S.pos.x, W.port.end.z - S.pos.z) < 260;
    if (Q.phase === 'hunt' && !alive.length) {
      // sakin dönem bitince her saniye küçük bir olasılıkla ufukta yelken belirir (limandayken değil)
      this.calm -= dt;
      if (this.calm <= 0 && !nearPort && Math.random() < dt / 35) this.spawnPirate();
    }
    // gün batımına doğru ikinci korsan olabilir
    if (Q.phase === 'hunt' && k > 0.8 && alive.length === 1 && alive[0].alerted && !this.second && Math.random() < dt / 90) { this.second = true; this.spawnPirate(); }
    for (const p of this.pirates) this.thinkPirate(p, dt, t);
    // vazgeçme: uzun süre uzakta kalırsan korsan izini kaybeder
    for (const p of alive) {
      const d = Math.hypot(p.pos.x - S.pos.x, p.pos.z - S.pos.z);
      p.lostT = d > 380 ? (p.lostT || 0) + dt : 0;
      if (p.lostT > (p.alerted ? 25 : 60) || d > 700) { p.gone = true; if (p.alerted) G.toast(tr("Korsanlar izini kaybetti"), tr("Ufuk bir süre sakin")); this.endEncounter(); }
    }
    this.pirates = this.pirates.filter((p) => { if (p.sinkT > 11 || p.gone) { p.dispose(); return false; } return true; });
  }
  spawnPirate(at = null) {
    const G = this.G, S = G.ship, W = G.world;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, d = rnd(300, 420);
      const x = at ? at.x : S.pos.x + Math.cos(a) * d, z = at ? at.z : S.pos.z + Math.sin(a) * d;
      if (!at) {
        if (W.islands.some((is) => Math.hypot(is.x - x, is.z - z) < is.shore + 70)) continue;
        if (Math.hypot(W.port.end.x - x, W.port.end.z - z) < 220) continue;
      }
      const yaw = Math.atan2(S.pos.z - z, -(S.pos.x - x)); // pruva gemimize
      const p = new Pirate(this, this.nextId++, V(x, 0, z), yaw);
      this.pirates.push(p);
      return p;
    }
    return null;
  }
  thinkPirate(p, dt, t) {
    const G = this.G, S = G.ship, W = G.world;
    if (p.sinkT > 0) { p.sinkT += dt; p.speed *= Math.exp(-dt * 0.8); p.pos.addScaledVector(p.forward(), p.speed * dt); return; }
    const to = V(S.pos.x - p.pos.x, 0, S.pos.z - p.pos.z);
    const d = to.length(); to.divideScalar(d || 1);
    const bearing = Math.atan2(to.z, -to.x); // bu yöne dönerse pruva hedefe bakar
    let want, spd;
    const nearPort = Math.hypot(W.port.end.x - S.pos.x, W.port.end.z - S.pos.z) < 150;
    if (d > 260 || S.sinking || nearPort) {
      // devriye: gemiye doğru ama yavaş
      want = bearing + Math.sin(t * 0.05 + p.id) * 0.5; spd = 5.5;
      if (nearPort && d < 300) want = bearing + Math.PI; // limanda saldırmaz
    } else {
      if (!p.alerted) { p.alerted = true; G.toast(tr("Korsan!"), tr("{0} borda ateşine hazırlanıyor", p.name)); G.sfx.horn?.(); }
      // borda: hedefi yanına alacak şekilde dön, mesafeyi 45–80 m'de tut
      const a1 = bearing + Math.PI / 2, a2 = bearing - Math.PI / 2;
      want = Math.abs(wrap(a1 - p.yaw)) < Math.abs(wrap(a2 - p.yaw)) ? a1 : a2;
      const side = Math.sign(wrap(want - bearing));
      if (d > 75) want -= side * clamp((d - 75) / 60, 0.3, 0.8); else if (d < 42) want += side * 0.45;
      spd = d > 120 ? 9 : 6.5;
    }
    // sıradaki toplar
    for (const q of p.fireQ) { q.t -= dt; if (q.t <= 0) { q.done = true; this.pirateFire(p, q.c); } }
    p.fireQ = p.fireQ.filter((q) => !q.done);
    // ada ve kaya kaçınma
    const f = p.forward();
    for (const c of W.shipColliders) {
      const ax = p.pos.x + f.x * 45, az = p.pos.z + f.z * 45;
      if (Math.hypot(ax - c.x, az - c.z) < c.r + 25 || Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < c.r + 18) {
        const away = Math.atan2(p.pos.z - c.z, -(p.pos.x - c.x));
        want = away; break;
      }
    }
    const dy = wrap(want - p.yaw);
    p.yawRate += (clamp(dy * 0.6, -0.22, 0.22) - p.yawRate) * Math.min(1, dt * 1.5);
    p.yaw += p.yawRate * dt;
    p.speed += (spd - p.speed) * Math.min(1, dt * 0.3);
    p.pos.addScaledVector(f, p.speed * dt);
    // oyuncu gemisiyle çarpışma: it
    const dd = Math.hypot(p.pos.x - S.pos.x, p.pos.z - S.pos.z);
    if (dd < 26 && dd > 0.1) { p.pos.x += (p.pos.x - S.pos.x) / dd * (26 - dd); p.pos.z += (p.pos.z - S.pos.z) / dd * (26 - dd); }
    for (const c of W.shipColliders) {
      const e = Math.hypot(p.pos.x - c.x, p.pos.z - c.z), m = c.r + 2 * K;
      if (e < m && e > 0.1) { p.pos.x += (p.pos.x - c.x) / e * (m - e); p.pos.z += (p.pos.z - c.z) / e * (m - e); }
    }
    // ateş: hedef bir yanın bakış açısındaysa
    if (d < 175 && !S.sinking && p.alerted) {
      for (const s of [1, -1]) {
        p.reload[s] -= dt;
        const n = p.sideN(s);
        if (p.reload[s] <= 0 && n.dot(to) > Math.cos(0.42)) {
          const k = G.quest.dayT / G.quest.dayLen;
          p.reload[s] = rnd(5.5, 7) * (k > 0.7 ? 0.8 : 1);
          p.cannons.filter((c) => c.side === s).forEach((c, i) => p.fireQ.push({ t: i * 0.3 + rnd(0, 0.15), c }));
        }
      }
    }
  }
  pirateFire(p, c) {
    const G = this.G, S = G.ship;
    if (!this.pirates.includes(p) || p.sinkT > 0) return;
    const o = c.inner.localToWorld(V(-0.95, 0.18, 0));
    // öngörülü nişan: düşük açılı balistik çözüm, iki tur
    const tgt = S.root.localToWorld(V(rnd(-14, 8), rnd(1, 3), rnd(-3, 3)));
    let aim = tgt.clone(), v = null;
    for (let it = 0; it < 2; it++) {
      const dx = aim.x - o.x, dz = aim.z - o.z, h = aim.y - o.y, dist = Math.hypot(dx, dz);
      const s2 = BALL_SPEED ** 2, disc = s2 * s2 - GRAV * (GRAV * dist * dist + 2 * h * s2);
      if (disc < 0) return;
      const th = Math.atan((s2 - Math.sqrt(disc)) / (GRAV * dist));
      const tof = dist / (BALL_SPEED * Math.cos(th));
      v = V(dx / dist * Math.cos(th), Math.sin(th), dz / dist * Math.cos(th)).multiplyScalar(BALL_SPEED);
      aim = tgt.clone().addScaledVector(S.velocity, tof);
    }
    // isabetsizlik: yakında daha iyi nişan
    const err = clamp(dist2(o, tgt) / 1200, 0.06, 0.12);
    v.x += rnd(-1, 1) * BALL_SPEED * err; v.z += rnd(-1, 1) * BALL_SPEED * err; v.y += rnd(-1, 1) * BALL_SPEED * err * 0.5;
    this.spawnBall(o, v, { owner: 'pirate', auth: true });
    this.muzzleFx(o, v.clone().normalize());
    if (this.net()) G.net.event({ k: 'ball', o: [r2(o.x), r2(o.y), r2(o.z)], v: [r2(v.x), r2(v.y), r2(v.z)], ow: 'pirate', by: 'p' + p.id });
  }
  sinkPirate(p) {
    const G = this.G, Q = G.quest;
    p.sinkT = 0.001;
    G.toast(tr("{0} batıyor!", p.name), tr("Ganimeti denizden topla"));
    G.sfx.sinkJingle?.();
    // yüzen ganimet
    const n = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const kind = i === 0 && Math.random() < 0.6 ? 'chest' : i === 1 ? rollLoot(Math.random, 2) : 'bag';
      const pos = p.pos.clone().add(V(rnd(-9, 9), 0, rnd(-9, 9)));
      pos.y = waterHeight(pos.x, pos.z, G.t);
      const it = Q.spawnItem(kind, pos, false, `p${p.id}${kind}${i}`);
      it.float = true; Q.place(it); Q.dirty = true;
    }
    this.endEncounter();
  }
  // çatışma bitti: 3–4 dakika sakin (akşam biraz daha kısa)
  endEncounter() {
    const Q = this.G.quest, k = Q.dayT / Q.dayLen;
    this.calm = Math.max(this.calm, rnd(180, 250) * (k > 0.7 ? 0.65 : 1));
  }
  animatePirate(p, dt, t) {
    for (const m of p.mixers) m.update(dt);
    p.flash = Math.max(0, p.flash - dt * 4);
    p.place(dt, t);
    const fl = p.root.userData.flag;
    if (fl) fl.rotation.y = Math.PI / 2 + Math.sin(t * 6 + p.id) * 0.25;
    // batarken duman ve köpük
    if (p.sinkT > 0 && Math.random() < dt * 8) {
      const q = p.root.localToWorld(V(rnd(-14, 8), 2, rnd(-3, 3)));
      this.G.combat.vfx.puff(q, { n: 2, color: '#77736c', size: 1.2, spread: 1, rise: 1.6, life: 2.5 });
      this.G.foam?.spawn(q.x, q.z, 1.2, 3);
    }
  }

  // ---- ağ ----
  snapshot() { return this.pirates.map((p) => [p.id, r2(p.pos.x), r2(p.pos.z), r2(p.yaw), Math.max(0, Math.round(p.hp)), r2(p.sinkT), r2(p.speed), r2(p.yawRate)]); }
  applySnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, yaw, hp, sinkT, spd, yr] of list) {
      seen.add(id);
      let p = this.pirates.find((q) => q.id === id);
      if (!p) { p = new Pirate(this, id, V(x, 0, z), yaw); this.pirates.push(p); }
      if (Math.hypot(p.pos.x - x, p.pos.z - z) > 30) p.pos.set(x, 0, z);
      p.np = V(x, 0, z); p.nyaw = yaw; p.hp = hp; p.speed = spd; p.yawRate = yr;
      if (sinkT > 0 && p.sinkT <= 0) { this.G.toast(tr("{0} batıyor!", p.name), tr("Ganimeti denizden topla")); this.G.sfx.sinkJingle?.(); }
      if (sinkT > 0 && !p.alerted) p.alerted = true;
      if (hp < 100 && !p.alerted) p.alerted = true;
      p.sinkT = sinkT;
    }
    for (const p of [...this.pirates]) if (!seen.has(p.id)) { p.dispose(); this.pirates = this.pirates.filter((q) => q !== p); }
  }
  // istemci: tahmin + yumuşak düzeltme
  clientMove(dt) {
    for (const p of this.pirates) {
      p.pos.addScaledVector(p.forward(), p.speed * dt);
      p.yaw += p.yawRate * dt;
      if (p.np) { p.pos.lerp(p.np, Math.min(1, dt * 2)); p.yaw += wrap(p.nyaw - p.yaw) * Math.min(1, dt * 2); }
      if (p.sinkT > 0) p.sinkT += dt * 0.0; // kaptandan gelir
    }
  }

  // kanca ipi: elden ganimete
  updateHook(dt) {
    if (!this.rope) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      this.rope = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#c9a36b' }));
      this.rope.frustumCulled = false; this.G.scene.add(this.rope);
    }
    const h = this.hook;
    if (h) h.t -= dt;
    if (!h || h.t <= 0 || h.it.where !== 'world') { this.rope.visible = false; this.hook = null; return; }
    const a = this.G.camera.localToWorld(V(0.25, -0.35, -0.6)), b = h.it.obj.position;
    const pos = this.rope.geometry.attributes.position;
    pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y + 0.3, b.z); pos.needsUpdate = true;
    this.rope.visible = true;
  }

  // ---- arayüz ----
  hud() {
    const G = this.G, cam = G.camera;
    for (const p of this.pirates) {
      const top = p.root.localToWorld(V(-2, 22, 0));
      const d = cam.position.distanceTo(p.root.position);
      const v = top.clone().project(cam);
      const show = G.playing && G.mode === 'sail' && v.z < 1 && d < 320 && p.sinkT <= 0 && (p.alerted || d < 200);
      p.bar.style.display = show ? 'block' : 'none';
      if (!show) continue;
      p.bar.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
      p.bar.querySelector('i').style.width = `${p.hp}%`;
      p.bar.querySelector('span').textContent = `${p.name} · ${Math.round(d)} m`;
    }
  }
  prompt() {
    const m = this.mounted; if (!m) return null;
    return m.reload > 0 ? tr("<b>Doluyor…</b> {0} sn · <b>[E]</b> bırak", m.reload.toFixed(1)) : tr("<b>Sol tık</b> ateş · <b>fare</b> nişan · <b>[E]</b> bırak");
  }
  clear() {
    for (const p of this.pirates) p.dispose();
    for (const b of this.balls) b.mesh.removeFromParent();
    this.pirates = []; this.balls = [];
  }
}
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
