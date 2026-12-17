// HARAÇ v0.1 — giriş noktası: yükleme, sahne, girdi, etkileşim, HUD, döngü
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createWater, createSky, createClouds, waterHeight } from './ocean.js';
import { buildWorld } from './world.js';
import { Ship, SHIP, K } from './ship.js';
import { Player } from './player.js';
import { Sfx } from './audio.js';
import { Foam, Drops } from './fx.js';
import { Combat } from './combat.js';
import { Quest, seedFrom } from './quest.js';
import { Net } from './net.js';
import { Settings } from './settings.js';
import { EMBED, copyText } from './env.js';
import { Naval } from './naval.js';
import { Radar } from './radar.js';
import { Hold } from './hold.js';
import { BodyProps } from './bodyprops.js';
import { Shop, applyUpgrades } from './shop.js';
import { Wheel, makeMapItem, makeCompassItem, updateTools, TOOLS } from './tools.js';
import { WEAPONS, RARITY } from './combat.js';
import { tr, LANG, setLang, translateDom } from './i18n.js';

const TEST = new URLSearchParams(location.search).has('test');
const $ = (s) => document.querySelector(s);

// ---------- deterministik rastgele ----------
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- yükleme ----------
const FILES = ['Ship_Large', 'Characters_Henry', 'Characters_Anne', 'Characters_Captain_Barbarossa', 'Prop_Bucket', 'UI_Wood', 'Prop_Barrel',
  'Prop_Chest_Closed', 'Prop_Chest_Gold', 'Environment_PalmTree_1', 'Environment_PalmTree_2', 'Environment_PalmTree_3',
  'Environment_Rock_1', 'Environment_Rock_2', 'Environment_Rock_3', 'Environment_Rock_4', 'Environment_Rock_5',
  'Environment_Cliff1', 'Environment_Cliff2', 'Environment_Cliff3', 'Environment_Cliff4', 'Environment_Dock', 'Environment_Dock_Pole',
  'Environment_House2', 'Environment_Skulls', 'Environment_LargeBones', 'Prop_Skull', 'Prop_GoldBag'];

const BUNDLE_BYTES = 8869617;
const COMBAT_BYTES = 5100550;
const LOD_FILES = ['Environment_Cliff1_LOD', 'Environment_Cliff2_LOD', 'Environment_Cliff3_LOD', 'Environment_Cliff4_LOD', 'Environment_PalmTree_1_LOD', 'Environment_PalmTree_2_LOD', 'Environment_PalmTree_3_LOD'];
const COMBAT_FILES = ['Characters_Skeleton', 'Characters_Skeleton_Headless', 'Characters_Sharky', 'Characters_Mako', 'Weapon_Cutlass', 'Weapon_Pistol', 'Prop_Coins', 'UI_ChickenLeg'];

// deniz savaşı modelleri (yalnızca GitHub Pages sürümünde ayrı .glb olarak)
const SEA_FILES = ['Prop_Cannon', 'Prop_CannonBall', 'Ship_Small', 'Weapon_Axe', 'Weapon_Rifle', 'Weapon_DoubleShotgun', 'Prop_Bomb',
  'UI_Gem_Blue', 'UI_Gem_Green', 'UI_Gem_Pink', 'Prop_Bottle_1', 'Prop_Bottle_2', 'Characters_Shark', 'Characters_Tentacle', 'Environment_House3'];

// Modeller JSON paketlerinde (base64 GLB) geliyor
async function loadPack(url, bytes, names, models, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' ' + res.status);
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    onProgress(Math.min(0.95, got / bytes) * 0.85);
  }
  const pack = JSON.parse(await new Blob(chunks).text());
  const loader = new GLTFLoader();
  let n = 0;
  for (const f of names) {
    const bin = Uint8Array.from(atob(pack[f]), (c) => c.charCodeAt(0));
    const g = await loader.parseAsync(bin.buffer, '');
    g.scene.traverse((o) => {
      if (o.isMesh && o.material) { o.material.roughness = Math.max(0.7, o.material.roughness ?? 1); o.material.metalness = 0; }
    });
    models[f] = g;
    n++; onProgress(0.85 + 0.15 * (n / names.length));
  }
}

async function loadAll(onProgress) {
  const models = {};
  // GitHub Pages: ayrı .glb dosyaları (assets/manifest.json varsa). Artifact: JSON paketleri.
  let manifest = null;
  try { const r = await fetch('assets/manifest.json'); if (r.ok) manifest = await r.json(); } catch { /* paket modu */ }
  if (manifest) {
    const loader = new GLTFLoader();
    const names = [...FILES, ...COMBAT_FILES, ...SEA_FILES, ...LOD_FILES];
    let n = 0;
    await Promise.all(names.map(async (f) => {
      const g = await loader.loadAsync(`assets/${f}.glb`);
      g.scene.traverse((o) => { if (o.isMesh && o.material) { o.material.roughness = Math.max(0.7, o.material.roughness ?? 1); o.material.metalness = 0; } });
      models[f] = g; n++; onProgress(n / names.length);
    }));
  } else {
    await loadPack('models.json', BUNDLE_BYTES, FILES, models, (p) => onProgress(p * 0.62));
    await loadPack('combat.json', COMBAT_BYTES, COMBAT_FILES, models, (p) => onProgress(0.62 + p * 0.38));
  }
  return {
    models,
    clone(name) {
      const o = models[name].scene.clone(true);
      o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      return o;
    },
  };
}

import { Perf } from './perf.js';
import { CHARS } from './chars.js';

const _sr = new THREE.Vector3(), _su = new THREE.Vector3(), _sc = new THREE.Vector3();

class Game {
  constructor(A) {
    this.A = A;
    this.t = 0;
    this.rng = mulberry(7);
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    document.body.prepend(r.domElement);

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#cfe6ee', 0.0021);
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 6000);
    this.sunDir = new THREE.Vector3(-0.55, 0.42, 0.5).normalize();
    this.hemi = new THREE.HemisphereLight('#cfeaff', '#4c7f86', 1.25);
    scene.add(this.hemi);
    this.fogCol = new THREE.Color('#cfe6ee');
    const sun = this.sun = new THREE.DirectionalLight('#ffe3b8', 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 140;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    this.sky = createSky(this.sunDir);
    scene.add(this.sky);
    scene.add(createClouds(this.rng));

    this.world = buildWorld(scene, A, this.rng);
    this.water = createWater(this.world.islands.map((i) => ({ x: i.x, z: i.z, r: i.shore })));
    this.water.material.uniforms.uSunDir.value.copy(this.sunDir);
    scene.add(this.water);

    this.ship = new Ship(A.models.Ship_Large.scene);
    scene.add(this.ship.root);
    this.ship.reset(this.world.port.shipPos, this.world.port.shipYaw);
    // güverte eşyaları
    this.deckBucket = A.clone('Prop_Bucket'); this.deckBucket.scale.setScalar(0.55);
    this.deckBucket.position.copy(SHIP.bucketSpot);
    this.ship.root.add(this.deckBucket);
    const barrel = A.clone('Prop_Barrel'); barrel.position.copy(SHIP.plankSpot); this.ship.root.add(barrel);
    const logs = A.clone('UI_Wood'); logs.scale.setScalar(1.1); logs.position.copy(SHIP.plankSpot).add(new THREE.Vector3(0, 0.88, 0)); this.ship.root.add(logs);
    // çıkrık direği (pakette ırgat yok: iskele direği kullanılıyor)
    const pole = A.clone('Environment_Dock_Pole'); pole.scale.setScalar(1.3); pole.position.copy(SHIP.capstan); this.ship.root.add(pole);
    this.markers = this.makeMarkers();
    this.bucketLocal = SHIP.bucketSpot.clone();

    // 1. şahıs kollar için ayrı sahne
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.01, 10);
    this.vmScene.add(new THREE.HemisphereLight('#cfeaff', '#4c7f86', 1.3));
    this.vmSun = new THREE.DirectionalLight('#ffe3b8', 2.4);
    this.vmScene.add(this.vmSun, this.vmSun.target);

    // son işlem: bloom (parlak efektler ve güneş yansıması parlar)
    try {
      const c = this.composer = new EffectComposer(r);
      c.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      c.addPass(new RenderPass(scene, this.camera));
      this.vmPass = new RenderPass(this.vmScene, this.vmCam); this.vmPass.clear = false; this.vmPass.clearDepth = true;
      c.addPass(this.vmPass);
      this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.55, 0.92);
      c.addPass(this.bloom);
      c.addPass(new OutputPass());
    } catch (err) { console.warn('bloom yok', err); this.composer = null; }
    this.foam = new Foam(scene);
    this.drops = new Drops(scene);
    this.sfx = new Sfx();
    this.events = [];
    this.wind = { dir: new THREE.Vector3(-1, 0, 0), strength: 0.9, angle: Math.PI };
    this.goals = { anchor: false, sails: false, wheel: false, done: false };
    this.input = { f: 0, b: 0, l: 0, r: 0, run: false, jump: false, jumpPressed: false, mx: 0, my: 0, e: false, ePressed: false, eReleased: false,
      lmb: false, rmb: false, lmbPressed: false, lmbReleased: false, w1: false, w2: false, wheel: 0 };
    this.mode = 'sail';
    this.shake = 0;
    this.hold = { target: null, t: 0 };
    this.foamT = 0;
    this.toastT = 0;
    this.playing = false;
    this.charIdx = 0;
    this.setCharacter(0);
    this.combat = new Combat(this, A);
    this.combat.attach(this.player);
    this.quest = new Quest(this, A);
    this.naval = new Naval(this, A);
    this.wheel = new Wheel(this);
    // kişisel envanter (koşu boyunca kalır): silah → nadirlik, bomba sayısı
    this.inv = { sword: 0, pistol: 0, bombs: 0 };
    this.radar = new Radar(this);
    this.shop = new Shop(this);
    this.drunk = 0;
    this.ambar = new Hold(this, A);
    this.net = new Net(this);
    this.perf = new Perf(this);
    this.perf.collectCull();
    this.settings = new Settings(this);
    this.settings.apply();
    this.makoMarker = this.markerSprite(this.quest.mako.position.clone().add(new THREE.Vector3(0, 3.1, 0)));
    this.scene.add(this.makoMarker);
    this.bindInput();
    addEventListener('resize', () => this.resize());
  }

  setCharacter(i) {
    this.charIdx = i;
    if (this.player) {
      this.player.body.removeFromParent();
      this.player.vmRoot.removeFromParent();
    }
    const g = this.A.models[CHARS[i].id];
    this.player = new Player(g, this.scene, this.vmScene, CHARS[i].name);
    // renk varyantı: gövde ve birinci şahıs kollar
    if (CHARS[i].tint) {
      for (const m of this.player.bodyMats) { m.real = m.real.clone(); m.real.color = new THREE.Color(CHARS[i].tint); }
      this.player.vm.traverse((o) => { if (o.isSkinnedMesh) o.material.color = new THREE.Color(CHARS[i].tint); });
    }
    this.ship.root.add(this.player.body);
    const bucket = this.A.clone('Prop_Bucket'); bucket.scale.setScalar(0.42);
    const wdisc = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshStandardMaterial({ color: '#2fa6bf', roughness: 0.2 }));
    wdisc.rotation.x = -Math.PI / 2; wdisc.position.y = 0.24; wdisc.visible = false;
    bucket.add(wdisc); bucket.userData.water = wdisc;
    const wood = this.A.clone('UI_Wood'); wood.scale.setScalar(0.62);
    for (const o of [bucket, wood]) o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
    const rum = this.A.clone('Prop_Bottle_1'); rum.scale.setScalar(0.3); rum.traverse((m) => { if (m.isMesh) { m.castShadow = false; } });
    this.player.setItemModels({ bucket, plank: wood, map: makeMapItem(), compass: makeCompassItem(), rum });
    this.player.bodyProps = new BodyProps(this.player.body, this.A);
    if (this.combat) this.combat.attach(this.player);
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer?.setSize(innerWidth, innerHeight);
    for (const c of [this.camera, this.vmCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
  }

  bindInput() {
    const I = this.input;
    const key = (e, down) => {
      if (!this.playing) return;
      if (down && !e.repeat && this.mode === 'sail' && this.quest?.casino?.key(e.code)) return;
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': I.f = down ? 1 : 0; break;
        case 'KeyS': case 'ArrowDown': I.b = down ? 1 : 0; break;
        case 'KeyA': case 'ArrowLeft': I.l = down ? 1 : 0; break;
        case 'KeyD': case 'ArrowRight': I.r = down ? 1 : 0; break;
        case 'ShiftLeft': case 'ShiftRight': I.run = down; break;
        case 'Space': if (down && !I.jump) I.jumpPressed = true; I.jump = down; e.preventDefault(); break;
        case 'KeyE': if (down && !I.e) I.ePressed = true; if (!down && I.e) I.eReleased = true; I.e = down; break;
        case 'KeyQ': if (down) { if (this.player.held === 'loot') this.quest.drop(); else if (this.player.held) this.dropItem(); else I.dodge = true; } break;
        case 'KeyM': if (down && this.mode === 'sail') this.quest.toggleMap(); break;
        case 'KeyZ': I.trimL = down; break;
        case 'Digit3': if (down) this.setTool('map'); break;
        case 'Digit6': if (down) this.setTool('bomb'); break;
        case 'Digit7': if (down) this.setTool('rum'); break;
        case 'Digit4': if (down) this.setTool('compass'); break;
        case 'Digit5': if (down) this.setTool('hands'); break;
        case 'Tab': case 'KeyB': {
          const kind = e.code === 'Tab' ? 'tools' : 'emotes';
          if (down && !this.wheel.open) this.wheel.show(kind, kind === 'tools' ? this.toolList() : null);
          else if (!down && this.wheel.open === kind) {
            const r = this.wheel.close();
            if (r?.kind === 'tools') this.setTool(r.it.id);
            else if (r?.kind === 'emotes') this.doEmote(r.it.id);
          }
          break;
        }
        case 'KeyC': I.trimR = down; break;
        case 'Digit1': if (down && this.mode === 'sail') this.cycleClass('melee'); break;
        case 'Digit2': if (down && this.mode === 'sail') this.cycleClass('gun'); break;
        case 'KeyV': if (down) {
          const P = this.player;
          if (P.locked === 'wheel') { P.helmCam = !P.helmCam; this.helmPref = P.helmCam; }
          else P.thirdPerson = !P.thirdPerson;
        } break;
        case 'KeyT': if (down && this.net.mic) { this.net.setMuted(!this.net.muted); this.toast(this.net.muted ? tr("Mikrofon kapalı") : tr("Mikrofon açık"), tr("T ile değiştir")); } break;
        case 'KeyG': if (TEST && down && this.mode === 'sail' && !this.net.client) { this.ship.addHole(this.ship.randomDeckPoint()); this.sfx.knock(); } break;
      }
      if (this.mode === 'combat' && down && this.combat) {
        const C = this.combat;
        switch (e.code) {
          case 'Digit1': I.w1 = true; break;
          case 'Digit2': I.w2 = true; break;
          case 'KeyZ': C.spawn('skeleton'); break;
          case 'KeyX': C.spawn('headless'); break;
          case 'KeyC': C.spawn('sharky'); break;
          case 'KeyB': C.spawn('mako'); break;
          case 'KeyN': C.startWave(); break;
          case 'KeyK': C.clear(); break;
          case 'KeyI': C.god = !C.god; break;
        }
      }
    };
    addEventListener('keydown', (e) => { if (e.code === 'Tab') e.preventDefault(); if (!e.repeat) key(e, true); });
    addEventListener('keyup', (e) => key(e, false));
    addEventListener('mousemove', (e) => {
      const locked = document.pointerLockElement === this.renderer.domElement;
      // kilit alınamazsa basılı tutup sürükleyerek bak
      if (locked || (this.playing && (e.buttons & 1))) {
        // Chrome'un imleç kilidindeki sahte sıçramalarını ayıkla
        const mx = e.movementX, my = e.movementY, big = Math.max(Math.abs(mx), Math.abs(my));
        const avg = this.mouseAvg || 8;
        if (locked && big > 160 && big > avg * 10) return;
        this.mouseAvg = avg * 0.85 + big * 0.15;
        const k = this.settings.sensMul;
        if (this.wheel.open) { this.wheel.steer(mx, my); return; }
        I.mx += mx * k; I.my += my * k * (this.settings.v.invertY ? -1 : 1);
      }
    });
    this.renderer.domElement.addEventListener('click', () => { if (this.playing && !document.pointerLockElement) this.lock(); });
    addEventListener('mousedown', (e) => {
      if (!this.playing) return;
      if (e.button === 0) { if (!I.lmb) I.lmbPressed = true; I.lmb = true; }
      if (e.button === 2) I.rmb = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) { if (I.lmb) I.lmbReleased = true; I.lmb = false; }
      if (e.button === 2) I.rmb = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.playing) I.wheel = Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) this.hadLock = true;
      else if (this.hadLock && this.playing && !TEST) { this.hadLock = false; this.openPause(); }
    });
    addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      if (this.shop.isOpen) { if (performance.now() - this.pauseT > 300) this.shop.close(); return; }
      if (this.settings.isOpen) { if (this.settings.fromMenu) this.settings.close(); else if (performance.now() - this.pauseT > 300) this.closePause(); }
      else if (this.playing && !document.pointerLockElement) this.openPause();
    });
  }
  // ham fare girişi (fare ivmesi ve sıçramalar olmadan); desteklenmezse normal kilit
  lock() {
    const el = this.renderer.domElement;
    try {
      const p = el.requestPointerLock({ unadjustedMovement: true });
      p?.catch?.(() => { try { el.requestPointerLock()?.catch?.(() => {}); } catch { /* yok */ } });
    } catch { try { el.requestPointerLock(); } catch { /* yok */ } }
  }

  // Esc menüsü: tek başına oynarken oyun durur, çok oyunculuda arkada akar
  openPause() {
    this.playing = false; this.paused = true; this.pauseT = performance.now();
    if (document.pointerLockElement) { this.hadLock = false; document.exitPointerLock(); }
    Object.assign(this.input, { f: 0, b: 0, l: 0, r: 0, run: false, e: false, jump: false, lmb: false, rmb: false, mx: 0, my: 0 });
    $('#hud').style.display = 'block';
    this.settings.open(false);
  }
  closePause(toMenu = false) {
    this.settings.close();
    if (this.settings.fromMenu) return;
    this.paused = false;
    if (toMenu) { this.showMenu(); return; }
    this.playing = true;
    this.lock();
  }
  showMenu() {
    this.paused = false;
    if (document.pointerLockElement) { this.hadLock = false; document.exitPointerLock(); }
    this.playing = false;
    Object.assign(this.input, { f: 0, b: 0, l: 0, r: 0, run: false, e: false, jump: false, lmb: false, rmb: false });
    $('#menu').style.display = 'grid'; $('#hud').style.display = 'none';
    $('#start').textContent = this.started && this.mode === 'sail' ? tr("Devam et") : tr("Denize aç");
    $('#fight').textContent = this.mode === 'combat' ? tr("Antrenmana dön") : tr("Antrenman");
  }
  async start(mode = 'sail') {
    this.sfx.init();
    if (mode !== this.mode || !this.started) this.setMode(mode);
    this.started = true;
    this.playing = true;
    // gölgelendiricileri arkada önceden derle (ilk karşılaşmalarda takılma olmasın)
    if (!this._warm) { this._warm = true; try { this.renderer.compileAsync?.(this.scene, this.camera)?.catch?.(() => {}); } catch { /* yok */ } }
    $('#menu').style.display = 'none'; $('#hud').style.display = 'block';
    this.lock();
  }
  setMode(mode) {
    const P = this.player;
    if (this.mode === 'combat' && mode !== 'combat') {
      this.combat.exit();
      if (P.held === 'loot') this.quest.drop();
      if (P.mode === 'world') P.toShip(this.ship, SHIP.spawn.clone());
      P.p.copy(SHIP.spawn); P.v.set(0, 0, 0); P.yaw = Math.PI / 2;
      this.camera.fov = this.settings.v.fov; this.camera.updateProjectionMatrix();
    }
    this.mode = mode;
    const sail = mode === 'sail';
    $('#status').style.display = sail ? 'block' : 'none';
    $('#goals').style.display = sail ? 'block' : 'none';
    if (mode === 'combat') {
      this.combat.enter();
      this.toast(tr("Antrenman"), tr("N: dalga başlat · Z/X/C/B: tek düşman"));
    } else if (!this.introShown) { this.introShown = true; this.toast(tr("Liman"), tr("İskeledeki Barbarossa seni bekliyor")); }
  }

  toast(big, small = '', color = null) {
    const el = $('#toast');
    el.innerHTML = '';
    el.append(big);
    el.style.color = color || '';
    if (small) { const s = document.createElement('small'); s.textContent = small; el.append(s); }
    el.style.opacity = 1; this.toastT = 3.5;
  }

  // ---------- etkileşimler ----------
  interactables() {
    const S = this.ship, P = this.player, list = [];
    if (P.mode === 'ship') {
      if (!P.locked) list.push({ id: 'wheel', local: SHIP.wheelCenter, r: 0.6, text: tr("<b>[E]</b> Dümene geç"), press: () => { P.locked = 'wheel'; P.activity = { kind: 'wheel', t: 0 }; P.yaw = Math.PI / 2; P.pitch = -0.12; P.helmCam = !!this.helmPref; P.helmYaw = 0; this.sfx.knock(); } });
      const sail = (key, mast, name) => {
        const open = S.sails[key] > 0.5;
        list.push({
          id: 'sail' + key, local: mast.clone().add(new THREE.Vector3(0, 1.0, 0)), r: 0.95,
          text: tr("<b>[E basılı]</b> {0} {1}", name, open ? tr("topla") : tr("aç")), holdable: true,
          hold: (dt, h) => {
            if (h.dir === undefined) h.dir = open ? -1 : 1;
            S.sails[key] = Math.max(0, Math.min(1, S.sails[key] + h.dir * 0.55 * dt));
            this.net.ctrl({ sm: S.sails.main, sf: S.sails.fore });
            P.activity.kind = 'rope';
            h.snd = (h.snd || 0) - dt; if (h.snd < 0) { h.snd = 0.45; this.sfx.sail(); }
            return h.dir > 0 ? S.sails[key] : 1 - S.sails[key];
          },
        });
      };
      sail('main', SHIP.mainMast, tr("Ana yelkeni"));
      sail('fore', SHIP.foreMast, tr("Pruva yelkenini"));
      if (S.anchorDown) list.push({
        id: 'anchor', local: SHIP.capstan.clone().add(new THREE.Vector3(0, 0.8, 0)), r: 0.9, text: tr("<b>[E basılı]</b> Çapayı kaldır"), holdable: true,
        hold: (dt, h) => { h.p = (h.p || 0) + dt / 2.4; P.activity.kind = 'capstan'; h.snd = (h.snd || 0) - dt; if (h.snd < 0) { h.snd = 0.3; this.sfx.chain(); } if (h.p >= 1) { S.anchorDown = false; this.net.ctrl({ a: 0 }); this.sfx.bell(); } return h.p; },
      });
      else list.push({ id: 'anchor', local: SHIP.capstan.clone().add(new THREE.Vector3(0, 0.8, 0)), r: 0.9, text: tr("<b>[E]</b> Çapayı at"), press: () => { S.anchorDown = true; this.net.ctrl({ a: 1 }); this.sfx.chain(); this.sfx.splash(1.5); } });
      if (!P.held && this.deckBucket.parent) list.push({ id: 'bucket', local: this.bucketLocal.clone().add(new THREE.Vector3(0, 0.2, 0)), r: 0.45, text: tr("<b>[E]</b> Kovayı al"), press: () => { P.held = 'bucket'; P.bucketFull = false; this.deckBucket.removeFromParent(); P.activity = { kind: 'grab', t: 0 }; this.sfx.pickup(); } });
      if (!P.held) list.push({ id: 'plank', local: SHIP.plankSpot.clone().add(new THREE.Vector3(0, 0.8, 0)), r: 0.5, text: tr("<b>[E]</b> Tahta al"), press: () => { P.held = 'plank'; P.activity = { kind: 'grab', t: 0 }; this.sfx.pickup(); } });
      for (const h of S.openHoles()) {
        list.push({
          id: h, local: h.local, r: 0.45,
          text: P.held === 'plank' ? tr("<b>[E basılı]</b> Deliği yamala") : tr("Delik! Yamamak için <b>tahta</b> al"),
          holdable: P.held === 'plank',
          hold: (dt, st) => {
            st.p = (st.p || 0) + dt / 1.5; P.activity.kind = 'hammer';
            st.snd = (st.snd || 0) - dt; if (st.snd < 0) { st.snd = 0.28; this.sfx.knock(); }
            if (st.p >= 1) { this.net.ctrl({ fix: [h.local.x, h.local.z] }); S.fixHole(h); P.held = null; this.sfx.fixDone(); }
            return st.p;
          },
        });
      }
    }
    if (this.mode === 'sail' && this.quest) list.push(...this.quest.interactables());
    if (this.mode === 'sail') list.push(...this.naval.interactables());
    if (this.mode === 'sail') list.push(...this.ambar.interactables());
    return list;
  }

  pickTarget() {
    const cam = this.camera, P = this.player;
    const origin = cam.position, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bestD = 1e9;
    for (const it of this.interactables()) {
      const wp = it.world ? it.world.clone() : this.ship.root.localToWorld(it.local.clone());
      const to = wp.clone().sub(origin);
      const along = to.dot(dir);
      if (along < 0.1 || along > (it.reach || 3.2)) continue;
      const perp = to.clone().addScaledVector(dir, -along).length();
      if (perp > it.r) continue;
      if (along < bestD) { bestD = along; best = it; }
    }
    // bağlama göre eylemler (nişan almadan)
    if (!best && P.mode === 'ship' && P.held === 'bucket') {
      const nearRail = Math.abs(P.p.z) > 1.1 || P.p.x < -1.6 || P.p.x > 3.3;
      if (!P.bucketFull && P.wading) best = { id: 'scoop', text: tr("<b>[E]</b> Kovayı doldur"), press: () => { P.bucketFull = true; P.activity = { kind: 'scoop', t: 0 }; this.sfx.scoop(); } };
      else if (P.bucketFull && nearRail) best = { id: 'throw', text: tr("<b>[E]</b> Suyu denize at"), press: () => this.throwWater(true) };
      else if (P.bucketFull) best = { id: 'throw', text: tr("Küpeşteye git · <b>[E]</b> yere dök"), press: () => this.throwWater(false) };
      else if (this.ship.flood > 0.02) best = { id: 'hint', text: tr("Su biriken ana güverteye in") };
    }
    if (!best && P.mode === 'world' && P.nearHull && P.inWater !== undefined) best = { id: 'climb', text: tr("<b>[E]</b> Gemiye tırman"), press: () => { P.climbAboard(this.ship); this.sfx.splash(0.5); } };
    if (P.locked === 'cannon') best = { id: 'uncannon', text: this.naval.prompt(), press: () => this.naval.dismount() };
    if (!best && this.canTrim && P.locked !== 'wheel') best = { id: 'trimhint', text: tr("<b>Z / C</b> yelken açısını çevir") };
    if (P.locked === 'wheel') best = { id: 'unwheel', text: P.helmCam ? tr("<b>A / D</b> dümen · <b>Z / C</b> yelken · <b>fare</b> etrafa bak · <b>teker</b> yakınlaş · <b>V</b> 1. şahıs · <b>[E]</b> bırak") : tr("<b>A / D</b> dümen · <b>Z / C</b> yelken açısı · <b>V</b> geniş kamera · <b>[E]</b> bırak"), press: () => { P.locked = null; P.activity = { kind: 'idle', t: 0 }; } };
    return best;
  }

  throwWater(overboard) {
    const P = this.player, S = this.ship;
    P.bucketFull = false; P.activity = { kind: 'throw', t: 0 };
    this.sfx.throwWater();
    const cam = this.camera;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const p = cam.position.clone().addScaledVector(dir, 0.6).add(new THREE.Vector3(0, -0.2, 0));
    const vel = dir.clone().multiplyScalar(5).add(new THREE.Vector3(0, 2.5, 0)).add(S.velocity);
    this.drops.emit(p, vel, 90, 1.6, 0.09, 1.4);
    if (this.net.active) this.net.fx({ k: 'splash', o: [p.x, p.y, p.z], v: [vel.x, vel.y, vel.z] });
    const bail = 0.05 * (1 + 0.5 * (S.upg?.bucket || 0));
    if (overboard) { S.flood = Math.max(0, S.flood - bail); this.net.ctrl({ bail }); setTimeout(() => this.sfx.splash(0.6), 500); }
  }

  dropItem() {
    const P = this.player;
    if (!P.held) return;
    if (P.held === 'bucket') {
      if (P.mode === 'ship') {
        const fwd = new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
        this.bucketLocal = P.p.clone().addScaledVector(fwd, 0.6).setY(P.p.y);
      } else this.bucketLocal = SHIP.bucketSpot.clone(); // denize düşen kova yerine geri döner
      this.deckBucket.position.copy(this.bucketLocal);
      this.ship.root.add(this.deckBucket);
    }
    P.held = null; P.bucketFull = false; this.sfx.drop();
  }

  // ---------- döngü ----------
  step(dt) {
    if (this.combat && this.mode === 'combat') dt *= this.combat.timeScale(dt);
    this.t += dt;
    const t = this.t, I = this.input, S = this.ship, P = this.player;
    // rüzgar yavaşça döner
    this.wind.angle = Math.PI + 0.25 + Math.sin(t * 0.012) * 0.6;
    this.wind.dir.set(Math.cos(this.wind.angle), 0, Math.sin(this.wind.angle));
    this.wind.strength = 0.85 + Math.sin(t * 0.05) * 0.15;

    // dümen
    if (P.locked === 'wheel') {
      const w = (I.r - I.l);
      const before = S.wheel;
      S.wheel = Math.max(-1, Math.min(1, S.wheel + w * dt * 0.9));
      if (w) this.net.ctrl({ w: Math.round(S.wheel * 100) / 100 });
      if (Math.floor(before * 12) !== Math.floor(S.wheel * 12)) this.sfx.tick();
    }
    // yelken açısı: dümendeyken ya da bir direğin dibindeyken Z / C
    const nearMast = P.mode === 'ship' && !P.locked && [SHIP.mainMast, SHIP.foreMast].some((m) => Math.hypot(P.p.x - m.x, P.p.z - m.z) < 4.5);
    this.canTrim = this.mode === 'sail' && (P.locked === 'wheel' || nearMast);
    const trimIn = this.canTrim ? (I.trimL ? 1 : 0) - (I.trimR ? 1 : 0) : 0;
    if (trimIn) {
      const before = S.trim;
      S.trim = Math.max(-1, Math.min(1, S.trim + trimIn * dt * 0.7));
      if (Math.floor(before * 10) !== Math.floor(S.trim * 10)) this.sfx.creak();
      this.net.ctrl({ tr: Math.round(S.trim * 100) / 100 });
    }
    S.update(dt, t, this.wind, this.world, this.events);

    // etkileşim
    const tgt = this.playing && this.mode === 'sail' ? this.pickTarget() : null;
    if (P.locked === 'wheel') P.activity.kind = 'wheel';
    else if (['rope', 'capstan', 'hammer', 'dig'].includes(P.activity.kind) && !I.e) P.activity = { kind: 'idle', t: 0 };
    if (P.inWater) P.activity.kind = 'swim'; else if (P.activity.kind === 'swim') P.activity = { kind: 'idle', t: 0 };
    let ringP = 0;
    if (tgt?.holdable) {
      if (I.e) {
        if (this.hold.target?.id !== tgt.id) this.hold = { target: tgt, st: {} };
        ringP = tgt.hold(dt, this.hold.st);
      } else this.hold = { target: null, st: {} };
    } else if (tgt?.press && I.ePressed) tgt.press();
    if (!I.e) this.hold = { target: null, st: {} };
    if (['grab', 'scoop', 'throw'].includes(P.activity.kind) && P.activity.t > 0.8) P.activity = { kind: 'idle', t: 0 };

    const live = this.playing || this.paused;
    if (this.combat && live) this.combat.update(dt, t, I);
    if (this.mode === 'sail' && this.quest && live) this.quest.update(dt, t);
    this.net.update(dt);
    this.naval.update(dt, t, I);
    applyUpgrades(this);
    // rom: elde şişe varken sol tık iç; sarhoşluk zamanla geçer
    if (P.tool === 'rum' && !P.held && I.lmbPressed && this.playing && P.activity.kind !== 'drink') this.drink();
    if (P.activity.kind === 'drink' && P.activity.t > 1.0) P.activity = { kind: 'idle', t: 0 };
    this.drunk = Math.max(0, this.drunk - dt * 0.022);
    if (this.drunk > 0.05) {
      // sarhoş: bakış hafifçe kayar, ara sıra hıçkırık
      P.yaw += Math.sin(t * 0.55) * 0.0025 * this.drunk;
      if (this.drunk > 0.45 && Math.random() < dt * 0.12) { this.sfx.hic?.(); this.shake = Math.max(this.shake, 0.15); }
    }
    this.ambar.update(dt);
    P.update(dt, t, I, S, this.world, this.events);
    if (P.inWater && P.mode === 'world' && (P.held === 'bucket' || P.held === 'plank')) this.dropItem();

    // olaylar
    for (const ev of this.events) this.onEvent(ev);
    this.events.length = 0;

    // kamera
    P.cameraPose(S, this.camera, t);
    this.naval.cameraAdjust(this.camera);
    if (this.drunk > 0.05) { const d = Math.min(1.2, this.drunk); this.camera.rotateZ(Math.sin(t * 1.1) * 0.08 * d); this.camera.rotateX(Math.sin(t * 0.8 + 1) * 0.02 * d); }
    const fl = this.drunk > 0.05 ? `blur(${(Math.min(1.2, this.drunk) * 1.4).toFixed(2)}px) saturate(${(1 + this.drunk * 0.4).toFixed(2)})` : '';
    if (this.renderer.domElement.style.filter !== fl) this.renderer.domElement.style.filter = fl;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.8);
      const s = this.shake * 0.08;
      this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
    }
    if (this.combat?.dead > 0) { this.camera.position.y -= 0.9; this.camera.rotateZ(0.5); }
    if (!this.playing && !this.paused && !TEST) this.menuCamera(t);
    this.camera.updateMatrixWorld(true);
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    P.updateHands(dt, t, this.camera, S);
    this.naval.afterCamera();
    updateTools(this, dt);
    this.radar.update(dt);

    // efektler
    this.fx(dt, t);

    // ışık / su
    const c = this.camera.position;
    const sc = P.wideHelm() ? S.root.position : c;
    // gölge haritası: merkez ışık uzayında piksel ızgarasına hizalanır, gölgeler yürürken titremez
    {
      const sh = this.sun.shadow, cs = sh.camera;
      const texel = (cs.right - cs.left) / sh.mapSize.x;
      const d = this.sunDir, R = _sr.crossVectors(THREE.Object3D.DEFAULT_UP, d).normalize(), U = _su.crossVectors(d, R).normalize();
      _sc.set(sc.x, 0, sc.z);
      const a = Math.round(_sc.dot(R) / texel) * texel, b = Math.round(_sc.dot(U) / texel) * texel, dd = _sc.dot(d);
      _sc.copy(R).multiplyScalar(a).addScaledVector(U, b).addScaledVector(d, dd);
      this.sun.target.position.copy(_sc);
      this.sun.position.copy(_sc).addScaledVector(d, 60);
    }
    this.water.update(t, c);
    // zindan: güneş yok, koyu sis, yalnızca meşale ve fener
    const cave = !!this.quest?.missions?.inDungeon(c);
    const under = !cave && c.y < waterHeight(c.x, c.z, t);
    if (cave) this.scene.fog.color.set('#07090b'); else if (under) this.scene.fog.color.set('#1d6f86'); else this.scene.fog.color.copy(this.fogCol);
    this.scene.fog.density = cave ? 0.045 : under ? 0.06 : 0.0021;
    if (cave !== this.wasCave) { this.wasCave = cave; this._dayK = undefined; }
    if (cave) { this.sun.intensity = 0; this.hemi.intensity = 0.12; }
    this.water.visible = !cave; this.sky.visible = !cave;
    this.vmSun.position.copy(this.sunDir).applyQuaternion(this.camera.quaternion.clone().invert()).multiplyScalar(5);

    // ses
    const hp = S.openHoles();
    let leak = 0;
    for (const h of hp) { const d = S.root.localToWorld(h.local.clone()).distanceTo(c); leak += 0.12 / (1 + d * 0.5); }
    this.sfx.update(dt, { wind: this.wind.strength * (P.mode === 'ship' ? 1 : 0.6), speed: S.speed * (P.mode === 'ship' ? 1 : 0.4), leak: Math.min(0.3, leak), roll: S.rollV, onShip: P.mode === 'ship', underwater: P.inWater && c.y < waterHeight(c.x, c.z, t), height: c.y });

    // HUD
    if (this.mode === 'sail') this.updateGoals(t);
    this.hud(dt, tgt, ringP);
    // batma
    if (S.sinking > 6.5 && !this.resetting) {
      // seferde gemi batarsa koşu biter (dövüş testinde limana sürüklenir)
      if (this.mode === 'sail' && this.quest.phase === 'hunt' && !this.net.client) this.quest.finish(false, 'sunk');
      else if (this.mode !== 'sail') this.sinkReset();
    }
    I.mx = 0; I.my = 0; I.ePressed = false; I.eReleased = false; I.jumpPressed = false;
    I.lmbPressed = false; I.lmbReleased = false; I.w1 = false; I.w2 = false; I.wheel = 0; I.dodge = false;
  }

  markerSprite(pos) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.markerTex(), depthTest: false, transparent: true }));
    sp.position.copy(pos); sp.renderOrder = 10; sp.scale.setScalar(0.6);
    return sp;
  }
  markerTex() {
    if (this._mtex) return this._mtex;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffc94d'; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#5a2c06'; g.stroke();
    g.fillStyle = '#3a1d05'; g.font = '900 70px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('E', 64, 70);
    this._mtex = new THREE.CanvasTexture(c); this._mtex.colorSpace = THREE.SRGBColorSpace;
    return this._mtex;
  }

  // başka oyuncunun silah ateşi / su atışı: görüntü ve uzaklığa göre ses
  remoteFx(m, id) {
    const o = new THREE.Vector3(...m.o), vfx = this.combat.vfx;
    const vol = Math.max(0, 1 - o.distanceTo(this.camera.position) / 60);
    if (m.k === 'gun') {
      const d = new THREE.Vector3(...m.d);
      vfx.flash(o, { size: 0.55, color: '#ffb347', life: 0.07 });
      vfx.burstSparks(o, { n: 12, color: '#ffc061', speed: 14, len: 0.3, dir: d, cone: 0.35, life: 0.18 });
      vfx.puff(o.clone().addScaledVector(d, 0.3), { n: 7, color: '#d9d6cf', size: 0.16, spread: 0.6, rise: 0.4, life: 1.1, vel: d.clone().multiplyScalar(3) });
      if (vol > 0.02) this.sfx.gunshot?.(vol);
    } else if (m.k === 'bomb') {
      this.combat.spawnBomb(o, new THREE.Vector3(...m.v), false);
    } else if (m.k === 'splash') {
      this.drops.emit(o, new THREE.Vector3(...m.v), 90, 1.6, 0.09, 1.4);
      if (vol > 0.02) this.sfx.throwWater?.();
    }
  }
  // sahip olunan eşyalar (çark için)
  toolList() {
    const icons = { sword: '⚔', axe: '🪓', pistol: '✹', rifle: '➶', shotgun: '✸', bomb: '💣', rum: '🍾' };
    const list = [];
    for (const k of ['sword', 'axe', 'pistol', 'rifle', 'shotgun', 'bomb']) {
      if (this.inv[k] === undefined) continue;
      if (k === 'bomb' && !this.inv.bombs) continue;
      const r = RARITY[this.inv[k]];
      list.push({ id: k, icon: icons[k], name: `${WEAPONS[k].name}${k === 'bomb' ? ' ×' + this.inv.bombs : ''}`, color: r.color });
    }
    if (this.inv.rum > 0) list.push({ id: 'rum', icon: icons.rum, name: tr("Rom ×{0}", this.inv.rum), key: '7' });
    return [...list, ...TOOLS.filter((t) => !WEAPONS[t.id])];
  }
  owns(id) { if (id === 'rum') return (this.inv.rum || 0) > 0; return !WEAPONS[id] || (this.inv[id] !== undefined && (id !== 'bomb' || this.inv.bombs > 0)); }
  // dükkân/hediye: silah, bomba ya da rom
  giveItem(g) {
    if (g.rum) { this.inv.rum = (this.inv.rum || 0) + g.rum; this.toast(tr("+{0} rom şişesi", g.rum), tr("7 ile eline al, sol tıkla iç")); this.sfx.pickup?.(); }
    if (g.bombs) { this.inv.bombs = (this.inv.bombs || 0) + g.bombs; this.inv.bomb ??= 0; this.toast(tr("+{0} bomba", g.bombs), tr("6 ile eline al, sol tıkla at")); this.sfx.pickup?.(); }
    if (g.w) this.addGear(g.w, g.r);
  }
  // rom: can + cesaret, ama ekran sallanır
  drink(free = false) {
    const P = this.player;
    if (!free) { if ((this.inv.rum || 0) <= 0) return; this.inv.rum--; }
    this.drunk = Math.min(1.25, this.drunk + 0.35);
    this.combat.hp = Math.min(this.combat.maxHp, this.combat.hp + 15);
    P.activity = { kind: 'drink', t: 0 };
    this.sfx.gulp?.();
    if (this.drunk > 0.9) this.toast(tr("Hık!"), tr("Dünya biraz dönüyor…"));
    if (!free && (this.inv.rum || 0) <= 0) setTimeout(() => { if (this.player.tool === 'rum') this.setTool('sword'); }, 900);
  }
  cycleClass(cls) {
    const own = Object.keys(WEAPONS).filter((k) => WEAPONS[k].cls === cls && this.owns(k));
    if (!own.length) return;
    const i = own.indexOf(this.player.tool);
    this.setTool(own[(i + 1) % own.length]);
  }
  cycleWeapon(dir) {
    const own = Object.keys(WEAPONS).filter((k) => this.owns(k));
    const i = own.indexOf(this.player.tool);
    this.setTool(own[(i + (dir > 0 ? 1 : own.length - 1)) % own.length]);
  }
  // hazineden silah/bomba: daha iyi nadirlikse eskisinin yerine geçer
  addGear(w, r) {
    const R = RARITY[r], name = `${R.name} ${WEAPONS[w].name}`;
    if (w === 'bomb') { const n = [2, 3, 5][r]; this.inv.bombs = (this.inv.bombs || 0) + n; this.inv.bomb = Math.max(this.inv.bomb ?? 0, r); this.toast(tr("+{0} bomba", n), tr("{0} · 6 ile seç", R.name), R.color); }
    else if (this.inv[w] === undefined || r > this.inv[w]) { this.inv[w] = r; this.toast(name, tr("Yeni silah! Tab ile çarktan seç"), R.color); this.setTool(w); }
    else this.toast(name, tr("Elindeki daha iyi"), R.color);
    this.sfx.pickup?.(); this.sfx.coin?.();
  }
  setTool(id) {
    const P = this.player;
    if (P.tool === id) return;
    if (!this.owns(id)) { this.toast(tr("Bu silah sende yok"), tr("Hazinelerde ya da dükkânda bulabilirsin")); return; }
    if (WEAPONS[id]) this.combat.switchTo(id);
    else { P.tool = id; this.sfx.draw?.(); }
    const t = TOOLS.find((x) => x.id === id);
    if (t && P.held) this.toast(t.name, tr("Önce elindekini bırak (Q)"));
  }
  doEmote(id) {
    const P = this.player;
    if (P.locked || P.held || !(P.onGround || P.groundT > 0)) return;
    P.startEmote(id);
  }
  // aynı odadaki herkes aynı haritayı kursun
  rebuildQuest(code) {
    const seed = seedFrom(code);
    if (this.quest.seed === seed) return;
    this.quest.dispose();
    this.combat.clear();
    this.naval.clear();
    for (const l of this.combat.loot) l.obj.removeFromParent();
    this.combat.loot = [];
    this.quest = new Quest(this, this.A, seed);
  }
  // yeni gün: aynı koşu, artan taksit, yeni ada düzeni
  newDay(carry) {
    this.quest.dispose();
    this.combat.clear();
    this.naval.clear();
    for (const l of this.combat.loot) l.obj.removeFromParent();
    this.combat.loot = [];
    const seed = this.net.active ? seedFrom(this.net.code + ':' + carry.day) : Math.floor(Math.random() * 1e9);
    this.quest = new Quest(this, this.A, seed, carry);
    // gemi limanda, onarılmış; tayfa güvertede
    const P = this.player;
    if (P.held === 'loot') this.quest.releaseLocal?.(); P.held = null;
    if (P.mode === 'world') P.toShip(this.ship, SHIP.spawn.clone());
    this.naval.dismount?.();
    this.ship.reset(this.world.port.shipPos, this.world.port.shipYaw);
    P.p.copy(SHIP.spawn); P.v.set(0, 0, 0); P.locked = null; P.activity = { kind: 'idle', t: 0 };
    this.combat.hp = this.combat.maxHp; this.combat.dead = 0;
    this.bucketLocal = SHIP.bucketSpot.clone(); this.deckBucket.position.copy(this.bucketLocal); this.ship.root.add(this.deckBucket);
    this._dayK = undefined;
    this.toast(tr("{0}. gün", carry.day), tr("Barbarossa’nın yeni taksiti: {0} altın", this.quest.quota));
    this.sfx.bell?.();
  }
  respawnOnShip() {
    const P = this.player;
    if (P.held === 'loot') this.quest.drop(); else if (P.held) this.dropItem();
    if (P.mode === 'world') P.toShip(this.ship, SHIP.spawn.clone());
    P.p.copy(SHIP.spawn); P.v.set(0, 0, 0); P.locked = null; P.activity = { kind: 'idle', t: 0 }; P.inWater = false;
    this.toast(tr("Gemide uyandın"), tr("Ganimetin düştüğün yerde kaldı"));
  }

  // gün ilerledikçe güneş alçalır, ışık turuncuya döner (k: 0 sabah → 1 gün batımı)
  setDaylight(k) {
    if (this._dayK !== undefined && Math.abs(k - this._dayK) < 0.002) return;
    this._dayK = k;
    const L = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
    const el = THREE.MathUtils.lerp(0.62, 0.06, k);
    const az = Math.atan2(0.5, -0.55);
    this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    const w = THREE.MathUtils.smoothstep(k, 0.4, 1);
    this.sun.color.copy(L('#ffe3b8', '#ff8a4a', w)); this.sun.intensity = 2.7 - 1.1 * w;
    this.hemi.intensity = 1.25 - 0.4 * w; this.hemi.color.copy(L('#cfeaff', '#ffcfa8', w));
    const U = this.sky.material.uniforms;
    U.uZen.value.copy(L('#2f7fcf', '#3e4f92', w)); U.uHor.value.copy(L('#cfe6ee', '#f7b386', w)); U.uWarm.value.copy(L('#ffd9a0', '#ff7a3c', w));
    this.fogCol.copy(U.uHor.value);
    const Wu = this.water.material.uniforms;
    Wu.uHorizon.value.copy(U.uHor.value); Wu.uSky.value.copy(L('#5aa9e6', '#7b84c0', w));
    Wu.uSunCol.value.copy(L('#ffdc9e', '#ff9a55', w)); Wu.uSunDir.value.copy(this.sunDir);
    this.vmSun.color.copy(this.sun.color);
  }

  makeMarkers() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#ffc94d'; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#5a2c06'; g.stroke();
    g.fillStyle = '#3a1d05'; g.font = '900 70px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('E', 64, 70);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mk = (local) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sp.position.copy(local); sp.renderOrder = 10; sp.scale.setScalar(0.4);
      this.ship.root.add(sp); return sp;
    };
    return {
      anchor: mk(SHIP.capstan.clone().add(new THREE.Vector3(0, 2.1, 0))),
      main: mk(SHIP.mainMast.clone().add(new THREE.Vector3(0, 2.0, 0))),
      fore: mk(SHIP.foreMast.clone().add(new THREE.Vector3(0, 2.0, 0))),
      wheel: mk(SHIP.wheelCenter.clone().add(new THREE.Vector3(0, 0.75, 0))),
    };
  }

  updateGoals(t) {
    const S = this.ship, P = this.player, G = this.goals;
    if (!S.anchorDown) G.anchor = true;
    if (S.sails.main > 0.5 || S.sails.fore > 0.5) G.sails = true;
    if (P.locked === 'wheel') G.wheel = true;
    const pulse = 0.4 + Math.sin(t * 5) * 0.06;
    const M = this.markers;
    M.anchor.visible = S.anchorDown && !G.done;
    M.main.visible = S.sails.main < 0.5 && !G.done;
    M.fore.visible = S.sails.fore < 0.5 && !G.done;
    M.wheel.visible = !G.wheel && !G.done;
    for (const k in M) M[k].scale.setScalar(pulse);
    const intro = this.quest.phase === 'intro';
    this.makoMarker.visible = intro;
    this.makoMarker.scale.setScalar(pulse * 1.6);
    if (intro) for (const k in M) M[k].visible = false;
    if (!G.done && G.anchor && G.sails && G.wheel) {
      G.done = true; this.toast(tr("Yelkenler fora!"), tr("Rüzgârı yandan al, Z / C ile yelken açısını ayarla"));
    }
  }

  menuCamera(t) {
    const S = this.ship, a = t * 0.06;
    const c = S.root.position;
    this.camera.position.set(c.x + Math.cos(a) * 42, c.y + 12, c.z + Math.sin(a) * 42);
    this.camera.lookAt(c.x - 9, c.y + 5, c.z);
  }

  onEvent(ev) {
    const S = this.ship;
    if (ev.type === 'step') this.sfx.step(ev.surface);
    if (ev.type === 'jump') this.sfx.step('wood');
    if (ev.type === 'splash') { this.sfx.splash(ev.size); this.drops.emit(ev.pos, new THREE.Vector3(0, 3, 0), 40, 2.5, 0.1); }
    if (ev.type === 'fall') this.toast(tr("Denize düştün!"), tr("Gövdeye yüz, [E] ile tırman"));
    if (ev.type === 'crash') {
      this.sfx.crash(ev.power);
      this.shake = Math.min(1.2, 0.4 + ev.power * 0.15);
      const p = ev.pos.clone(); p.y = waterHeight(p.x, p.z, this.t) + 0.5;
      this.drops.emit(p, new THREE.Vector3(0, 5, 0), 140, 4, 0.14, 1.6);
      this.toast(tr("Kayaya çarptık!"), tr("Güvertede delikler var: tahtayla yamala, kovayla boşalt"));
    }
    if (ev.type === 'sinking') { this.toast(tr("Gemi batıyor!"), tr("Batarsa koşu biter — su boşaltın!")); this.sfx.sinkJingle(); }
  }

  sinkReset() {
    this.resetting = true;
    $('#fade').style.opacity = 1;
    setTimeout(() => {
      const P = this.player;
      if (P.mode === 'world') P.toShip(this.ship, SHIP.spawn.clone());
      P.locked = null; P.held = null; P.activity = { kind: 'idle', t: 0 };
      this.ship.reset(new THREE.Vector3(30, 0, -4), 0);
      P.p.copy(SHIP.spawn); P.v.set(0, 0, 0); P.yaw = Math.PI / 2;
      this.bucketLocal = SHIP.bucketSpot.clone(); this.deckBucket.position.copy(this.bucketLocal); this.ship.root.add(this.deckBucket);
      $('#fade').style.opacity = 0;
      this.resetting = false;
      this.toast(tr("Limana geri sürüklendin"), tr("Bu sefer delikleri dert etme…"));
    }, 1300);
  }

  fx(dt, t) {
    const S = this.ship;
    const f = S.forward(new THREE.Vector3());
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const W = (lx, lz) => new THREE.Vector3(S.pos.x - f.x * lx * K + r.x * lz * K, 0, S.pos.z - f.z * lx * K + r.z * lz * K);
    this.foamT -= dt;
    const sp = Math.abs(S.speed);
    if (sp > 0.35 && this.foamT < 0) {
      this.foamT = 0.07;
      for (const side of [-1, 1]) {
        const p = W(-6.8 + Math.random(), side * (1.9 + Math.random() * 0.3));
        this.foam.spawn(p.x, p.z, 1.4 + sp * 0.18, 5 + sp * 0.4);
        const q = W(2 + Math.random() * 3, side * 2.2);
        this.foam.spawn(q.x, q.z, 1.2 + sp * 0.1, 4);
      }
      const s = W(6.2, (Math.random() - 0.5) * 1.6);
      this.foam.spawn(s.x, s.z, 2.4 + sp * 0.2, 7 + sp * 0.5);
      if (sp > 3 && Math.random() < 0.5) {
        const b = W(-8.8, (Math.random() - 0.5) * 1.2);
        b.y = waterHeight(b.x, b.z, t) + 0.3;
        this.drops.emit(b, f.clone().multiplyScalar(sp * 0.6).add(new THREE.Vector3(0, 2 + sp * 0.2, 0)), 6, 1.6, 0.09, 0.9);
      }
    }
    // sızıntı fıskiyeleri
    for (const h of S.openHoles()) {
      if (Math.random() < 0.6) {
        const p = S.root.localToWorld(h.local.clone().add(new THREE.Vector3(0, 0.05, 0)));
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(S.root.quaternion).multiplyScalar(2.4 + Math.random()).add(S.velocity);
        this.drops.emit(p, up, 3, 0.8, 0.06, 0.6);
      }
    }
    // dalgaya çarpan oyuncu / yüzme köpüğü
    const P = this.player;
    if (P.inWater && P.moving && Math.random() < 0.25) this.foam.spawn(P.p.x, P.p.z, 0.5, 2);
    this.foam.update(dt, t);
    this.drops.update(dt);
  }

  hud(dt, tgt, ringP) {
    const S = this.ship, P = this.player;
    const pr = $('#prompt');
    const txt = tgt?.text || '';
    if (pr._t !== txt) { pr.innerHTML = txt; pr._t = txt; }
    $('#ring circle').style.strokeDashoffset = 126 * (1 - Math.min(1, ringP));
    const heading = (((-P.worldYaw(S) * 180) / Math.PI) % 360 + 360) % 360;
    $('#spd').textContent = tr("{0} knot", (Math.abs(S.speed) * 1.944).toFixed(1));
    const windRel = ((Math.atan2(this.wind.dir.x, -this.wind.dir.z) * 180) / Math.PI - heading + 720) % 360;
    $('#windarrow').style.transform = `rotate(${windRel - 90}deg)`;
    $('#wnd').textContent = tr("{0} knot", Math.round(this.wind.strength * 18));
    $('#sm i').style.width = `${S.sails.main * 100}%`;
    $('#sf i').style.width = `${S.sails.fore * 100}%`;
    // yelken açısı göstergesi: işaret = şu anki açı, yeşil bant = ideal
    const si = S.sailInfo;
    if (si) {
      $('#trim b').style.left = `${50 - S.trim * 50}%`;
      $('#trim em').style.left = `${50 - si.opt * 50}%`;
      const z = { dead: [tr("Ölü bölge! Dümeni çevir"), 'bad'], orsa: [tr("Orsa"), ''], apaz: [tr("Apaz (en hızlı)"), 'good'], genis: [tr("Geniş apaz"), 'good'], pupa: [tr("Pupa"), ''] }[si.zone];
      const trimTxt = si.trimEff > 0.9 ? tr("yelken iyi") : si.trimEff > 0.6 ? tr("yelkeni ayarla") : tr("yelken boşta!");
      const el = $('#seyir'), txt = `${z[0]} · ${trimTxt}`;
      if (el._t !== txt) { el.textContent = txt; el._t = txt; el.className = 'v ' + (si.zone === 'dead' ? 'bad' : si.trimEff < 0.6 ? 'warn' : z[1]); }
    }
    $('#anc').textContent = S.anchorDown ? tr("Aşağıda") : tr("Yukarıda");
    $('#flood i').style.width = `${S.flood * 100}%`;
    $('#holes').textContent = S.openHoles().length;
    $('#hud').classList.toggle('wide', P.wideHelm());
    const room = $('#room');
    if (this.net.active) {
      const txt = tr("Oda <b>{0}</b> · {1} oyuncu{2} · {3}", this.net.code, this.net.peerCount() + 1, this.net.isHost ? tr(" · kaptan sensin") : '', this.net.mic ? (this.net.muted ? tr("mik kapalı (T)") : tr("mik açık (T)")) : tr("mik yok"));
      if (room._t !== txt) { room.innerHTML = txt; room._t = txt; }
      room.style.display = 'block';
    } else room.style.display = 'none';
    const rud = $('#rudder');
    rud.style.display = P.locked === 'wheel' ? 'block' : 'none';
    if (P.locked === 'wheel') rud.querySelector('i').style.left = `${50 + S.wheel * 46}%`;
    const held = $('#held');
    held.style.display = P.held ? 'block' : 'none';
    if (P.held) held.textContent = P.held === 'loot' ? tr("{0} ({1})  ·  Q bırak", P.heldItem.def.name, P.heldItem.def.value) : P.held === 'bucket' ? (P.bucketFull ? tr("Kova (dolu)  ·  Q bırak") : tr("Kova  ·  Q bırak")) : tr("Tahta  ·  Q bırak");
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('#toast').style.opacity = 0; }
  }

  compass(h) {
    const strip = $('#compass .strip');
    if (!strip._built) {
      const names = { 0: tr("K"), 45: tr("KD"), 90: tr("D"), 135: tr("GD"), 180: tr("G"), 225: tr("GB"), 270: tr("B"), 315: tr("KB") };
      let s = '';
      for (let r = 0; r < 3; r++) for (let d = 0; d < 360; d += 15) s += `<span>${names[d] || '·'}</span>`;
      strip.innerHTML = s; strip._built = true;
    }
    const w = strip.parentElement.clientWidth;
    strip.style.transform = `translateX(${w / 2 - (360 + h) / 15 * 30 - 15}px)`;
  }

  render() {
    const r = this.renderer;
    r.info.autoReset = false; r.info.reset();
    this.perf?.update(Math.min(0.1, (performance.now() - (this._pt || performance.now())) / 1000)); this._pt = performance.now();
    if (this.composer) {
      this.vmPass.enabled = this.playing || this.paused || TEST;
      this.composer.render();
      return;
    }
    r.clear();
    r.render(this.scene, this.camera);
    if (this.playing || this.paused || TEST) {
      r.clearDepth();
      r.render(this.vmScene, this.vmCam);
    }
  }

  loop() {
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      // tek başına duraklatınca dünya donar; çok oyunculuda akmaya devam eder
      if (!this.paused || this.net.active) this.step(dt);
      this.render();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

// ---------- başlat ----------
translateDom();
document.querySelectorAll('#langSw button').forEach((b) => {
  b.setAttribute('aria-pressed', b.dataset.l === LANG);
  b.addEventListener('click', () => { if (b.dataset.l !== LANG) setLang(b.dataset.l); });
});
(async () => {
  try {
    const A = await loadAll((p) => { $('#bar i').style.width = `${Math.round(p * 100)}%`; $('#loadtxt').textContent = tr("Gemi yükleniyor… %{0}", Math.round(p * 100)); });
    const game = new Game(A);
    window.HARAC = game;
    $('#load').style.display = 'none';
    // karakter seçimi
    const box = $('#chars');
    box.innerHTML = CHARS.map((c, i) => `<button data-i="${i}" aria-pressed="${i === 0}">${c.name}<small>${c.note}</small></button>`).join('');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      for (const x of box.children) x.setAttribute('aria-pressed', x === b);
      game.setCharacter(+b.dataset.i);
    });
    $('#start').addEventListener('click', () => game.start('sail'));
    $('#settingsBtn').addEventListener('click', () => game.settings.open(true));
    // çok oyunculu lobi
    const st = (t) => { $('#mpStatus').textContent = t; };
    game.net.onStatus = st;
    game.net.onPeers = () => { const n = game.net.peerCount() + 1; $('#mpPeers').textContent = tr("{0} oyuncu: {1}", n, [tr("Sen"), ...[...game.net.remotes.values()].map((r) => r.name)].join(', ')); };
    const nameEl = $('#mpName');
    try { nameEl.value = localStorage.getItem('harac-name') || ''; } catch { /* yok */ }
    const myName = () => { const n = nameEl.value.trim() || CHARS[game.charIdx].name; try { localStorage.setItem('harac-name', n); } catch { /* yok */ } return n; };
    const link = (code) => {
      // itch.io'da oyun bir iframe içinde: link işe yaramaz, kodu paylaş
      const url = EMBED ? code : `${location.origin}${location.pathname}?oda=${code}`;
      $('#mpLink').innerHTML = '';
      const b = document.createElement('button'); b.textContent = EMBED ? tr("Kodu kopyala") : tr("Davet linkini kopyala");
      b.addEventListener('click', () => copyText(url).then(() => { b.textContent = tr("Kopyalandı!"); }, () => { b.textContent = EMBED ? tr("Kodu arkadaşına yaz: ") + code : url; }));
      const c = document.createElement('div'); c.className = 'code'; c.textContent = code;
      $('#mpLink').append(c, b);
    };
    $('#mpHost').addEventListener('click', async () => {
      try { const code = await game.net.host(myName()); link(code); game.net.onPeers(); } catch (e) { st(tr("Oda kurulamadı: ") + e.message); }
    });
    $('#mpJoin').addEventListener('click', async () => {
      try { const code = await game.net.join($('#mpCode').value, myName()); link(code); game.net.onPeers(); } catch (e) { st(tr("Katılamadın: ") + e.message); }
    });
    $('#mpMic').addEventListener('click', async () => {
      try { await game.net.enableMic(); $('#mpMic').textContent = game.net.muted ? tr("Mikrofon kapalı") : tr("Mikrofon açık"); } catch (e) { st(tr("Mikrofon açılamadı: ") + e.message); }
    });
    const qp = new URLSearchParams(location.search).get('oda');
    if (qp) { $('#mpCode').value = qp.toUpperCase(); st(tr("Davet kodu hazır: Katıl’a bas.")); }
    $('#fight').addEventListener('click', () => game.start('combat'));
    $('#fsBtn').addEventListener('click', () => { const d = document; if (d.fullscreenElement) d.exitFullscreen?.(); else d.documentElement.requestFullscreen?.().catch(() => {}); });
    if (matchMedia('(hover: none) and (pointer: coarse)').matches) $('#touchWarn').style.display = 'flex';
    game.ship.place(0, 0);
    if (TEST) { game.playing = true; $('#hud').style.display = 'block'; }
    else { game.showMenu(); game.loop(); }
  } catch (err) {
    console.error(err);
    $('#loadtxt').textContent = tr("Yükleme hatası: ") + err.message;
  }
})();
