// Çok oyunculu: eşler arası oda (Trystero / Nostr röleleri), oyuncu ve gemi senkronu, yakınlık sesi.
// Odayı kuran "host": gemi fiziği onda hesaplanır, diğerleri kontrol isteği yollar.
// ?local adres parametresiyle aynı tarayıcıdaki sekmeler arasında BroadcastChannel ile test edilir.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { SHIP } from './ship.js';
import { CHARS } from './chars.js';
import { BodyProps, TOOL_CODES, HELD_CODES } from './bodyprops.js';
import { tr } from './i18n.js';

const APP_ID = 'harac.cagricibuk.github.io';
const TRYSTERO = 'https://cdn.jsdelivr.net/npm/trystero@0.22.0/+esm';
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const LOCAL = new URLSearchParams(location.search).has('local');
const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUVYZ';
const ANIMS = ['Idle', 'Walk', 'Run', 'Jump_Idle', 'Sword', 'Wave', 'Yes', 'No', 'Punch', 'Jump', 'Duck', 'Death'];
const ONCE = new Set(['Wave', 'Yes', 'No', 'Punch', 'Jump', 'Duck', 'Death']);
const TINTS = [null, '#8fb7ff', '#ffb38f', '#a9f0a0'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- yerel test odası (BroadcastChannel), Trystero ile aynı arayüz ----
class LocalRoom {
  constructor(code) {
    this.id = Math.random().toString(36).slice(2, 10);
    this.bc = new BroadcastChannel('harac-room-' + code);
    this.peers = new Set(); this.recv = {};
    this.onJoin = () => {}; this.onLeave = () => {};
    this.bc.onmessage = ({ data: m }) => {
      if (m.from === this.id || (m.to && m.to !== this.id)) return;
      if (m.k === 'hi') {
        if (!this.peers.has(m.from)) { this.peers.add(m.from); this.onJoin(m.from); this.bc.postMessage({ k: 'hi', from: this.id, to: m.from }); }
      } else if (m.k === 'bye') { if (this.peers.delete(m.from)) this.onLeave(m.from); }
      else if (m.k === 'act') this.recv[m.a]?.(m.d, m.from);
    };
    addEventListener('beforeunload', () => this.leave());
    setTimeout(() => this.bc.postMessage({ k: 'hi', from: this.id }), 50);
  }
  makeAction(a) {
    return [(d, to) => { this.bc.postMessage({ k: 'act', a, d, from: this.id, to: to || null }); return Promise.resolve(); }, (fn) => { this.recv[a] = fn; }];
  }
  onPeerJoin(fn) { this.onJoin = fn; }
  onPeerLeave(fn) { this.onLeave = fn; }
  onPeerStream() {}
  addStream() { return []; }
  leave() { this.bc.postMessage({ k: 'bye', from: this.id }); this.bc.close(); return Promise.resolve(); }
}

export class Net {
  constructor(game) {
    this.G = game;
    this.room = null; this.code = null; this.isHost = false; this.hostId = null;
    this.remotes = new Map();
    this.sendT = 0; this.shipT = 0; this.ctrlT = {}; this.pendingCtrl = {};
    this.mic = null; this.micOn = false; this.muted = false;
    this.voice = new Map();
  }
  get active() { return !!this.room; }
  get me() { return this.room ? (this.room.id || this.selfId) : 'me'; }
  get client() { return this.active && !this.isHost; }
  peerCount() { return this.remotes.size; }

  static randomCode() { let s = ''; for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }

  async host(name) { return this.join(Net.randomCode(), name, true); }

  async join(code, name, asHost = false) {
    if (this.room) await this.leave();
    code = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (code.length !== 4) throw new Error(tr("Kod 4 harf olmalı"));
    this.code = code; this.isHost = asHost; this.name = name || tr("Korsan");
    this.G.ship.authority = asHost;
    this.G.rebuildQuest(code);
    if (LOCAL) this.room = new LocalRoom(code);
    else {
      const T = await import(TRYSTERO);
      this.selfId = T.selfId;
      this.room = T.joinRoom({ appId: APP_ID, rtcConfig: { iceServers: ICE } }, 'oda-' + code, (e) => this.onStatus?.(tr("Bağlantı hatası: {0}", e.error)));
    }
    const R = this.room;
    [this.sendHello, R._h] = R.makeAction('hello');
    [this.sendP, R._p] = R.makeAction('p');
    [this.sendShip, R._s] = R.makeAction('ship');
    [this.sendCtrl, R._c] = R.makeAction('ctrl');
    // sefer ve dövüş
    const acts = {};
    for (const n of ['qs', 'q', 'es', 'ev', 'dmg', 'strike', 'parried', 'take', 'fire', 'ps', 'hurt', 'fx', 'pdmg', 'give']) { const [send, get] = R.makeAction(n); acts[n] = send; get((d, id) => this.onMsg(n, d, id)); }
    this.acts = acts;
    R._h((d, id) => this.onHello(d, id));
    R._p((d, id) => this.remotes.get(id)?.target(d, this.G));
    R._s((d, id) => { if (!this.isHost && id === this.hostId) this.applyShip(d); });
    R._c((d) => { if (this.isHost) this.applyCtrl(d); });
    R.onPeerJoin((id) => {
      this.sendHello(this.helloMsg(), id);
      if (this.mic) R.addStream(this.mic, id);
      if (this.isHost) this.syncNewPeer(id);
    });
    R.onPeerLeave((id) => this.dropPeer(id));
    R.onPeerStream((stream, id) => this.attachVoice(id, stream));
    this.onStatus?.(asHost ? tr("Oda {0} kuruldu. Arkadaşlarını bekliyorsun.", code) : tr("Oda {0} aranıyor…", code));
    return code;
  }
  // ---- genel mesajlar ----
  send(name, data, to) { if (this.room) this.acts[name](data, to); }
  // herkes → herkes: yalnızca görüntü/ses (silah ateşi, su atma)
  fx(m) { if (this.room) this.acts.fx(m); }
  // kaptan: herkese olay (kendisi zaten uyguladı)
  event(m) { if (this.room && this.isHost) this.acts.ev(m); }
  onMsg(n, d, id) {
    const G = this.G;
    if (!this.remotes.has(id)) return; // tanışmadan önce gelenleri yok say
    const fromHost = id === this.hostId;
    switch (n) {
      case 'qs': if (fromHost) G.quest.applySnapshot(d); break;
      case 'es': if (fromHost && G.mode === 'sail') G.combat.applySnapshot(d); break;
      case 'ev': if (fromHost) G.combat.onEvent(d); break;
      case 'strike': if (fromHost) G.combat.incoming(d); break;
      case 'q': if (this.isHost) G.quest.onAction(d, id); break;
      case 'dmg': if (this.isHost) G.combat.remoteDamage(d, id); break;
      case 'parried': if (this.isHost) G.combat.parried(G.combat.byId(d)); break;
      case 'take': if (this.isHost) G.combat.remoteTake(d); break;
      case 'fire': if (this.isHost) G.naval.remoteFire(d, id); break;
      case 'ps': if (fromHost) G.naval.applySnapshot(d); break;
      case 'fx': G.remoteFx?.(d, id); break;
      case 'give': if (fromHost) G.giveItem(d); break;
      case 'pdmg': if (this.isHost) { const p = G.naval.pirates.find((q) => q.id === d.id); if (p) G.naval.bombPirate(p, d.dmg); } break;
      case 'hurt': if (fromHost && G.combat.dead <= 0) G.combat.hurt(d.dmg, new THREE.Vector3(d.d[0], 0, d.d[1]), false); break;
    }
  }
  // kaptan: yeni gelene güncel durumu ver
  syncNewPeer(id) {
    const G = this.G;
    setTimeout(() => {
      if (!this.room) return;
      this.acts.qs(G.quest.snapshot(), id);
      this.acts.es(G.combat.snapshot(), id);
      this.acts.ps(G.naval.snapshot(), id);
      for (const l of G.combat.loot) this.acts.ev({ k: 'drop', lid: l.lid, kind: l.kind, x: l.obj.position.x, z: l.obj.position.z, v: l.value, i: G.world.islands.findIndex((i) => Math.abs(i.heightAt(l.obj.position.x, l.obj.position.z) - l.base) < 0.01) }, id);
    }, 300);
  }

  async leave() {
    for (const id of [...this.remotes.keys()]) this.dropPeer(id, true);
    try { await this.room?.leave(); } catch { /* yok say */ }
    this.room = null; this.code = null; this.isHost = false; this.hostId = null;
    this.G.ship.authority = true;
  }
  helloMsg() {
    const G = this.G;
    return { name: this.name, ch: G.charIdx, host: this.isHost };
  }
  onHello(d, id) {
    let r = this.remotes.get(id);
    if (!r) {
      const slot = this.remotes.size + 1;
      r = new Remote(this.G, id, d.name, d.ch, slot);
      this.remotes.set(id, r);
      this.G.toast(tr("{0} katıldı", d.name), tr("{0} oyuncu", this.remotes.size + 1));
      this.G.sfx.bell?.();
      // tanışma karşılıklı olsun
      this.sendHello(this.helloMsg(), id);
    } else r.setInfo(d.name, d.ch);
    if (d.host && !this.isHost) { this.hostId = id; this._wasClient = true; this.onStatus?.(tr("Oda {0}: kaptan {1}. Bağlandın!", this.code, d.name)); }
    this.onPeers?.();
  }
  dropPeer(id, quiet = false) {
    const r = this.remotes.get(id);
    if (!r) return;
    // elindeki ganimet olduğu yere düşer
    if (!quiet && (this.isHost || id === this.hostId)) {
      if (id === this.hostId) { this.hostId = null; this.isHost = true; this.G.ship.authority = true; }
      this.G.quest.dropFrom(id);
    }
    r.dispose();
    this.remotes.delete(id);
    this.detachVoice(id);
    this.G.toast(tr("{0} ayrıldı", r.name), '');
    if (!quiet && this.isHost && !this.hostId && this._wasClient) this.G.toast(tr("Kaptan ayrıldı"), tr("Gemi ve sefer artık senin kontrolünde"));
    if (this.isHost) {
      // kaptanın bıraktığı kuklalar artık gerçek düşman
      for (const e of this.G.combat.enemies) if (!e.dead) { e.state = 'move'; e.np = null; e.na = null; }
    }
    this.onPeers?.();
  }

  // ---- her kare ----
  update(dt) {
    if (!this.room) return;
    const G = this.G, P = G.player, S = G.ship;
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / 15;
      const anim = Math.max(0, ANIMS.indexOf(P.curAnim));
      const yaw = P.mode === 'ship' ? P.yaw : P.yaw;
      const r = (x) => Math.round(x * 100) / 100;
      this.sendP([P.mode === 'ship' ? 0 : 1, r(P.p.x), r(P.p.y), r(P.p.z), r(yaw), r(P.pitch), anim, P.inWater ? 1 : 0, this.talkLevel() > 0.06 ? 1 : 0, Math.max(0, HELD_CODES.indexOf(P.held)), G.combat.dead > 0 ? 1 : 0, Math.max(0, TOOL_CODES.indexOf(P.tool)), Math.round((G.drunk || 0) * 10)]);
    }
    if (this.isHost) {
      this.shipT -= dt;
      if (this.shipT <= 0) { this.shipT = 1 / 12; this.sendShip(this.shipMsg()); }
      if (G.mode === 'sail' && !G.combat.testMode) {
        this.esT = (this.esT || 0) - dt;
        if (this.esT <= 0) { this.esT = 1 / 15; this.acts.es(G.combat.snapshot()); }
        this.psT = (this.psT || 0) - dt;
        if (this.psT <= 0) { this.psT = 0.1; this.acts.ps(G.naval.snapshot()); }
        const Q = G.quest;
        this.qsT = (this.qsT || 0) - dt;
        if (this.qsT <= 0 || (Q.dirty && this.qsT < 0.4)) { this.qsT = 0.5; Q.dirty = false; this.acts.qs(Q.snapshot()); }
      }
    } else {
      // istemci kontrolleri: değişenleri biriktir, 10 Hz yolla
      this.ctrlSendT = (this.ctrlSendT || 0) - dt;
      if (this.ctrlSendT <= 0 && Object.keys(this.pendingCtrl).length) {
        this.ctrlSendT = 0.1;
        this.sendCtrl(this.pendingCtrl); this.pendingCtrl = {};
      }
    }
    for (const r of this.remotes.values()) r.update(dt, G);
    this.updateVoice();
  }

  // ---- gemi ----
  shipMsg() {
    const S = this.G.ship, r = (x, k = 100) => Math.round(x * k) / k;
    return {
      t: r(this.G.t), x: r(S.pos.x), z: r(S.pos.z), y: r(S.yaw, 1000), v: r(S.speed), yr: r(S.yawRate, 1000), w: r(S.wheel),
      sm: r(S.sails.main), sf: r(S.sails.fore), tr: r(S.trim), a: S.anchorDown ? 1 : 0, f: r(S.flood, 1000), sk: r(S.sinking),
      h: S.holes.map((h) => [r(h.local.x), r(h.local.z), h.fixed ? 1 : 0]),
    };
  }
  recent(k) { return performance.now() - (this.ctrlT[k] || 0) < 700; }
  applyShip(d) {
    const G = this.G, S = G.ship;
    if (Math.abs(d.t - G.t) > 0.5) G.t = d.t; else G.t += (d.t - G.t) * 0.1;
    const far = Math.hypot(d.x - S.pos.x, d.z - S.pos.z) > 15;
    S.pos.x += (d.x - S.pos.x) * (far ? 1 : 0.3); S.pos.z += (d.z - S.pos.z) * (far ? 1 : 0.3);
    const dy = Math.atan2(Math.sin(d.y - S.yaw), Math.cos(d.y - S.yaw)); S.yaw += dy * (far ? 1 : 0.3);
    S.speed = d.v; S.yawRate = d.yr;
    if (!(G.player.locked === 'wheel') && !this.recent('w')) S.wheel = d.w;
    if (!this.recent('s')) { S.sails.main = d.sm; S.sails.fore = d.sf; }
    if (!this.recent('t') && d.tr !== undefined) S.trim = d.tr;
    if (!this.recent('a')) S.anchorDown = !!d.a;
    S.flood = d.f; S.sinking = d.sk;
    S.syncHoles(d.h);
  }
  // istemci: yerel değişikliği hemen uygula (tahmin) ve host'a bildir
  ctrl(fields) {
    if (!this.client) return;
    for (const k of Object.keys(fields)) this.ctrlT[k[0] === 'b' || k === 'fix' ? k : k[0]] = performance.now();
    Object.assign(this.pendingCtrl, fields);
    if (fields.bail || fields.fix) { this.sendCtrl(this.pendingCtrl); this.pendingCtrl = {}; }
  }
  applyCtrl(d) {
    const S = this.G.ship;
    if (d.w !== undefined) S.wheel = d.w;
    if (d.sm !== undefined) S.sails.main = d.sm;
    if (d.sf !== undefined) S.sails.fore = d.sf;
    if (d.tr !== undefined) S.trim = d.tr;
    if (d.a !== undefined) S.anchorDown = !!d.a;
    if (d.bail) S.flood = Math.max(0, S.flood - d.bail);
    if (d.fix) {
      let best = null, bd = 1e9;
      for (const h of S.openHoles()) { const dd = Math.hypot(h.local.x - d.fix[0], h.local.z - d.fix[1]); if (dd < bd) { bd = dd; best = h; } }
      if (best && bd < 1) S.fixHole(best);
    }
  }

  // ---- ses ----
  async enableMic() {
    if (this.mic) { this.setMuted(!this.muted); return; }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(tr("Bu tarayıcı mikrofona izin vermiyor"));
    this.rawMic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    this.mic = this.rawMic;
    this.G.sfx.init();
    const ctx = this.G.sfx.ctx;
    if (ctx) {
      // giden ses seviyesi ayarı: mikrofon → kazanç → karşıya giden akış
      this.micGain = ctx.createGain(); this.micGain.gain.value = this.micLevel ?? 1;
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(this.rawMic).connect(this.micGain);
      this.micGain.connect(dest);
      this.mic = dest.stream;
      this.micAn = ctx.createAnalyser(); this.micAn.fftSize = 512;
      this.micGain.connect(this.micAn);
      this.micBuf = new Float32Array(this.micAn.fftSize);
    }
    if (this.room) this.room.addStream(this.mic);
    this.micOn = true; this.muted = false;
  }
  setMuted(m) {
    this.muted = m;
    if (this.rawMic) for (const t of this.rawMic.getAudioTracks()) t.enabled = !m;
  }
  setMicGain(v) { this.micLevel = v; if (this.micGain) this.micGain.gain.setTargetAtTime(v, this.G.sfx.ctx.currentTime, 0.05); }
  talkLevel() {
    if (!this.micAn || this.muted) return 0;
    this.micAn.getFloatTimeDomainData(this.micBuf);
    let s = 0; for (const v of this.micBuf) s += v * v;
    return Math.sqrt(s / this.micBuf.length) * 4;
  }
  attachVoice(id, stream) {
    const sfx = this.G.sfx; sfx.init();
    const ctx = sfx.ctx; if (!ctx) return;
    this.detachVoice(id);
    // Chrome: uzak akışın WebAudio'ya akması için bir <audio> öğesine bağlı olması gerekir
    const el = new Audio(); el.srcObject = stream; el.muted = true; el.play().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser(); an.fftSize = 512;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    const pan = ctx.createPanner();
    Object.assign(pan, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 2.5, maxDistance: 60, rolloffFactor: 1.15 });
    const g = ctx.createGain(); g.gain.value = 1;
    src.connect(an); src.connect(lp); lp.connect(pan); pan.connect(g); g.connect(sfx.bus('voice'));
    this.voice.set(id, { el, src, an, lp, pan, g, buf: new Float32Array(512) });
  }
  detachVoice(id) {
    const v = this.voice.get(id); if (!v) return;
    try { v.src.disconnect(); v.g.disconnect(); } catch { /* yok say */ }
    v.el.srcObject = null; this.voice.delete(id);
  }
  updateVoice() {
    const ctx = this.G.sfx.ctx; if (!ctx || !this.voice.size) return;
    const cam = this.G.camera, L = ctx.listener;
    const f = V(0, 0, -1).applyQuaternion(cam.quaternion), u = V(0, 1, 0).applyQuaternion(cam.quaternion);
    const t = ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(cam.position.x, t, 0.03); L.positionY.setTargetAtTime(cam.position.y, t, 0.03); L.positionZ.setTargetAtTime(cam.position.z, t, 0.03);
      L.forwardX.setTargetAtTime(f.x, t, 0.03); L.forwardY.setTargetAtTime(f.y, t, 0.03); L.forwardZ.setTargetAtTime(f.z, t, 0.03);
      L.upX.setTargetAtTime(u.x, t, 0.03); L.upY.setTargetAtTime(u.y, t, 0.03); L.upZ.setTargetAtTime(u.z, t, 0.03);
    } else { L.setPosition(cam.position.x, cam.position.y, cam.position.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    const meUnder = this.G.player.inWater;
    for (const [id, v] of this.voice) {
      const r = this.remotes.get(id); if (!r) continue;
      const hp = r.headWorld();
      if (v.pan.positionX) { v.pan.positionX.setTargetAtTime(hp.x, t, 0.05); v.pan.positionY.setTargetAtTime(hp.y, t, 0.05); v.pan.positionZ.setTargetAtTime(hp.z, t, 0.05); }
      else v.pan.setPosition(hp.x, hp.y, hp.z);
      // uzakta tamamen kaybolur; su altı boğuk
      const d = hp.distanceTo(cam.position);
      const fade = d < 35 ? 1 : Math.max(0, 1 - (d - 35) / 15);
      v.g.gain.setTargetAtTime(fade * (this.G.settings?.peerVol(r.name) ?? 1), t, 0.1);
      v.lp.frequency.setTargetAtTime(meUnder || r.inWater ? 700 : 18000, t, 0.1);
      v.an.getFloatTimeDomainData(v.buf);
      let s = 0; for (const x of v.buf) s += x * x;
      r.speaking = Math.sqrt(s / v.buf.length) * 4 > 0.05;
    }
  }
}

// ---- uzak oyuncu avatarı ----
class Remote {
  constructor(G, id, name, ch, slot) {
    this.G = G; this.id = id; this.slot = slot;
    this.mode = 0; this.p = V(); this.tp = V(); this.yaw = 0; this.tyaw = 0; this.anim = 0; this.inWater = false;
    this.speaking = false; this.has = false;
    this.setInfo(name, ch);
  }
  setInfo(name, ch) {
    const G = this.G;
    if (this.name === name && this.ch === ch && this.body) return;
    this.name = name; this.ch = ch;
    const parent = this.body?.parent;
    this.body?.removeFromParent();
    const C = CHARS[ch] || CHARS[0];
    const g = G.A.models[C.id];
    this.body = SkeletonUtils.clone(g.scene);
    // aynı karakterden ikincisi renkli olsun
    const dup = ch === G.charIdx || [...G.net.remotes.values()].some((r) => r !== this && r.ch === ch);
    const tint = C.tint || (dup ? TINTS[this.slot % TINTS.length] || TINTS[1] : null);
    this.body.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        if (!o.isSkinnedMesh) o.visible = false;
        else if (tint) { o.material = o.material.clone(); o.material.color = new THREE.Color(tint); }
      }
    });
    this.mixer = new THREE.AnimationMixer(this.body);
    this.props?.dispose(); this.props = new BodyProps(this.body, G.A);
    this.acts = {}; for (const c of g.animations) this.acts[c.name] = this.mixer.clipAction(c);
    this.cur = null; this.play('Idle');
    this.tag = this.makeTag();
    this.body.add(this.tag);
    (parent || G.scene).add(this.body);
  }
  makeTag() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    this.tagCanvas = c;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    sp.scale.set(1.6, 0.4, 1); sp.position.y = 2.15; sp.renderOrder = 9;
    this.drawTag(false);
    return sp;
  }
  drawTag(talk) {
    const c = this.tagCanvas, g = c.getContext('2d');
    g.clearRect(0, 0, 256, 64);
    g.font = '800 30px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(240, g.measureText(this.name).width + (talk ? 70 : 34));
    g.fillStyle = 'rgba(11,42,51,0.75)'; g.beginPath(); g.roundRect(128 - w / 2, 8, w, 48, 18); g.fill();
    g.fillStyle = '#fff7e6'; g.fillText(this.name, talk ? 112 : 128, 33);
    if (talk) { g.fillStyle = '#ffc94d'; g.beginPath(); g.roundRect(128 + w / 2 - 44, 20, 14, 24, 7); g.fill(); g.fillRect(128 + w / 2 - 38, 44, 2, 6); }
    this.tag && (this.tag.material.map.needsUpdate = true);
    this.talkDrawn = talk;
  }
  play(n) {
    if (this.cur === n || !this.acts[n]) return;
    const a = this.acts[n], once = ONCE.has(n);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once;
    a.reset().fadeIn(0.2).play();
    if (this.cur) this.acts[this.cur].fadeOut(0.2);
    this.cur = n;
  }
  target(d) {
    const [mode, x, y, z, yaw, , anim, inWater, , held, dead, tool, drunk] = d;
    this.drunk = (drunk || 0) / 10;
    this.dead = !!dead; this.heldItem = HELD_CODES[held] || null; this.tool = TOOL_CODES[tool ?? 0] || 'sword';
    const G = this.G;
    if (mode !== this.mode || !this.has) {
      this.mode = mode;
      (mode === 0 ? G.ship.root : G.scene).add(this.body);
      this.p.set(x, y, z); this.yaw = yaw;
    }
    this.tp.set(x, y, z); this.tyaw = yaw; this.anim = anim; this.inWater = !!inWater; this.has = true;
  }
  update(dt) {
    if (!this.has) return;
    const a = 1 - Math.exp(-12 * dt);
    this.p.lerp(this.tp, a);
    this.yaw += Math.atan2(Math.sin(this.tyaw - this.yaw), Math.cos(this.tyaw - this.yaw)) * a;
    this.body.position.copy(this.p); if (this.inWater) this.body.position.y += 0.15;
    this.body.rotation.set(0, this.yaw + Math.PI, this.drunk ? Math.sin(performance.now() / 450 + this.slot) * 0.13 * Math.min(1, this.drunk) : 0);
    const an = ANIMS[this.anim] || 'Idle';
    if (an === 'Sword' && this.cur !== 'Sword' && this.tool === 'sword' && !this.heldItem && this.vol() > 0.1) this.G.sfx.swoosh?.(this.vol());
    this.play(an);
    this.mixer.update(dt);
    this.props.set(this.tool, this.heldItem, !this.inWater && !this.dead);
    this.props.update();
    if (this.speaking !== this.talkDrawn) this.drawTag(this.speaking);
  }
  // uzaklığa göre ses seviyesi
  vol() { return Math.max(0, 1 - this.worldPos().distanceTo(this.G.camera.position) / 40); }
  worldPos() {
    const v = this.p.clone();
    return this.mode === 0 ? this.G.ship.root.localToWorld(v) : v;
  }
  // ganimeti kucağında taşı
  carry(it) {
    const o = it.obj;
    this.body.add(o);
    const one = it.def.vm.oneHand;
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(it.def.scale * (one ? 0.9 : 0.8));
    // modelin merkezi göğsün önüne gelsin (pivotu nerede olursa olsun)
    const want = V(one ? 0.32 : 0, one ? 0.7 : 0.62, one ? 0.3 : 0.42);
    o.position.set(0, 0, 0);
    this.body.updateMatrixWorld(true);
    const c = this.body.worldToLocal(new THREE.Box3().setFromObject(o).getCenter(V()));
    o.position.copy(want).sub(c);
  }
  headWorld() {
    const v = this.p.clone().add(V(0, 1.35, 0));
    return this.mode === 0 ? this.G.ship.root.localToWorld(v) : v;
  }
  dispose() {
    // taşıdığı ganimetin nesnesi bedenle birlikte gitmesin
    for (const o of [...this.body.children]) if (o !== this.tag && !o.isBone && !o.isSkinnedMesh && o.userData.loot) o.removeFromParent();
    this.props?.dispose();
    this.body.removeFromParent();
  }
}

export { SHIP };
