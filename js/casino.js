// Kumar Koyu: ahtapot krupiyeli blackjack (en fazla 4 oyuncu).
// Bahisler tayfa kasasından. Bütün durum kaptanda; istemciler eylem yollar, kartları durumdan çizer.
// Kurallar: krupiye 17'de durur, blackjack 3:2 öder, kazanç 1:1, berabere iade.
import * as THREE from 'three';
import { tr } from './i18n.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const BETS = [25, 50, 100, 200];
const HIDDEN = 99;
const cardVal = (c) => { const r = c % 13; return r === 0 ? 11 : r >= 9 ? 10 : r + 1; };
export function handTotal(h) {
  let t = 0, aces = 0;
  for (const c of h) { if (c === HIDDEN) continue; t += cardVal(c); if (c % 13 === 0) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return t;
}
const cardName = (c) => (c === HIDDEN ? '🂠' : RANKS[c % 13] + SUITS[Math.floor(c / 13) % 4]);

// kart dokuları (önbellek)
const texCache = new Map();
function cardTex(c) {
  if (texCache.has(c)) return texCache.get(c);
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 176;
  const g = cv.getContext('2d');
  g.fillStyle = c === HIDDEN ? '#5b2a86' : '#fbf6ea'; g.beginPath(); g.roundRect(2, 2, 124, 172, 12); g.fill();
  if (c === HIDDEN) {
    g.strokeStyle = '#c9a3ff'; g.lineWidth = 4; g.beginPath(); g.roundRect(12, 12, 104, 152, 8); g.stroke();
    g.fillStyle = '#c9a3ff'; g.font = '64px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🐙', 64, 90);
  } else {
    const red = [1, 2].includes(Math.floor(c / 13) % 4);
    g.fillStyle = red ? '#c0261d' : '#1b1b22';
    g.font = 'bold 34px serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText(RANKS[c % 13], 10, 8); g.font = '30px serif'; g.fillText(SUITS[Math.floor(c / 13) % 4], 10, 42);
    g.font = '72px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SUITS[Math.floor(c / 13) % 4], 64, 104);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(c, t);
  return t;
}

export class Casino {
  constructor(game, A, isl) {
    this.G = game; this.A = A; this.isl = isl;
    const g = new THREE.Group(); this.root = g;
    // masa adanın ortasında, krupiye limana bakar
    const port = game.world.named.port;
    const ang = Math.atan2(port.x - isl.x, port.z - isl.z);
    this.f = V(Math.sin(ang), 0, Math.cos(ang)); // krupiyeden oyunculara
    this.r = V(this.f.z, 0, -this.f.x);
    const c = V(isl.x, 0, isl.z).addScaledVector(this.f, 2);
    c.y = isl.heightAt(c.x, c.z);
    this.c = c;
    g.position.copy(c); g.rotation.y = ang;
    const wood = new THREE.MeshStandardMaterial({ color: '#5a3a1e', roughness: 0.9 });
    // yarım ay masa
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.1, 40, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#1f6b45', roughness: 1 }));
    felt.position.y = 0.95; g.add(felt);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 0.14, 40, 1, true, -Math.PI / 2, Math.PI), wood); rim.position.y = 0.95; g.add(rim);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.9, 20, 1, false, -Math.PI / 2, Math.PI), wood); base.position.y = 0.45; g.add(base);
    // tabureler
    this.seatAng = [-62, -22, 22, 62].map((d) => (d * Math.PI) / 180);
    this.seatAng.forEach((a) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.6, 10), wood); s.position.set(Math.sin(a) * 2.75, 0.3, Math.cos(a) * 2.75); g.add(s); });
    // meyhane
    if (A.models.Environment_House3) { const h = A.clone('Environment_House3'); h.scale.setScalar(0.85); h.position.set(0, 0, -6.5); g.add(h); }
    // fenerler
    const lamp = new THREE.PointLight('#ffcf8a', 5, 14); lamp.position.set(0, 3.4, 0.6); g.add(lamp);
    // ahtapot krupiye
    this.octo = this.buildOcto(); this.octo.scale.setScalar(0.78); this.octo.position.set(0, 1.05, -1.2); g.add(this.octo);
    game.scene.add(g);
    game.world.propColliders.push({ x: c.x, z: c.z, r: 2.2 }, { x: c.x - this.f.x * 6.5, z: c.z - this.f.z * 6.5, r: 4 });
    this.cards = []; // çizilen kartlar
    this.anims = [];
    this.st = { ph: 'idle', t: 0, turn: -1, seats: [null, null, null, null], dealer: [], rnd: 0, hole: 0 };
    this.deck = []; this.dealQ = [];
    // arayüz
    const el = document.createElement('div'); el.id = 'bj'; document.getElementById('hud').append(el); this.el = el;
  }

  buildOcto() {
    const g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: '#8a4fb0', roughness: 0.7, flatShading: true });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), skin); head.scale.set(1, 1.2, 0.95); head.position.y = 1.15; g.add(head);
    const white = new THREE.MeshStandardMaterial({ color: '#fff' }), black = new THREE.MeshBasicMaterial({ color: '#111' });
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), white); e.position.set(s * 0.28, 1.2, 0.62); g.add(e);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), black); p.position.set(s * 0.28, 1.2, 0.77); g.add(p);
    }
    // krupiye şapkası ve papyon
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.45, 14), new THREE.MeshStandardMaterial({ color: '#1b1b22' })); hat.position.y = 2.15; g.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 16), hat.material); brim.position.y = 1.93; g.add(brim);
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: '#c0261d' })); bow.position.set(0, 0.5, 0.62); g.add(bow);
    // 8 kol: küre zincirleri (eğri boyunca yerleşir)
    // 8 kol × 14 parça tek çizimde (instancing)
    this.armMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), skin, 8 * 14);
    this.armMesh.castShadow = true; this.armMesh.frustumCulled = false; g.add(this.armMesh);
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.arms = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, segs = [];
      for (let k = 0; k < 14; k++) segs.push({ i: i * 14 + k, r: 0.15 * (1 - k / 16) + 0.03 });
      this.arms.push({ a, segs, base: V(Math.sin(a) * 0.5, 0.6, Math.cos(a) * 0.45), reach: null, ext: 0 });
    }
    return g;
  }
  // kol eğrisi: taban → yukarı kavis → uç
  layArm(arm, tip, t) {
    const b = arm.base, mid = b.clone().lerp(tip, 0.5).add(V(0, 0.5 + 0.2 * Math.sin(t * 2 + arm.a), 0));
    arm.segs.forEach((sg, k) => {
      const u = k / (arm.segs.length - 1);
      const p = b.clone().multiplyScalar((1 - u) ** 2).addScaledVector(mid, 2 * u * (1 - u)).addScaledVector(tip, u * u);
      this._m.compose(p, this._q, this._s.setScalar(sg.r));
      this.armMesh.setMatrixAt(sg.i, this._m);
    });
    this.armMesh.instanceMatrix.needsUpdate = true;
  }
  // masa-lokal yuvalar
  seatSlot(i, n) { const a = this.seatAng[i]; return V(Math.sin(a) * 1.55, 1.01, Math.cos(a) * 1.55).add(V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar((n - 1) * 0.2)); }
  dealerSlot(n) { return V(-0.45 + n * 0.32, 1.01, -0.35); }
  seatStand(i) { const a = this.seatAng[i]; return this.root.localToWorld(V(Math.sin(a) * 3.1, 0, Math.cos(a) * 3.1)); }
  mySeat() { const me = this.G.quest.me(); return this.st.seats.findIndex((s) => s && s.id === me); }

  // ---------- etkileşim ----------
  interactables() {
    const G = this.G, P = G.player, list = [];
    if (P.mode !== 'world') return list;
    const mine = this.mySeat();
    if (mine >= 0) return list;
    this.st.seats.forEach((s, i) => {
      if (s) return;
      list.push({ id: 'seat' + i, world: this.seatStand(i).add(V(0, 0.9, 0)), r: 0.8, reach: 3.2, text: tr("<b>[E]</b> Masaya otur ({0}. koltuk)", i + 1), press: () => this.act('sit', i) });
    });
    return list;
  }
  prompt() {
    const s = this.st, i = this.mySeat(); if (i < 0) return null;
    const me = s.seats[i];
    if (s.ph === 'bet' || s.ph === 'idle') return tr("<b>1–4</b> bahis ({0}) · <b>Boşluk</b> kalk", BETS.join(' / '));
    if (s.ph === 'play' && s.turn === i && !me.done) return tr("<b>[E]</b> Kart çek · <b>F</b> Dur");
    return tr("<b>Boşluk</b> kalk");
  }
  act(op, arg) {
    const Q = this.G.quest;
    if (Q.auth()) this.apply(op, arg, Q.me(), this.G.net?.active ? this.G.net.name : tr("Sen"));
    else this.G.net.send('q', { a: 'bj', op, arg });
  }
  // ---------- kaptan ----------
  apply(op, arg, who, name) {
    const G = this.G, Q = G.quest, s = this.st;
    const i = s.seats.findIndex((x) => x && x.id === who);
    switch (op) {
      case 'sit': if (i < 0 && !s.seats[arg]) { s.seats[arg] = { id: who, name: name || G.net?.remotes.get(who)?.name || tr("Korsan"), bet: 0, hand: [], done: false, res: '', pay: 0 }; if (s.ph === 'idle') { s.ph = 'bet'; s.t = 15; } } break;
      case 'leave': if (i >= 0) s.seats[i] = null; break;
      case 'bet': {
        if (i < 0 || s.ph !== 'bet') break;
        const me = s.seats[i], amt = BETS[arg] ?? 0;
        Q.wallet += me.bet; // eski bahsi iade et
        if (amt > Q.wallet) { me.bet = 0; break; }
        Q.wallet -= amt; me.bet = amt; G.sfx.chips?.();
        if (s.seats.every((x) => !x || x.bet > 0)) s.t = Math.min(s.t, 2);
        break;
      }
      case 'hit': if (s.ph === 'play' && s.turn === i) { this.deal(i); s.t = 15; } break;
      case 'stand': if (s.ph === 'play' && s.turn === i) { s.seats[i].done = true; this.nextTurn(); } break;
    }
    Q.dirty = true;
  }
  shuffle() { const d = []; for (let k = 0; k < 2; k++) for (let c = 0; c < 52; c++) d.push(c); for (let k = d.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [d[k], d[j]] = [d[j], d[k]]; } this.deck = d; }
  deal(i) {
    const s = this.st, c = this.deck.pop() ?? Math.floor(Math.random() * 52);
    if (i < 0) s.dealer.push(c); else s.seats[i].hand.push(c);
    this.G.sfx.cardFlip?.();
    if (i >= 0) {
      const tot = handTotal(s.seats[i].hand);
      if (tot >= 21 && s.ph === 'play') { s.seats[i].done = true; if (tot > 21) s.seats[i].res = 'BATTI'; this.nextTurn(); }
    }
  }
  nextTurn() {
    const s = this.st;
    const n = s.seats.findIndex((x) => x && x.bet > 0 && !x.done);
    if (n >= 0) { s.turn = n; s.t = 15; } else { s.turn = -1; s.ph = 'dealer'; s.t = 1; s.hole = 1; }
  }
  updateHost(dt) {
    const G = this.G, Q = G.quest, s = this.st;
    // ayrılan oyuncuların koltuğu boşalır
    if (G.net?.active) s.seats.forEach((x, i) => { if (x && x.id !== Q.me() && !G.net.remotes.has(x.id)) { s.seats[i] = null; Q.dirty = true; } });
    const seated = s.seats.some((x) => x);
    s.t -= dt;
    switch (s.ph) {
      case 'idle': if (seated) { s.ph = 'bet'; s.t = 15; Q.dirty = true; } break;
      case 'bet':
        if (!seated) { s.ph = 'idle'; Q.dirty = true; break; }
        if (s.t <= 0) {
          if (!s.seats.some((x) => x && x.bet > 0)) { s.t = 15; break; }
          this.shuffle(); s.dealer = []; s.hole = 0; s.rnd++;
          s.seats.forEach((x) => { if (x) { x.hand = []; x.done = x.bet <= 0; x.res = ''; x.pay = 0; } });
          this.dealQ = [];
          for (let k = 0; k < 2; k++) { s.seats.forEach((x, i) => { if (x && x.bet > 0) this.dealQ.push(i); }); this.dealQ.push(-1); }
          s.ph = 'deal'; s.t = 0.3; Q.dirty = true;
        }
        break;
      case 'deal':
        if (s.t <= 0) {
          if (this.dealQ.length) { this.deal(this.dealQ.shift()); s.t = 0.55; }
          else {
            s.seats.forEach((x) => { if (x && x.bet > 0 && handTotal(x.hand) === 21) { x.done = true; x.res = 'BLACKJACK'; } });
            s.ph = 'play'; this.nextTurn();
          }
          Q.dirty = true;
        }
        break;
      case 'play': if (s.t <= 0 && s.turn >= 0) { s.seats[s.turn].done = true; this.nextTurn(); Q.dirty = true; } break;
      case 'dealer':
        if (s.t <= 0) {
          const live = s.seats.some((x) => x && x.bet > 0 && handTotal(x.hand) <= 21 && x.res !== 'BLACKJACK');
          if (live && handTotal(s.dealer) < 17) { this.deal(-1); s.t = 0.8; }
          else { this.payout(); s.ph = 'payout'; s.t = 6; }
          Q.dirty = true;
        }
        break;
      case 'payout':
        if (s.t <= 0) { s.seats.forEach((x) => { if (x) { x.bet = 0; x.hand = []; x.res = ''; x.pay = 0; x.done = false; } }); s.dealer = []; s.hole = 0; s.ph = seated ? 'bet' : 'idle'; s.t = 15; Q.dirty = true; }
        break;
    }
  }
  payout() {
    const Q = this.G.quest, s = this.st, d = handTotal(s.dealer), dbj = s.dealer.length === 2 && d === 21;
    for (const x of s.seats) {
      if (!x || x.bet <= 0) continue;
      const p = handTotal(x.hand), bj = x.hand.length === 2 && p === 21;
      let pay = 0;
      if (p > 21) { x.res = 'BATTI'; }
      else if (bj && !dbj) { pay = Math.round(x.bet * 2.5); x.res = 'BLACKJACK'; }
      else if (d > 21 || p > d) { pay = x.bet * 2; x.res = 'KAZANDI'; }
      else if (p === d && !(dbj && !bj)) { pay = x.bet; x.res = 'BERABERE'; }
      else x.res = 'KAYBETTİ';
      x.pay = pay; Q.wallet += pay;
    }
  }
  snapshot() {
    const s = this.st;
    return { ph: s.ph, t: Math.round(s.t * 10) / 10, turn: s.turn, rnd: s.rnd, hole: s.hole, dealer: s.dealer.map((c, k) => (k === 1 && !s.hole ? HIDDEN : c)), seats: s.seats };
  }
  applySnapshot(b) {
    if (!b) return;
    const o = this.st;
    const me = this.G.quest.me(), i = b.seats.findIndex((x) => x && x.id === me);
    if (b.ph === 'payout' && o.ph !== 'payout' && i >= 0) this.resultToast(b.seats[i]);
    this.st = b;
  }
  resultToast(x) {
    if (!x || !x.res) return;
    const G = this.G;
    const col = x.pay > x.bet ? '#7ee08a' : x.pay === x.bet ? '#ffc94d' : '#ff5a4f';
    G.toast(tr(x.res), x.pay > 0 ? tr("+{0} altın kasaya", x.pay) : tr("{0} altın ahtapotun", x.bet), col);
    if (x.pay > x.bet) G.sfx.coin?.(); else if (!x.pay) G.sfx.hic?.();
  }

  // ---------- her kare ----------
  update(dt, t, I) {
    const G = this.G, P = G.player, s = this.st, Q = G.quest;
    if (Q.auth()) { const was = s.ph; this.updateHost(dt); if (was !== 'payout' && s.ph === 'payout') { const i = this.mySeat(); if (i >= 0) this.resultToast(s.seats[i]); } }
    // oturan oyuncu: koltukta kilitli
    const i = this.mySeat();
    if (i >= 0) {
      if (P.mode !== 'world' || P.inWater) { this.act('leave'); }
      else {
        P.locked = 'seat'; const sp = this.seatStand(i); P.p.x = sp.x; P.p.z = sp.z;
        if (I.jumpPressed) { this.act('leave'); P.locked = null; }
        if (I.ePressed && s.ph === 'play' && s.turn === i) this.act('hit');
      }
    } else if (P.locked === 'seat') P.locked = null;
    // görüntü: sadece yakındayken
    const near = G.camera.position.distanceTo(this.c) < 70;
    this.root.visible = true;
    if (!near) { if (this.el.style.display !== 'none') { this.el.style.display = 'none'; document.getElementById('status').style.visibility = ''; } return; }
    this.syncCards(dt, t);
    this.hud(i);
  }
  key(code) {
    const i = this.mySeat(); if (i < 0) return false;
    const m = /^Digit([1-4])$/.exec(code);
    if (m) { this.act('bet', +m[1] - 1); return true; }
    if (code === 'KeyF') { this.act('stand'); return true; }
    return false;
  }
  // durumdaki kartları masaya çiz; yeni kartlar ahtapot koluyla gelir
  syncCards(dt, t) {
    const s = this.st;
    const want = [];
    s.seats.forEach((x, i) => { if (x) x.hand.forEach((c, n) => want.push({ key: `s${i}_${n}_${s.rnd}`, c, slot: this.seatSlot(i, n), seat: i })); });
    s.dealer.forEach((c, n) => want.push({ key: `d_${n}_${s.rnd}`, c, slot: this.dealerSlot(n), seat: -1 }));
    const keys = new Set(want.map((w) => w.key));
    this.cards = this.cards.filter((k) => { if (!keys.has(k.key)) { k.m.removeFromParent(); return false; } return true; });
    for (const w of want) {
      let k = this.cards.find((x) => x.key === w.key);
      if (!k) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.5), new THREE.MeshStandardMaterial({ map: cardTex(HIDDEN), roughness: 0.8, side: THREE.DoubleSide }));
        m.rotation.x = -Math.PI / 2; this.root.add(m);
        k = { key: w.key, m, c: HIDDEN, t: 0, from: V(0, 1.6, -0.9), slot: w.slot };
        this.cards.push(k);
        // boştaki bir kol bu kartı taşır
        const arm = this.arms.filter((a) => !a.reach).sort((a, b) => Math.abs(Math.atan2(w.slot.x, w.slot.z) - a.a) - Math.abs(Math.atan2(w.slot.x, w.slot.z) - b.a))[0];
        if (arm) { arm.reach = k; arm.ext = 0; }
      }
      if (k.c !== w.c && k.t >= 1) { k.c = w.c; k.m.material.map = cardTex(w.c); k.m.material.needsUpdate = true; this.G.sfx.cardFlip?.(); }
      k.target = w.c;
    }
    // kart uçuşu
    for (const k of this.cards) {
      if (k.t < 1) {
        k.t = Math.min(1, k.t + dt * 2.2);
        const u = k.t, p = k.from.clone().lerp(k.slot, u); p.y += Math.sin(u * Math.PI) * 0.6;
        k.m.position.copy(p);
        if (k.t >= 1 && k.target !== undefined && k.target !== HIDDEN) { k.c = k.target; k.m.material.map = cardTex(k.c); k.m.material.needsUpdate = true; }
      } else k.m.position.copy(k.slot);
    }
    // kollar: kart taşıyan uzanır, diğerleri dalgalanır
    const octoInv = this.octo.matrixWorld.clone().invert();
    for (const arm of this.arms) {
      let tip;
      if (arm.reach) {
        const k = arm.reach;
        const wp = this.root.localToWorld(k.m.position.clone());
        tip = wp.applyMatrix4(octoInv);
        if (k.t >= 1) { arm.ext += dt * 3; if (arm.ext > 0.4) arm.reach = null; }
      } else {
        const a = arm.a + Math.sin(t * 0.9 + arm.a * 3) * 0.25;
        tip = V(Math.sin(a) * 1.3, -0.4 + Math.sin(t * 1.7 + arm.a) * 0.2, Math.cos(a) * 1.1);
      }
      this.layArm(arm, tip, t);
    }
    this.octo.rotation.y = Math.sin(t * 0.5) * 0.15;
    this.octo.position.y = 0.95 + Math.sin(t * 1.3) * 0.05;
  }
  hud(myIdx) {
    const s = this.st, P = this.G.player;
    const d = P.mode === 'world' ? P.p.distanceTo(this.c) : 99;
    const st = document.getElementById('status');
    if (d > 14 && myIdx < 0) { this.el.style.display = 'none'; if (st) st.style.visibility = ''; return; }
    this.el.style.display = 'block'; if (st) st.style.visibility = 'hidden';
    const ph = { idle: tr("Masaya otur"), bet: tr("Bahisler · {0} sn", Math.max(0, Math.ceil(s.t))), deal: tr("Kartlar dağıtılıyor…"), play: tr("Sıra: {0} · {1} sn", s.seats[s.turn]?.name || '—', Math.max(0, Math.ceil(s.t))), dealer: tr("Ahtapot oynuyor…"), payout: tr("Sonuçlar") }[s.ph];
    const dt = handTotal(s.dealer);
    const rows = s.seats.map((x, i) => {
      if (!x) return tr("<div class=\"bjs empty\">{0}. koltuk boş</div>", i + 1);
      const tot = handTotal(x.hand);
      const cls = `${i === s.turn ? 'turn' : ''} ${i === myIdx ? 'me' : ''}`;
      return `<div class="bjs ${cls}"><b>${esc(x.name)}</b> <small>${x.bet ? x.bet + ' ⛁' : tr("bahis yok")}</small><span class="bjc">${x.hand.map(cardName).join(' ')}</span>${x.hand.length ? ` <i>${tot}</i>` : ''}${x.res ? ` <em class="r${x.pay > x.bet ? 'w' : x.pay ? 'p' : 'l'}">${tr(x.res)}</em>` : ''}</div>`;
    }).join('');
    const html = tr("<h4>🐙 Ahtapot Blackjack</h4><div class=\"bjph\">{0}</div>\n      <div class=\"bjd\">Krupiye: <span class=\"bjc\">{1}</span>{2}</div>{3}\n      <div class=\"bjk\">Kasa: <b>{4}</b> altın{5}</div>", ph, s.dealer.map(cardName).join(' ') || '—', s.dealer.length ? ` <i>${dt}${s.dealer.includes(HIDDEN) ? '+?' : ''}</i>` : '', rows, this.G.quest.wallet, myIdx >= 0 ? ` · ${this.prompt()}` : '');
    if (this.el._h !== html) { this.el.innerHTML = html; this.el._h = html; }
  }
  dispose() { this.root.removeFromParent(); this.el.remove(); const st = document.getElementById('status'); if (st) st.style.visibility = ''; if (this.G.player.locked === 'seat') this.G.player.locked = null; }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
