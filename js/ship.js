// Gemi: mesh adalarına ayırma, seyir/yüzerlik fiziği, su basması, delikler
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { waterHeight } from './ocean.js';

// --- Tek mesh'i bağlı geometri adalarına böl ---
function findIslands(geo) {
  const pos = geo.attributes.position, idx = geo.index.array, n = pos.count;
  const weld = new Int32Array(n), keys = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    let id = keys.get(k);
    if (id === undefined) { id = keys.size; keys.set(k, id); }
    weld[i] = id;
  }
  const par = new Int32Array(keys.size).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(weld[idx[t]]), b = find(weld[idx[t + 1]]), c = find(weld[idx[t + 2]]);
    par[b] = a; par[find(c)] = a;
  }
  const islands = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(weld[idx[t]]);
    let isl = islands.get(r);
    if (!isl) { isl = { tris: [], box: new THREE.Box3() }; islands.set(r, isl); }
    isl.tris.push(idx[t], idx[t + 1], idx[t + 2]);
    for (let k = 0; k < 3; k++) isl.box.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, idx[t + k]));
  }
  return [...islands.values()];
}

function classify(isl) {
  const b = isl.box, c = b.getCenter(new THREE.Vector3()), e = b.getSize(new THREE.Vector3());
  if (b.min.x >= 3.6 && b.max.x <= 3.8 && c.y > 2.1 && c.y < 3.1 && Math.abs(c.z) < 0.5) return 'wheel';
  if (b.min.y > 3.1 && b.max.y < 7.7 && e.y > 2 && e.z > 3 && c.x > 0.8 && c.x < 2.0) return 'sailMain';
  if (b.min.y > 3.1 && e.y > 1.5 && e.z > 2.5 && c.x > -3.8 && c.x < -2.9) return 'sailFore';
  if (e.x < 0.06 && e.z > 0.8 && e.y > 0.3 && b.min.y > 6.5) return c.x > 0 ? 'flagMain' : 'flagFore';
  if (c.x > -3.6 && c.x < -2.4 && b.max.y < 0.35 && e.y > 1) return c.z < 0 ? 'anchorA' : 'anchorB';
  return 'static';
}

// Gemi büyütme: gövde boy/en K kat, güverte bandı (küpeşte) insan boyunda kalır,
// direk ve yelkenler yukarı doğru uzar, küçük güverte eşyaları kendi boyunu korur.
export const K = 2.2;
export const TRIM_MAX = THREE.MathUtils.degToRad(50);
const D = THREE.MathUtils.degToRad;
// Yelken modeli (kare yelkenli gemi):
// rüzgâra karşı ±30° ölü bölge, 45–70° orsa, 70–110° apaz (en hızlı), sonrası pupa.
// En iyi yelken açısı rüzgâr açısına göre değişir: orsada serenler sonuna kadar döner, pupada düz durur.
export function sailModel(yaw, f, wind, trim) {
  // θ: rüzgârın geldiği yönle pruva arasındaki açı (0 = tam karşıdan)
  const theta = Math.acos(Math.max(-1, Math.min(1, -(f.x * wind.dir.x + f.z * wind.dir.z))));
  const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  let pol;
  if (theta < D(30)) pol = 0.04;
  else if (theta < D(45)) pol = lerp(0.04, 0.55, (theta - D(30)) / D(15));
  else if (theta < D(70)) pol = lerp(0.55, 0.85, (theta - D(45)) / D(25));
  else if (theta < D(110)) pol = lerp(0.85, 1.0, (theta - D(70)) / D(40));
  else pol = lerp(1.0, 0.9, (theta - D(110)) / D(70));
  // rüzgârın gemiye göre estiği yan (gemi-lokal +z = iskele)
  const side = Math.sin(yaw) * wind.dir.x + Math.cos(yaw) * wind.dir.z;
  const optMag = Math.min(TRIM_MAX, (Math.PI - theta) * 0.4);
  const opt = (side >= 0 ? 1 : -1) * optMag / TRIM_MAX; // -1..1 biriminde ideal açı
  const diff = (trim - opt) * TRIM_MAX;
  const trimEff = 0.3 + 0.7 * Math.max(0, Math.cos(diff * 1.5));
  const deg = theta * 180 / Math.PI;
  const zone = deg < 30 ? 'dead' : deg < 70 ? 'orsa' : deg < 110 ? 'apaz' : deg < 150 ? 'genis' : 'pupa';
  return { theta, pol, opt, trimEff, zone };
}
export const mapY = (y) => (y < 1 ? 1 + (y - 1) * 2.0 : (y <= 2.6 ? y : 2.6 + (y - 2.6) * 2.3));
const syAt = (y) => (y < 1 ? 2.0 : (y <= 2.6 ? 1 : 2.3));
export const mapP = (x, y, z) => new THREE.Vector3(x * K, mapY(y), z * K);

// Gemi-lokal önemli noktalar (pruva -x yönünde). Orijinal model ölçüleri mapP ile dönüştürülür.
export const SHIP = {
  mainDeckY: 1.0, foreDeckY: 1.5, quarterDeckY: 1.93,
  wheelCenter: mapP(3.705, 2.575, 0), wheelR: 0.27,
  helm: mapP(3.705, 1.95, 0).add(new THREE.Vector3(0.55, 0, 0)),
  mainMast: mapP(1.82, 1.0, 0), foreMast: mapP(-3.04, 1.5, 0),
  capstan: mapP(-5.2, 1.5, 0),
  bucketSpot: mapP(-1.45, 1.0, 1.6),
  plankSpot: mapP(1.0, 1.0, 1.55),
  spawn: mapP(1.0, 1.02, -0.9),
  floodRect: { x0: -1.72 * K, x1: 3.37 * K, z: 1.93 * K },
  len: [-9.5 * K, 5.9 * K], halfW: 2.3 * K,
};

export class Ship {
  constructor(gltfScene) {
    this.root = new THREE.Group();
    let src;
    gltfScene.traverse((o) => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry;
    const mat = src.material;
    mat.roughness = 0.85; mat.metalness = 0;
    const islands = findIslands(geo);
    for (const isl of islands) isl.kind = classify(isl);
    // yatay serenler: yelkenle birlikte döner
    for (const isl of islands) {
      const b = isl.box, e = b.getSize(new THREE.Vector3());
      if (isl.kind === 'static' && b.min.y > 1.5 && e.z > 2.5 && e.x < 0.7 && e.y < 0.7) isl.kind = b.min.x > 0 ? 'yardMain' : 'yardFore';
    }
    this.warp(geo, islands);
    // gemideki eski toplar gizlenir: yerlerine döndürülebilir toplar gelir (naval.js)
    for (const c of this.propClusters) if (c.members.length === 27 && Math.abs(c.center.z) > 3) for (const m of c.members) m.kind = 'cannonOld';
    const groups = {};
    for (const isl of islands) {
      const k = isl.kind;
      (groups[k] ||= { tris: [], box: new THREE.Box3() });
      groups[k].tris.push(...isl.tris);
      groups[k].box.union(isl.box);
    }
    this.parts = {};
    const makePart = (key, pivot) => {
      const g = groups[key];
      if (!g) return null;
      const pg = new THREE.BufferGeometry();
      for (const name in geo.attributes) pg.setAttribute(name, geo.attributes[name]);
      pg.setIndex(g.tris);
      pg.computeBoundingSphere();
      const mesh = new THREE.Mesh(pg, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const holder = new THREE.Group();
      const pv = pivot ? pivot(g.box) : new THREE.Vector3();
      holder.position.copy(pv);
      mesh.position.copy(pv).negate();
      holder.add(mesh);
      this.root.add(holder);
      holder.userData.box = g.box;
      this.parts[key] = holder;
      return holder;
    };
    // dümen merkezi: dönüştürülmüş çark parçalarının kutusundan
    if (groups.wheel) {
      const c = groups.wheel.box.getCenter(new THREE.Vector3());
      SHIP.wheelCenter.set(c.x, c.y, 0);
      SHIP.helm.set(c.x + 0.55, SHIP.quarterDeckY + 0.02, 0);
    }
    makePart('static');
    const top = (b) => new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, 0);
    // yelkenler ve serenler direk ekseni etrafında döner
    const mastX = {};
    for (const k of ['Main', 'Fore']) { const g = groups['yard' + k]; if (g) mastX[k] = (g.box.min.x + g.box.max.x) / 2; }
    const onMast = (k) => (b) => new THREE.Vector3(mastX[k] ?? (b.min.x + b.max.x) / 2, b.max.y, 0);
    makePart('sailMain', onMast('Main'));
    makePart('sailFore', onMast('Fore'));
    makePart('yardMain', (b) => new THREE.Vector3(mastX.Main ?? 0, 0, 0));
    makePart('yardFore', (b) => new THREE.Vector3(mastX.Fore ?? 0, 0, 0));
    makePart('wheel', () => SHIP.wheelCenter.clone());
    makePart('flagMain', (b) => new THREE.Vector3(b.max.x, b.max.y, b.max.z));
    makePart('flagFore', (b) => new THREE.Vector3(b.max.x, b.max.y, b.max.z));
    makePart('anchorA'); makePart('anchorB');

    // Çarpışma geometrisi (yelkenler, bayraklar, çapalar ve yüksek parçalar hariç)
    const colTris = [];
    const pos = geo.attributes.position;
    for (const isl of islands) {
      const k = isl.kind;
      if (k !== 'static' && k !== 'wheel' && k !== 'cannonOld') continue;
      if (isl.origMinY > 3.0) continue;
      if (isl.flatDetail) continue; // ızgara vb. ince detaylar takılmasın
      colTris.push(...isl.tris);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', pos);
    cg.setIndex(colTris);
    cg.boundsTree = new MeshBVH(cg);
    this.collider = cg;

    // Su basmış güverte (dünyada düz kalır)
    const fr = SHIP.floodRect;
    this.floodMat = new THREE.MeshStandardMaterial({ color: '#2a9fb5', transparent: true, opacity: 0.78, roughness: 0.15, metalness: 0.1 });
    const fgeo = new THREE.PlaneGeometry(fr.x1 - fr.x0, fr.z * 2, 12, 8);
    fgeo.rotateX(-Math.PI / 2);
    this.floodMesh = new THREE.Mesh(fgeo, this.floodMat);
    this.floodMesh.position.set((fr.x0 + fr.x1) / 2, 1, 0);
    this.floodMesh.visible = false;
    this.root.add(this.floodMesh);

    this.holeGroup = new THREE.Group();
    this.root.add(this.holeGroup);
    this.holeTex = makeHoleTexture();
    this.reset(new THREE.Vector3(30, 0, -4), 0);
  }

  // Orijinal tek mesh'i büyütülmüş gemiye çevir (yerinde)
  warp(geo, islands) {
    const pos = geo.attributes.position, nrm = geo.attributes.normal;
    // küçük adaları birbirine değiyorsa kümele (top + kundak + tekerlek gibi)
    const small = islands.filter((i) => Math.max(...i.box.getSize(new THREE.Vector3()).toArray()) < 1.6);
    const par = new Map(small.map((i) => [i, i]));
    const find = (x) => { while (par.get(x) !== x) x = par.get(x); return x; };
    const ex = small.map((i) => i.box.clone().expandByScalar(0.012));
    for (let a = 0; a < small.length; a++) for (let b = a + 1; b < small.length; b++) {
      if (ex[a].intersectsBox(ex[b])) { const ra = find(small[a]), rb = find(small[b]); if (ra !== rb) par.set(rb, ra); }
    }
    const clusters = new Map();
    for (const i of small) { const r = find(i); if (!clusters.has(r)) clusters.set(r, { members: [], box: new THREE.Box3() }); const c = clusters.get(r); c.members.push(i); c.box.union(i.box); }
    const propOf = new Map();
    for (const c of clusters.values()) {
      const e = c.box.getSize(new THREE.Vector3());
      if (Math.max(e.x, e.y, e.z) > 2.4) continue; // uzun zincir: yapı gibi davran
      const ctr = c.box.getCenter(new THREE.Vector3());
      c.center = ctr; c.newCenter = mapP(ctr.x, ctr.y, ctr.z); c.s = ctr.y > 3 ? 2.0 : (ctr.y < 0.6 ? 1.6 : 1.0);
      c.flat = e.y < 0.15;
      for (const m of c.members) propOf.set(m, c);
    }
    this.propClusters = [...clusters.values()].filter((c) => c.newCenter).map((c) => ({ center: c.newCenter.clone(), size: c.box.getSize(new THREE.Vector3()).multiplyScalar(c.s), members: c.members, s: c.s }));
    const done = new Uint8Array(pos.count);
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (const isl of islands) {
      isl.origMinY = isl.box.min.y;
      const c = propOf.get(isl);
      isl.flatDetail = !!(c && c.flat);
      for (const vi of isl.tris) {
        if (done[vi]) continue; done[vi] = 1;
        v.fromBufferAttribute(pos, vi);
        if (c) {
          v.sub(c.center).multiplyScalar(c.s).add(c.newCenter);
        } else {
          const sy = syAt(v.y);
          if (nrm) { n.fromBufferAttribute(nrm, vi); n.set(n.x / K, n.y / sy, n.z / K).normalize(); nrm.setXYZ(vi, n.x, n.y, n.z); }
          v.set(v.x * K, mapY(v.y), v.z * K);
        }
        pos.setXYZ(vi, v.x, v.y, v.z);
      }
    }
    pos.needsUpdate = true; if (nrm) nrm.needsUpdate = true;
    for (const isl of islands) {
      isl.box.makeEmpty();
      for (const vi of isl.tris) isl.box.expandByPoint(v.fromBufferAttribute(pos, vi));
    }
    geo.computeBoundingSphere();
  }

  reset(pos, yaw) {
    this.pos = pos.clone(); this.yaw = yaw;
    this.speed = 0; this.yawRate = 0; this.wheel = 0;
    this.heave = 0; this.heaveV = 0; this.pitch = 0; this.pitchV = 0; this.roll = 0; this.rollV = 0;
    this.sails = { main: 0, fore: 0 };
    this.trim = 0; // yelken açısı: -1 sancak … +1 iskele (±50°)
    this.anchorDown = true; this.anchorLift = 0;
    this.flood = 0; this.sinking = 0;
    for (const h of this.holes || []) this.holeGroup.remove(h.obj);
    this.holes = [];
    this.hitCooldown = 0;
    this.lastImpact = 0;
    this.velocity = new THREE.Vector3();
    this.place(0);
  }

  forward(out = new THREE.Vector3()) { return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }

  addHole(local, force = false) {
    if (!force && this.holes.filter((h) => !h.fixed).length >= 6) return null;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshStandardMaterial({ map: this.holeTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.random() * 6;
    m.position.copy(local).setY(local.y + 0.025);
    this.holeGroup.add(m);
    const h = { local: local.clone(), fixed: false, obj: m, repair: 0 };
    this.holes.push(h);
    return h;
  }
  // Ana güvertede üstü boş, sağlam bir nokta (yukarıdan ışın atar)
  freeDeckPoint(x, z, clear = 0.45) {
    const ray = new THREE.Ray();
    for (const [dx, dz] of [[0, 0], [clear, 0], [-clear, 0], [0, clear], [0, -clear]]) {
      ray.set(new THREE.Vector3(x + dx, 6, z + dz), new THREE.Vector3(0, -1, 0));
      const hit = this.collider.boundsTree.raycastFirst(ray, THREE.DoubleSide);
      if (!hit || Math.abs(hit.point.y - SHIP.mainDeckY) > 0.08) return false;
    }
    return true;
  }
  randomDeckPoint() {
    const fr = SHIP.floodRect;
    for (let i = 0; i < 80; i++) {
      const x = fr.x0 + 0.6 + Math.random() * (fr.x1 - fr.x0 - 1.2), z = (Math.random() * 2 - 1) * (fr.z - 0.8);
      if (this.holes.some((h) => !h.fixed && Math.hypot(h.local.x - x, h.local.z - z) < 1.2)) continue;
      if (!this.freeDeckPoint(x, z)) continue;
      return new THREE.Vector3(x, SHIP.mainDeckY, z);
    }
    return new THREE.Vector3(SHIP.spawn.x, SHIP.mainDeckY, SHIP.spawn.z + 1);
  }
  fixHole(h) {
    h.fixed = true;
    h.obj.material.map = null;
    h.obj.geometry.dispose();
    // iki tahtalık yama
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.9 });
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.04, 0.2), wood);
      b.position.set(0, 0.02, (i - 0.5) * 0.24); b.rotation.y = (i - 0.5) * 0.25;
      b.castShadow = true;
      g.add(b);
    }
    g.position.copy(h.local).setY(h.local.y + 0.01);
    this.holeGroup.remove(h.obj);
    this.holeGroup.add(g);
    h.obj = g;
  }
  openHoles() { return this.holes.filter((h) => !h.fixed); }
  // host'tan gelen delik listesi [[x, z, yamalı], ...]
  syncHoles(list) {
    const sig = list.map((h) => h.join(',')).join(';');
    if (sig === this._holeSig) return;
    this._holeSig = sig;
    for (const h of this.holes) this.holeGroup.remove(h.obj);
    this.holes = [];
    for (const [x, z, fixed] of list) {
      const h = this.addHole(new THREE.Vector3(x, SHIP.mainDeckY, z), true);
      if (h && fixed) this.fixHole(h);
    }
  }

  update(dt, t, wind, world, events) {
    // Yelkenler ve rüzgar
    const sailPow = this.sails.main * 0.65 + this.sails.fore * 0.35;
    const f = this.forward(_f);
    const wdot = f.x * wind.dir.x + f.z * wind.dir.z;
    const sail = this.sailInfo = sailModel(this.yaw, f, wind, this.trim);
    const eff = sail.pol * sail.trimEff;
    let target = 13 * sailPow * eff * wind.strength * (1 - 0.6 * this.flood) * (1 + 0.08 * (this.upg?.sail || 0));
    if (this.anchorDown) target = 0;
    const accel = this.anchorDown ? 1.6 : (target > this.speed ? 0.22 : 0.35);
    this.speed += (target - this.speed) * Math.min(1, accel * dt);
    if (this.sinking) this.speed *= Math.exp(-dt);
    // Dümen
    const steer = Math.min(1.3, 0.25 + Math.abs(this.speed) / 6);
    const yawTarget = -this.wheel * 0.3 * steer * (this.anchorDown ? 0.15 : 1);
    this.yawRate += (yawTarget - this.yawRate) * Math.min(1, 1.2 * dt);
    this.yaw += this.yawRate * dt;
    const prev = this.pos.clone();
    this.pos.addScaledVector(f, this.speed * dt);

    // Kaya / ada çarpışması
    this.hitCooldown -= dt;
    const circles = [-6.4, -3.6, -0.8, 2.0, 4.8].map((x) => x * K);
    for (const c of world.shipColliders) {
      for (const lx of circles) {
        // yerel x -> dünya: x * (-forward)
        const wx = this.pos.x - f.x * lx, wz = this.pos.z - f.z * lx;
        const dx = wx - c.x, dz = wz - c.z, d = Math.hypot(dx, dz), min = c.r + 2.0 * K;
        if (d < min && d > 0.001) {
          const push = min - d;
          this.pos.x += (dx / d) * push; this.pos.z += (dz / d) * push;
          const impact = Math.abs(this.speed);
          if (impact > 1.2 && this.hitCooldown <= 0 && this.authority !== false) {
            this.hitCooldown = 1.2;
            const n = Math.min(3, 1 + Math.floor(impact / 2.5));
            for (let i = 0; i < n; i++) this.addHole(this.randomDeckPoint());
            events.push({ type: 'crash', power: impact, pos: new THREE.Vector3(wx, 0, wz) });
          }
          this.speed *= -0.25;
        }
      }
    }
    this.velocity.subVectors(this.pos, prev).divideScalar(Math.max(dt, 1e-4));

    // Su basması
    const open = this.openHoles().length;
    this.flood = Math.min(1, this.flood + open * 0.0055 * dt * (1 - 0.2 * (this.upg?.hull || 0)));
    if (this.flood >= 1 && !this.sinking) { this.sinking = 0.001; events.push({ type: 'sinking' }); }
    if (this.sinking) this.sinking += dt;

    // Çapa görseli
    const lift = this.anchorDown ? 1 : 0;
    this.anchorLift += (lift - this.anchorLift) * Math.min(1, dt * 1.5);
    for (const k of ['anchorA', 'anchorB']) if (this.parts[k]) this.parts[k].position.y = -5 * this.anchorLift;

    // Yelken görseli: toplanınca yukarı sarılır, rüzgarla şişer
    const billow = 0.75 + 0.45 * eff * wind.strength;
    const yardRot = this.trim * TRIM_MAX;
    for (const k of ['sailMain', 'sailFore', 'yardMain', 'yardFore']) if (this.parts[k]) this.parts[k].rotation.y = yardRot;
    for (const [k, a] of [['sailMain', this.sails.main], ['sailFore', this.sails.fore]]) {
      const p = this.parts[k]; if (!p) continue;
      p.scale.y = 0.07 + 0.93 * a;
      p.scale.x = 0.5 + (billow - 0.5) * a + Math.sin(t * 3.1 + (k === 'sailMain' ? 0 : 1.7)) * 0.03 * a;
    }
    for (const k of ['flagMain', 'flagFore']) {
      const p = this.parts[k]; if (!p) continue;
      const rel = Math.atan2(wind.dir.z, wind.dir.x) - Math.atan2(f.z, f.x);
      p.rotation.y = Math.sin(rel) * 0.6 + Math.sin(t * 7 + (k === 'flagMain' ? 0 : 2)) * 0.15;
    }
    if (this.parts.wheel) this.parts.wheel.rotation.x = this.wheel * 2.6;

    this.place(dt, t);
  }

  place(dt, t = 0) {
    const f = this.forward(_f);
    const r = _r.set(-f.z, 0, f.x); // gemi-lokal +z'nin dünya karşılığı
    const sample = (lx, lz) => waterHeight(this.pos.x - f.x * lx + r.x * lz, this.pos.z - f.z * lx + r.z * lz, t);
    const hb = sample(-6 * K, 0), hs = sample(4.5 * K, 0), hp = sample(0, -2.2 * K), hst = sample(0, 2.2 * K), hc = sample(0, 0);
    const mean = (hb + hs + hp + hst + hc * 2) / 6;
    const sinkOffset = this.flood * 2.0 + this.sinking * this.sinking * 1.4;
    const heaveT = mean + 1.7 - sinkOffset;
    const pitchT = -Math.atan2(hb - hs, 10.5 * K) + this.sinking * 0.05;
    const rollT = -Math.atan2(hst - hp, 4.4 * K) * 0.9 + this.yawRate * this.speed * 0.05 + this.flood * 0.03;
    if (dt === 0) { this.heave = heaveT; this.pitch = pitchT; this.roll = rollT; }
    else {
      const spring = (v, vel, tgt, k, c) => { vel += ((tgt - v) * k - vel * c) * dt; return [v + vel * dt, vel]; };
      [this.heave, this.heaveV] = spring(this.heave, this.heaveV, heaveT, 9, 4.5);
      [this.pitch, this.pitchV] = spring(this.pitch, this.pitchV, pitchT, 7, 3.5);
      [this.roll, this.rollV] = spring(this.roll, this.rollV, rollT, 6, 2.6);
    }
    this.root.position.set(this.pos.x, this.heave, this.pos.z);
    this.root.rotation.set(this.roll, this.yaw, this.pitch, 'YZX');
    this.root.updateMatrixWorld(true);
    // su basmış güverte: dünyada yatay
    this.floodMesh.visible = this.flood > 0.01;
    if (this.floodMesh.visible) {
      this.floodMesh.position.y = SHIP.mainDeckY + 0.03 + this.flood * 0.6;
      _q.setFromEuler(_e.set(this.roll, 0, this.pitch, 'YZX')).invert();
      this.floodMesh.quaternion.copy(_q);
    }
  }
  // ek çarpışma geometrisi (ör. ambar odası) — gemi-lokal
  addCollider(extra) {
    const base = this.collider, bp = base.attributes.position, n = bp.count;
    this.baseCollider = base;
    const ep = extra.attributes.position;
    const arr = new Float32Array((n + ep.count) * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = bp.getX(i); arr[i * 3 + 1] = bp.getY(i); arr[i * 3 + 2] = bp.getZ(i); }
    for (let i = 0; i < ep.count; i++) { arr[(n + i) * 3] = ep.getX(i); arr[(n + i) * 3 + 1] = ep.getY(i); arr[(n + i) * 3 + 2] = ep.getZ(i); }
    const idx = Array.from(base.index.array);
    const ei = extra.index ? extra.index.array : Array.from({ length: ep.count }, (_, i) => i);
    for (const i of ei) idx.push(i + n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.setIndex(idx);
    g.boundsTree = new MeshBVH(g);
    this.collider = g;
  }
  floodLevelLocal() { return SHIP.mainDeckY + 0.03 + this.flood * 0.6; }
}
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

function makeHoleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  // kırık tahta kenarı
  g.fillStyle = '#6b4523';
  g.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, r = 52 + (i % 2 ? -14 : 6) + Math.random() * 6;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  g.fillStyle = '#0c1a22';
  g.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 36 + (i % 2 ? -10 : 4) + Math.random() * 5;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
