// Oyuncu: gemi-lokal kapsül kontrolcüsü, yüzme/kara, 1. şahıs IK kollar, 3. şahıs gövde
import * as THREE from 'three';
import { HOLD } from './hold.js';
import { BodyProps } from './bodyprops.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { solveTwoBone } from './ik.js';
import { waterHeight } from './ocean.js';
import { SHIP, K } from './ship.js';

const CAP_R = 0.28, CAP_H = 1.45, EYE = 1.3;
const _ray = new THREE.Ray(), _down = new THREE.Vector3(0, -1, 0);
const seg = new THREE.Line3(), tp = new THREE.Vector3(), cp = new THREE.Vector3(), tbox = new THREE.Box3();
const v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Viewmodel: yalnızca kol/el kemiklerine bağlı vertex'leri çiz
function armsOnly(mesh) {
  const keep = mesh.skeleton.bones.map((b) => /^(LowerArm|Thumb|Index|Middle|Pinky|Ring)/.test(b.name));
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const mask = new Float32Array(si.count);
  for (let i = 0; i < si.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (keep[si.getComponent(i, k)]) w += sw.getComponent(i, k);
    mask[i] = w;
  }
  g.setAttribute('aMask', new THREE.BufferAttribute(mask, 1));
  const m = mesh.material.clone();
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMask; varying float vMask;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = aMask;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMask;')
      .replace('void main() {', 'void main() {\nif (vMask < 0.5) discard;');
  };
  m.customProgramCacheKey = () => 'armsOnly';
  mesh.material = m;
}

function findBone(root, name) { let r = null; root.traverse((o) => { if (o.name === name && !r) r = o; }); return r; }

export class Player {
  constructor(gltf, scene, vmScene, charName) {
    this.scene = scene;
    this.charName = charName;
    // --- 3. şahıs gövde ---
    this.body = SkeletonUtils.clone(gltf.scene);
    this.body.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        if (!o.isSkinnedMesh) o.visible = false; // eldeki silah
        o.frustumCulled = false;
      }
    });
    // 1. şahısta gövde görünmez ama gölgesi düşer
    this.bodyMats = [];
    this.body.traverse((o) => {
      if (o.isSkinnedMesh) {
        const ghost = o.material.clone();
        ghost.colorWrite = false; ghost.depthWrite = false;
        this.bodyMats.push({ o, real: o.material, ghost });
      }
    });
    this.mixer = new THREE.AnimationMixer(this.body);
    this.actions = {};
    for (const clip of gltf.animations) this.actions[clip.name] = this.mixer.clipAction(clip);
    this.curAnim = null;
    this.play('Idle');

    // --- 1. şahıs kollar (viewmodel) ---
    this.vm = SkeletonUtils.clone(gltf.scene);
    this.vm.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        if (!o.isSkinnedMesh) o.visible = false;
        if (/Ernest/i.test(o.name)) o.visible = false; // papağan
        if (o.isSkinnedMesh) armsOnly(o);
      }
    });
    this.vmMixer = new THREE.AnimationMixer(this.vm);
    const idle = gltf.animations.find((c) => c.name === 'Idle');
    if (idle) this.vmMixer.clipAction(idle).play();
    this.vmMixer.update(0);
    this.hideBones = ['Head', 'UpperLegL', 'UpperLegR'].map((n) => findBone(this.vm, n)).filter(Boolean);
    for (const b of this.hideBones) b.scale.setScalar(0.001);
    this.bones = {};
    for (const s of ['L', 'R']) {
      this.bones[s] = {
        upper: findBone(this.vm, `UpperArm${s}`), lower: findBone(this.vm, `LowerArm${s}`),
        end: findBone(this.vm, `Middle1${s}`),
      };
    }
    this.vmRoot = new THREE.Group();
    this.vmRoot.add(this.vm);
    vmScene.add(this.vmRoot);
    this.fitViewmodel();

    this.hands = {
      L: new THREE.Vector3(-0.22, -0.55, -0.3), R: new THREE.Vector3(0.22, -0.55, -0.3),
      Lt: new THREE.Vector3(), Rt: new THREE.Vector3(), w: 1,
    };
    this.items = {};
    this.vmItem = null;

    // durum
    this.mode = 'ship';          // ship | world
    this.p = SHIP.spawn.clone();
    this.groundT = 0;
    this.v = new THREE.Vector3();
    this.yaw = Math.PI / 2;      // ship modunda gemiye göre
    this.pitch = -0.05;
    this.onGround = false;
    this.inWater = false;
    this.wading = false;
    this.locked = null;          // 'wheel' vb.
    this.held = null;            // 'bucket' | 'plank'
    this.bucketFull = false;
    this.stepDist = 0;
    this.bob = 0;
    this.thirdPerson = false;
    this.tool = 'sword';         // elde: sword | pistol | map | compass | hands
    this.emote = null;           // { name, t, dur }
    // geniş dümen kamerası
    this.helmCam = false; this.helmYaw = 0; this.helmPitch = 0.3; this.helmDist = 34; this.helmPos = null;
    this.activity = { kind: 'idle', t: 0 };
  }

  fitViewmodel() {
    // Karakteri kameraya bakacak şekilde döndür, kol boyuna göre ölçekle
    this.vm.rotation.y = Math.PI;
    this.vm.position.set(0, 0, 0);
    this.vm.scale.setScalar(1);
    this.vmRoot.updateMatrixWorld(true);
    const b = this.bones.R;
    const s0 = b.upper.getWorldPosition(new THREE.Vector3());
    const e0 = b.lower.getWorldPosition(new THREE.Vector3());
    const h0 = b.end.getWorldPosition(new THREE.Vector3());
    const armLen = s0.distanceTo(e0) + e0.distanceTo(h0);
    const s = 0.46 / armLen;
    this.vm.scale.setScalar(s);
    this.vmRoot.updateMatrixWorld(true);
    const sl = this.bones.L.upper.getWorldPosition(new THREE.Vector3());
    const sr = this.bones.R.upper.getWorldPosition(new THREE.Vector3());
    const mid = sl.add(sr).multiplyScalar(0.5);
    this.vm.position.set(-mid.x, -0.36 - mid.y, 0.12 - mid.z);
    this.vmRoot.updateMatrixWorld(true);
    this.shoulder = {
      L: this.bones.L.upper.getWorldPosition(new THREE.Vector3()),
      R: this.bones.R.upper.getWorldPosition(new THREE.Vector3()),
    };
  }

  setItemModels(items) {
    // items: { bucket: Object3D, plank: Object3D } — viewmodel kopyaları
    this.items = items;
    for (const k in items) { items[k].visible = false; this.vmRoot.add(items[k]); }
  }

  play(name, fade = 0.2) {
    if (this.curAnim === name || !this.actions[name]) return;
    const next = this.actions[name];
    const once = ['Wave', 'Yes', 'No', 'Punch', 'Jump', 'Duck', 'Death'].includes(name);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once;
    next.reset().fadeIn(fade).play();
    if (this.curAnim) this.actions[this.curAnim].fadeOut(fade);
    this.curAnim = name;
  }

  wideHelm() { return this.locked === 'wheel' && this.helmCam; }
  external() { return this.thirdPerson || this.wideHelm() || !!this.emote; }
  startEmote(name) {
    const a = this.actions[name]; if (!a) return;
    const dur = name === 'Death' ? 3.2 : Math.max(1.4, a.getClip().duration + 0.2);
    this.emote = { name, t: 0, dur };
    this.curAnim = null; // tekrar oynat
  }

  worldYaw(ship) { return this.mode === 'ship' ? ship.yaw + this.yaw : this.yaw; }

  toWorld(ship) {
    if (this.mode !== 'ship') return;
    const wp = ship.root.localToWorld(this.p.clone());
    const wv = this.v.clone().applyQuaternion(ship.root.quaternion).add(ship.velocity);
    this.yaw = ship.yaw + this.yaw;
    this.p.copy(wp); this.v.copy(wv);
    this.mode = 'world';
    this.scene.attach(this.body);
  }
  toShip(ship, local) {
    this.yaw = this.worldYaw(ship) - ship.yaw;
    this.mode = 'ship';
    this.p.copy(local); this.v.set(0, 0, 0);
    ship.root.add(this.body);
  }

  // ---- hareket ----
  update(dt, t, input, ship, world, events) {
    if (this.wideHelm()) {
      // fare gemi etrafında döndürür, tekerlek yakınlaştırır
      this.helmYaw -= input.mx * 0.003;
      this.helmPitch = Math.max(0.06, Math.min(1.25, this.helmPitch + input.my * 0.003));
      if (input.wheel) this.helmDist = Math.max(20, Math.min(80, this.helmDist * (input.wheel > 0 ? 1.12 : 0.89)));
    } else if (!this.locked) {
      this.yaw -= input.mx * 0.0022;
      this.pitch -= input.my * 0.0022;
    } else {
      this.yaw -= input.mx * 0.0018;
      this.pitch -= input.my * 0.0018;
    }
    this.pitch = Math.max(-1.45, Math.min(1.35, this.pitch));

    // istenen hareket
    const heavy = this.held === 'loot' && this.carry < 0.8;
    const run = input.run && (!this.held || (this.held === 'loot' && this.carry >= 0.9));
    let speed = this.locked ? 0 : (run ? 5.0 : 3.1);
    if (this.held === 'bucket' && this.bucketFull) speed *= 0.8;
    if (this.held === 'loot') speed *= this.carry;
    if (heavy) input = { ...input, jumpPressed: false };
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = (input.f - input.b) * fx + (input.r - input.l) * rx;
    let mz = (input.f - input.b) * fz + (input.r - input.l) * rz;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    this.moving = ml > 0.1 && !this.locked;

    if (this.mode === 'ship') this.updateShip(dt, t, input, ship, mx * speed, mz * speed, events);
    else this.updateWorld(dt, t, input, ship, world, mx * speed, mz * speed, events);

    // adım sesi
    const hs = Math.hypot(mx, mz) * speed;
    if ((this.onGround || this.inWater) && hs > 0.5) {
      this.stepDist += hs * dt;
      this.bob += hs * dt * 2.1;
      const stride = run ? 1.05 : 0.85;
      if (this.stepDist > stride) {
        this.stepDist = 0;
        events.push({ type: 'step', surface: this.inWater ? 'swim' : (this.wading ? 'wade' : (this.mode === 'ship' ? 'wood' : 'sand')) });
      }
    }

    // gövde animasyonu
    let anim = 'Idle';
    if (!this.onGround && !this.inWater && this.groundT <= 0) anim = 'Jump_Idle';
    else if (this.moving) anim = run ? 'Run' : 'Walk';
    if (this.animOverride) anim = this.animOverride.name;
    if (this.emote) {
      this.emote.t += dt;
      if (this.moving || this.locked || this.held || this.emote.t > this.emote.dur) this.emote = null;
      else anim = this.emote.name;
    }
    // iş animasyonları (başkaları da görsün)
    const act = this.activity?.kind;
    if (!this.emote && !this.animOverride) {
      if (act === 'hammer' || act === 'dig') anim = 'Sword';
      else if (act === 'throw') anim = 'Punch';
      else if (act === 'scoop') anim = 'Duck';
    }
    this.play(anim);
    this.mixer.update(dt);
    this.body.position.copy(this.p);
    this.body.rotation.set(0, this.yaw + Math.PI, 0);
    if (this.inWater) this.body.position.y += 0.15;
    // gövdedeki eşya (3. şahıs ve emote kamerasında görünür)
    if (this.bodyProps) { this.bodyProps.set(this.tool, this.held, this.external() && !this.inWater); this.bodyProps.update(); }
  }

  updateShip(dt, t, input, ship, wx, wz, events) {
    const g = 15;
    const ctl = this.onGround ? 12 : 2.5;
    this.v.x = damp(this.v.x, wx, ctl, dt);
    this.v.z = damp(this.v.z, wz, ctl, dt);
    if (this.locked) { this.v.x = 0; this.v.z = 0; }
    // su basmış güvertede yavaşla
    const fl = ship.floodLevelLocal();
    this.wading = ship.flood > 0.02 && this.p.y < fl && this.p.x > SHIP.floodRect.x0 && this.p.x < SHIP.floodRect.x1;
    if (this.wading) { this.v.x *= 0.92; this.v.z *= 0.92; }
    if (input.jumpPressed && this.onGround && !this.locked) { this.v.y = 4.6; this.onGround = false; this.wasGround = false; events.push({ type: 'jump' }); }
    this.v.y -= g * dt;
    if (this.locked === 'cannon' && this.seat) {
      this.p.lerp(this.seat, 1 - Math.exp(-10 * dt));
      this.v.set(0, 0, 0);
      this.onGround = true;
      return;
    }
    if (this.locked === 'wheel') {
      this.p.lerp(SHIP.helm, 1 - Math.exp(-10 * dt));
      this.v.set(0, 0, 0);
      this.onGround = true;
      return;
    }
    const steps = 2;
    for (let i = 0; i < steps; i++) {
      this.p.addScaledVector(this.v, dt / steps);
      this.collideShip(ship.collider, dt / steps);
    }
    // küçük basamak/dikiş üstünde zıplamasın: yere yapıştır
    if (!this.onGround && this.v.y <= 0.5 && this.wasGround) {
      _ray.set(v4.set(this.p.x, this.p.y + 0.5, this.p.z), _down);
      const hit = ship.collider.boundsTree.raycastFirst(_ray, THREE.DoubleSide);
      if (hit && hit.distance < 0.5 + 0.3 && hit.face && Math.abs(hit.face.normal.y) > 0.6) {
        this.p.y = hit.point.y; this.v.y = 0; this.onGround = true;
      }
    }
    // ayağının hemen altında güverte varsa yerdedir (güverte ortasındaki ince dikişlerde de)
    if (!this.onGround && this.v.y <= 0.05) {
      _ray.set(v4.set(this.p.x, this.p.y + 0.3, this.p.z), _down);
      const hit = ship.collider.boundsTree.raycastFirst(_ray, THREE.DoubleSide);
      if (hit && hit.distance < 0.36 && hit.face && Math.abs(hit.face.normal.y) > 0.4) { this.onGround = true; this.v.y = 0; if (hit.distance > 0.3) this.p.y = hit.point.y; }
    }
    this.wasGround = this.onGround;
    this.groundT = this.onGround ? 0.15 : this.groundT - dt;
    // gemiden düştü mü?
    const out = Math.abs(this.p.z) > 2.75 * K || this.p.x < -10 * K || this.p.x > 6.6 * K;
    const inHold = this.p.y > HOLD.floor - 0.4 && this.p.x > HOLD.x0 && this.p.x < HOLD.x1 && Math.abs(this.p.z) < HOLD.z;
    if ((this.p.y < -0.4 && !inHold) || (out && this.p.y < 2.4)) {
      this.toWorld(ship);
      events.push({ type: 'fall' });
    }
  }

  collideShip(geo, dt) {
    seg.start.set(this.p.x, this.p.y + CAP_R, this.p.z);
    seg.end.set(this.p.x, this.p.y + CAP_H - CAP_R, this.p.z);
    tbox.makeEmpty(); tbox.expandByPoint(seg.start); tbox.expandByPoint(seg.end);
    tbox.min.addScalar(-CAP_R); tbox.max.addScalar(CAP_R);
    geo.boundsTree.shapecast({
      intersectsBounds: (box) => box.intersectsBox(tbox),
      intersectsTriangle: (tri) => {
        const d = tri.closestPointToSegment(seg, tp, cp);
        if (d < CAP_R) {
          const depth = CAP_R - d;
          const dir = cp.sub(tp).normalize();
          seg.start.addScaledVector(dir, depth);
          seg.end.addScaledVector(dir, depth);
        }
      },
    });
    const nx = seg.start.x, ny = seg.start.y - CAP_R, nz = seg.start.z;
    v3.set(nx - this.p.x, ny - this.p.y, nz - this.p.z);
    this.onGround = v3.y > Math.abs(dt * this.v.y * 0.25) && v3.y > 1e-5;
    const off = Math.max(0, v3.length() - 1e-5);
    v3.normalize().multiplyScalar(off);
    this.p.add(v3);
    if (this.onGround) this.v.y = Math.max(0, this.v.y);
    else { v3.normalize(); this.v.addScaledVector(v3, -v3.dot(this.v)); }
  }

  updateWorld(dt, t, input, ship, world, wx, wz, events) {
    const dfl = world.dungeonFloor?.(this.p);
    const h = dfl != null ? -999 : waterHeight(this.p.x, this.p.z, t);
    const gnd = dfl ?? world.groundHeight(this.p.x, this.p.z);
    const landY = dfl != null || gnd > h - 1.0 ? gnd : -Infinity;
    const wasWater = this.inWater;
    this.inWater = landY === -Infinity && this.p.y < h - 0.6;
    const px0 = this.p.x, pz0 = this.p.z;
    if (this.inWater) {
      const sw = 2.4 * (this.held === 'loot' ? Math.max(0.55, this.carry) : 1);
      this.v.x = damp(this.v.x, wx / 3.1 * sw, 3, dt);
      this.v.z = damp(this.v.z, wz / 3.1 * sw, 3, dt);
      const ty = h - 1.12 + (input.jump ? 0.25 : 0);
      this.v.y = damp(this.v.y, (ty - this.p.y) * 4, 6, dt);
      this.onGround = false;
      if (!wasWater && this.v.y < -2) events.push({ type: 'splash', pos: this.p.clone(), size: 1.4 });
    } else if (this.dash && this.dash.t > 0) {
      // atılma / hamle: girdiyi geçersiz kılan kısa hız patlaması
      this.v.x = this.dash.vx; this.v.z = this.dash.vz; this.dash.t -= dt;
      this.v.y -= 15 * dt;
    } else {
      const ctl = this.onGround ? 12 : 2.5;
      this.v.x = damp(this.v.x, wx, ctl, dt);
      this.v.z = damp(this.v.z, wz, ctl, dt);
      this.v.y -= 15 * dt;
      if (input.jumpPressed && this.onGround) { this.v.y = 4.6; this.onGround = false; }
    }
    this.p.addScaledVector(this.v, dt);
    if (landY !== -Infinity && this.p.y <= landY) { this.p.y = landY; this.v.y = Math.max(0, this.v.y); this.onGround = true; }
    else if (!this.inWater) this.onGround = false;
    // zindan duvarları
    if (dfl != null) { world.dungeonConstrain?.(this.p, px0, pz0); this.nearHull = false; return; }
    // pervane gibi engeller
    for (const c of world.propColliders) {
      const dx = this.p.x - c.x, dz = this.p.z - c.z, d = Math.hypot(dx, dz), m = c.r + CAP_R;
      if (d < m && d > 1e-4) { this.p.x += (dx / d) * (m - d); this.p.z += (dz / d) * (m - d); }
    }
    // gövdeye çarpma
    const lp = ship.root.worldToLocal(v4.copy(this.p));
    const hw = 2.45 * K;
    if (lp.y < 2.3 && lp.y > -4.6 && lp.x > -8.8 * K && lp.x < 5.9 * K && Math.abs(lp.z) < hw) {
      lp.z = Math.sign(lp.z || 1) * hw;
      this.p.copy(ship.root.localToWorld(lp));
    }
    this.nearHull = lp.y > -4.6 && lp.y < 2.8 && lp.x > -8 * K && lp.x < 5.6 * K && Math.abs(lp.z) < hw + 1.8;
  }

  climbAboard(ship) {
    const lp = ship.root.worldToLocal(this.p.clone());
    const local = new THREE.Vector3(Math.max(0.4 * K, Math.min(3.0 * K, lp.x)), SHIP.mainDeckY + 0.05, Math.sign(lp.z || 1) * 1.45 * K);
    this.inWater = false;
    this.toShip(ship, local);
  }

  // ---- kamera ----
  cameraPose(ship, camera, t) {
    if (this.wideHelm()) {
      const f = ship.forward(new THREE.Vector3());
      const a = ship.yaw + this.helmYaw;
      const back = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      const c = ship.root.position.clone().add(new THREE.Vector3(0, 5, 0));
      const d = this.helmDist, p = this.helmPitch;
      const want = c.clone().addScaledVector(back, d * Math.cos(p)).add(new THREE.Vector3(0, d * Math.sin(p), 0));
      const wh = waterHeight(want.x, want.z, t) + 2;
      if (want.y < wh) want.y = wh;
      if (!this.helmPos) this.helmPos = want.clone();
      this.helmPos.lerp(want, 0.12);
      camera.position.copy(this.helmPos);
      camera.lookAt(c.clone().addScaledVector(f, 10));
      return;
    }
    this.helmPos = null;
    const g = this.onGround || this.groundT > 0;
    const bobY = (g && this.moving) ? Math.sin(this.bob * Math.PI) * 0.035 : 0;
    const bobX = (g && this.moving) ? Math.sin(this.bob * Math.PI * 0.5) * 0.025 : 0;
    const eye = v3.set(bobX, EYE + bobY, 0);
    if (this.inWater) eye.y = 1.12 + 0.28;
    q1.setFromEuler(e1.set(this.pitch, this.yaw, 0, 'YXZ'));
    if (this.mode === 'ship') {
      const local = eye.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.p);
      camera.position.copy(ship.root.localToWorld(local));
      // geminin eğimini kısmen yansıt
      const tilt = q2.setFromEuler(e1.set(ship.roll * 0.45, 0, ship.pitch * 0.45, 'YZX'));
      const yawQ = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ship.yaw);
      camera.quaternion.copy(yawQ).multiply(tilt).multiply(q1);
    } else {
      camera.position.copy(this.p).add(eye.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw));
      camera.quaternion.copy(q1);
    }
    if (this.camRoll) camera.rotateZ(this.camRoll);
    if (this.emote) {
      // emote: karakteri önden gösteren yörünge kamera
      const head = this.p.clone().add(new THREE.Vector3(0, 1.1, 0));
      const front = new THREE.Vector3(-Math.sin(this.yaw + 0.5), 0, -Math.cos(this.yaw + 0.5));
      const k = Math.min(1, this.emote.t * 3);
      const pos = head.clone().addScaledVector(front, 1.2 + 2.2 * k).add(new THREE.Vector3(0, 0.35 * k, 0));
      if (this.mode === 'ship') { camera.position.copy(ship.root.localToWorld(pos)); camera.lookAt(ship.root.localToWorld(head)); }
      else { camera.position.copy(pos); camera.lookAt(head); }
      return;
    }
    if (this.thirdPerson) {
      const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(back, 4.2).y += 0.6;
    }
  }

  // ---- eller ----
  // world -> kamera uzayı
  toCam(camera, wp, out = new THREE.Vector3()) { return out.copy(wp).applyMatrix4(camera.matrixWorldInverse); }

  updateHands(dt, t, camera, ship) {
    const A = this.activity; A.t += dt;
    const H = this.hands;
    const walk = this.moving && this.onGround ? Math.sin(this.bob * Math.PI) : 0;
    let L = H.Lt, R = H.Rt, item = null, ipos = null, irot = null;
    let lw = 1, rw = 1, k = 14;
    const it = this.items;
    switch (A.kind) {
      case 'wheel': {
        const ang = ship.wheel * 2.6;
        const hp = (a) => ship.root.localToWorld(new THREE.Vector3(SHIP.wheelCenter.x + 0.02, SHIP.wheelCenter.y + Math.sin(a) * SHIP.wheelR, Math.cos(a) * SHIP.wheelR));
        this.toCam(camera, hp(Math.PI * 0.72 - ang), L);
        this.toCam(camera, hp(Math.PI * 0.28 - ang), R);
        k = 30;
        break;
      }
      case 'rope': {
        const ph = A.t * 4.2;
        L.set(-0.07, -0.08 - (Math.sin(ph) * 0.5 + 0.5) * 0.32, -0.42);
        R.set(0.07, -0.08 - (Math.sin(ph + Math.PI) * 0.5 + 0.5) * 0.32, -0.44);
        k = 18;
        break;
      }
      case 'capstan': {
        const ph = A.t * 3;
        L.set(-0.16 + Math.cos(ph) * 0.05, -0.3 + Math.sin(ph) * 0.04, -0.42);
        R.set(0.16 + Math.cos(ph) * 0.05, -0.3 + Math.sin(ph) * 0.04, -0.42);
        break;
      }
      case 'dig': {
        const ph = A.t * 5;
        const s1 = Math.sin(ph), s2 = Math.sin(ph + Math.PI);
        L.set(-0.12, -0.5 - (s1 * 0.5 + 0.5) * 0.2, -0.45 + s1 * 0.05);
        R.set(0.12, -0.5 - (s2 * 0.5 + 0.5) * 0.2, -0.45 + s2 * 0.05);
        k = 18;
        break;
      }
      case 'swim': {
        const ph = A.t * 2.4;
        const s = Math.sin(ph), c = Math.cos(ph);
        L.set(-0.12 - (c * 0.5 + 0.5) * 0.22, -0.32 + s * 0.04, -0.45 + (s * 0.5 + 0.5) * 0.15);
        R.set(0.12 + (c * 0.5 + 0.5) * 0.22, -0.32 + s * 0.04, -0.45 + (s * 0.5 + 0.5) * 0.15);
        k = 10;
        break;
      }
      default: {
        const ov = !this.held && this.handOverride && this.handOverride(dt, L, R, walk);
        if (ov) { k = ov.k; break; }
        if (this.held === 'loot' && it.loot) {
          // ganimet: iki elle önde, yürürken sallanır
          item = it.loot;
          const d = item.userData.vm;
          const y = d.p[1] + walk * 0.02 + Math.sin(this.bob * Math.PI) * 0.008;
          ipos = new THREE.Vector3(d.p[0], y, d.p[2]); irot = new THREE.Euler(0.1, d.ry || 0, walk * 0.03);
          const w = d.w || 0.2;
          if (d.oneHand) { L.set(-0.27, -0.62 + walk * 0.04, -0.28); R.set(d.p[0] + 0.02, y - 0.02, d.p[2] + 0.06); }
          else { L.set(d.p[0] - w, y + (d.hy || 0.1), d.p[2] + 0.05); R.set(d.p[0] + w, y + (d.hy || 0.1), d.p[2] + 0.05); }
          k = 16;
        } else if (this.held === 'bucket') {
          item = it.bucket;
          let y = -0.4 + walk * 0.015, z = -0.6, rx = 0;
          if (A.kind === 'scoop') { const p = Math.sin(Math.min(1, A.t / 0.7) * Math.PI); y -= p * 0.35; z -= p * 0.12; rx = p * 0.6; }
          if (A.kind === 'throw') { const p = Math.min(1, A.t / 0.45); const s = Math.sin(p * Math.PI); y += s * 0.25; z -= s * 0.25; rx = -p * 2.2 * (1 - p * 0.6); }
          ipos = new THREE.Vector3(0.02, y, z); irot = new THREE.Euler(rx, 0, 0);
          L.set(-0.16, y + 0.2, z + 0.03); R.set(0.16, y + 0.2, z + 0.03);
          L.applyEuler(new THREE.Euler(rx * 0.5, 0, 0)); R.applyEuler(new THREE.Euler(rx * 0.5, 0, 0));
        } else if (this.held === 'plank') {
          item = it.plank;
          let y = -0.33 + walk * 0.015, z = -0.55;
          let rh = 0;
          if (A.kind === 'hammer') { y -= 0.12; z -= 0.08; rh = Math.abs(Math.sin(A.t * 11)); }
          ipos = new THREE.Vector3(-0.04, y, z); irot = new THREE.Euler(0.2, 0.3, 0);
          L.set(-0.22, y + 0.02, z + 0.05);
          R.set(0.2, y + 0.06 + rh * 0.16, z + 0.08 - rh * 0.05);
        } else if (this.tool === 'rum' && it.rum) {
          // rom şişesi: sağ elde; içerken ağza kalkar
          item = it.rum;
          const d = A.kind === 'drink' ? Math.sin(Math.min(1, A.t / 0.9) * Math.PI) : 0;
          const y = -0.3 + walk * 0.012 + d * 0.22;
          ipos = new THREE.Vector3(0.16 - d * 0.12, y, -0.42 + d * 0.22); irot = new THREE.Euler(-d * 1.9, 0, 0.15);
          L.set(-0.27, -0.62 + walk * 0.04, -0.28); R.set(0.17 - d * 0.12, y - 0.08, -0.38 + d * 0.2);
          k = 16;
        } else if (this.tool === 'map' && it.map) {
          // harita: iki elle önde, hafif eğik
          item = it.map;
          const y = -0.15 + walk * 0.012;
          ipos = new THREE.Vector3(0, y, -0.48); irot = new THREE.Euler(-0.3, 0, walk * 0.02);
          L.set(-0.22, y - 0.15, -0.45); R.set(0.22, y - 0.15, -0.45);
          k = 14;
        } else if (this.tool === 'compass' && it.compass) {
          // pusula: sağ elde, avuç içinde yukarı bakar
          item = it.compass;
          const y = -0.1 + walk * 0.012;
          ipos = new THREE.Vector3(0.02, y, -0.36); irot = new THREE.Euler(1.05, 0, 0);
          L.set(-0.27, -0.62 + walk * 0.04, -0.28); R.set(0.2, y - 0.2, -0.3);
          k = 14;
        } else {
          // boş eller: aşağıda, yürürken sallanır
          L.set(-0.27, -0.62 + walk * 0.04, -0.28 - walk * 0.05);
          R.set(0.27, -0.62 - walk * 0.04, -0.28 + walk * 0.05);
          if (A.kind === 'grab') { const p = Math.sin(Math.min(1, A.t / 0.35) * Math.PI); R.set(0.14, -0.3 - (1 - p) * 0.3, -0.5); }
        }
      }
    }
    // yumuşak takip
    const a = 1 - Math.exp(-k * dt);
    H.L.lerp(L, a); H.R.lerp(R, a);
    for (const key in it) it[key].visible = it[key] === item && !this.external();
    if (item && ipos) {
      item.position.lerp(ipos, a);
      item.rotation.set(irot.x, irot.y, irot.z);
      if (item.userData.water) item.userData.water.visible = this.bucketFull;
    }
    // IK
    this.vmMixer.update(dt);
    for (const b of this.hideBones) b.scale.setScalar(0.001); // animasyon ölçeği ezmesin
    this.vmRoot.updateMatrixWorld(true);
    for (const s of ['L', 'R']) {
      const b = this.bones[s];
      const sh = this.shoulder[s];
      const pole = new THREE.Vector3(sh.x + (s === 'L' ? -0.5 : 0.5), sh.y - 0.6, sh.z + 0.25);
      solveTwoBone(b.upper, b.lower, b.end, H[s], pole, s === 'L' ? lw : rw);
    }
    if (this.afterIK) { this.vmRoot.updateMatrixWorld(true); this.afterIK(); }
    this.vmRoot.visible = !this.external();
    const fp = !this.external();
    for (const m of this.bodyMats) m.o.material = fp ? m.ghost : m.real;
  }
}
