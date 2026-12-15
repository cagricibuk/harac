// Adalar, kayalar, liman: prosedürel kum tepeleri + paket modelleri
import * as THREE from 'three';

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}

export class Island {
  constructor(x, z, r, top, sink = 3) {
    Object.assign(this, { x, z, r, top, sink });
    this.seed = hash2(x, z) * 100;
    // su seviyesindeki kıyı yarıçapı (yaklaşık)
    this.shore = this.radiusAt(0);
    this.hullR = this.radiusAt(-1.5);
  }
  heightAt(x, z) {
    const dx = x - this.x, dz = z - this.z;
    const d = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    const wob = 1 + 0.12 * (vnoise(Math.cos(ang) * 2 + this.seed, Math.sin(ang) * 2) - 0.5) * 2;
    const f = 1 - (d / (this.r * wob)) ** 2;
    const base = this.top + this.sink;
    let h = f >= 0 ? -this.sink + base * (1 - (1 - f) ** 2) : -this.sink + base * f * 0.25;
    h += (vnoise(x * 0.12 + this.seed, z * 0.12) - 0.5) * 0.9 * Math.max(0, Math.min(1, f * 3));
    return h;
  }
  radiusAt(level) {
    // dışarıdan içeri doğru tara
    for (let d = this.r * 1.3; d > 0; d -= 0.25) {
      let ok = false;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        if (this.heightAt(this.x + Math.cos(a) * d, this.z + Math.sin(a) * d) > level) { ok = true; break; }
      }
      if (ok) return d;
    }
    return 0;
  }
  buildMesh() {
    const rings = 44, segs = 72, R = this.r * 1.25;
    const pos = [], col = [], idx = [];
    const sand = new THREE.Color('#f2dca2'), damp = new THREE.Color('#d6b878'), grass = new THREE.Color('#9fc46a');
    const under = new THREE.Color('#57b7a6'), deep = new THREE.Color('#1f7f8a');
    const c = new THREE.Color();
    pos.push(0, this.heightAt(this.x, this.z), 0);
    col.push(sand.r, sand.g, sand.b);
    for (let i = 1; i <= rings; i++) {
      const d = R * (i / rings) ** 1.15;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2 + (i % 2) * (Math.PI / segs);
        const x = this.x + Math.cos(a) * d, z = this.z + Math.sin(a) * d;
        const h = this.heightAt(x, z);
        pos.push(x - this.x, h, z - this.z);
        if (h > 1.6 && this.top > 3) c.copy(sand).lerp(grass, Math.min(1, (h - 1.6) / 2) * 0.5);
        else if (h > 0.5) c.copy(sand);
        else if (h > -0.1) c.copy(damp);
        else c.copy(under).lerp(deep, Math.min(1, -h / this.sink));
        const n = (hash2(x * 3.1, z * 2.7) - 0.5) * 0.05;
        col.push(c.r + n, c.g + n, c.b + n);
      }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      const a0 = 1 + (i - 1) * segs, a1 = 1 + i * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        idx.push(a0 + j, a0 + j1, a1 + j, a0 + j1, a1 + j1, a1 + j);
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    m.position.set(this.x, 0, this.z);
    m.receiveShadow = true;
    return m;
  }
}

// Adalar arası mesafe çarpanı
export const SPREAD = 1.7;

export function buildWorld(scene, A, rng) {
  const islands = [];
  const shipColliders = [];   // {x,z,r}
  const propColliders = [];   // oyuncu için {x,z,r}
  const group = new THREE.Group();
  scene.add(group);

  const place = (name, x, z, { y = null, rot = rng() * Math.PI * 2, scale = 1, col = 0, onIsland = null } = {}) => {
    let o = A.clone(name);
    // uzakta sadeleştirilmiş model (aynı görünüm, çok daha az üçgen)
    if (A.models[name + '_LOD']) {
      const lod = new THREE.LOD();
      lod.addLevel(o, 0);
      lod.addLevel(A.clone(name + '_LOD'), (name.includes('Cliff') ? 45 : 35) + 10 * scale);
      o = lod;
    }
    const gy = y ?? (onIsland ? onIsland.heightAt(x, z) : 0);
    o.position.set(x, gy, z);
    o.rotation.y = rot;
    o.scale.setScalar(scale);
    group.add(o);
    if (col > 0) propColliders.push({ x, z, r: col * scale });
    return o;
  };

  const addIsland = (x, z, r, top, sink) => {
    const isl = new Island(x, z, r, top, sink);
    islands.push(isl);
    const im = isl.buildMesh(); im.userData.island = true; group.add(im);
    shipColliders.push({ x, z, r: isl.hullR, island: isl });
    return isl;
  };
  const scatter = (isl, n, fn, minF = 0.1, maxF = 0.75) => {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, d = isl.shore * (minF + rng() * (maxF - minF));
      fn(isl.x + Math.cos(a) * d, isl.z + Math.sin(a) * d, i);
    }
  };
  const palms = ['Environment_PalmTree_1', 'Environment_PalmTree_2', 'Environment_PalmTree_3'];
  const rocks = ['Environment_Rock_1', 'Environment_Rock_2', 'Environment_Rock_3', 'Environment_Rock_4', 'Environment_Rock_5'];
  const cliffs = ['Environment_Cliff1', 'Environment_Cliff2', 'Environment_Cliff3', 'Environment_Cliff4'];

  // 1) Liman adası
  const port = addIsland(95 * SPREAD, -45 * SPREAD, 40, 2.6, 3);
  const platforms = [];
  let portInfo = null;
  {
    const toShip = Math.atan2(-10 - port.z, 40 - port.x);
    const ux = Math.cos(toShip), uz = Math.sin(toShip);
    const sx = port.x + ux * (port.shore - 4), sz = port.z + uz * (port.shore - 4);
    for (let i = 0; i < 9; i++) {
      const x = sx + ux * i * 2.3, z = sz + uz * i * 2.3;
      place('Environment_Dock', x, z, { y: 0.1, rot: -toShip + Math.PI / 2, scale: 1 });
      if (i % 3 === 2) { place('Environment_Dock_Pole', x - uz * 1.2, z + ux * 1.2, { y: 0 }); place('Environment_Dock_Pole', x + uz * 1.2, z - ux * 1.2, { y: 0 }); }
    }
    // yürünebilir iskele: tek bir dikdörtgen platform
    const n = 9, len = n * 2.3;
    const cx = sx + ux * (len / 2 - 1.15), cz = sz + uz * (len / 2 - 1.15);
    platforms.push({ x: cx, z: cz, ux, uz, hl: len / 2 + 0.2, hw: 1.25, y: 1.11 });
    const end = new THREE.Vector3(sx + ux * (len - 2.3), 1.11, sz + uz * (len - 2.3));
    const perp = new THREE.Vector3(-uz, 0, ux);
    portInfo = {
      u: new THREE.Vector3(ux, 0, uz), perp, end,
      mako: new THREE.Vector3(sx + ux * 2.6, 1.11, sz + uz * 2.6),
      shipPos: end.clone().addScaledVector(new THREE.Vector3(ux, 0, uz), 4).addScaledVector(perp, 7.2).setY(0),
      shipYaw: Math.atan2(uz, -ux),
    };
    place('Environment_House2', port.x + ux * 12, port.z + uz * 12, { onIsland: port, rot: -toShip + Math.PI / 2, col: 2.6, scale: 1.3 });
    place('Prop_Barrel', sx - uz * 1.5, sz + ux * 1.5, { y: 1.0, col: 0.45 });
    place('Prop_Barrel', sx - uz * 1.4 + ux, sz + ux * 1.4 + uz, { y: 1.0, col: 0.45 });
    scatter(port, 9, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: port, col: 0.15, scale: 2 + rng() * 0.7 }), 0.35, 0.85);
    scatter(port, 6, (x, z) => place(rocks[Math.floor(rng() * 5)], x, z, { onIsland: port, col: 0.8 }), 0.6, 0.95);
  }
  // 2) Palmiye adası (kolay)
  const palmI = addIsland(-190 * SPREAD, 130 * SPREAD, 44, 2.6, 3);
  scatter(palmI, 18, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: palmI, col: 0.15, scale: 2 + rng() * 0.8 }), 0.1, 0.85);
  scatter(palmI, 5, (x, z) => place(rocks[Math.floor(rng() * 5)], x, z, { onIsland: palmI, col: 0.8 }), 0.7, 0.95);
  // 3) Kafatası adası (totem bulmacası)
  const skullI = addIsland(270 * SPREAD, 220 * SPREAD, 68, 5.2, 3.5);
  place('Environment_Skulls', skullI.x, skullI.z, { onIsland: skullI, scale: 2.6, col: 1.0 });
  place('Environment_LargeBones', skullI.x + 10, skullI.z + 6, { onIsland: skullI, scale: 2.2, col: 0.6 });
  scatter(skullI, 9, (x, z, i) => place(cliffs[i % 4], x, z, { onIsland: skullI, scale: 2.2 + rng() * 1.2, col: 1.1 }), 0.6, 0.92);
  scatter(skullI, 14, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: skullI, col: 0.15, scale: 2.2 }), 0.2, 0.85);
  scatter(skullI, 6, (x, z) => place(rocks[Math.floor(rng() * 5)], x, z, { onIsland: skullI, col: 0.8 }), 0.3, 0.9);
  // 4) Fırtına Burnu (toplama ve savunma)
  const bar = addIsland(-70 * SPREAD, -240 * SPREAD, 56, 2.8, 3);
  scatter(bar, 16, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: bar, col: 0.15, scale: 2.2 + rng() * 0.8 }), 0.3, 0.9);
  scatter(bar, 7, (x, z, i) => place(cliffs[i % 4], x, z, { onIsland: bar, scale: 1.8 + rng(), col: 1.0 }), 0.7, 0.95);
  scatter(bar, 8, (x, z) => place(rocks[Math.floor(rng() * 5)], x, z, { onIsland: bar, col: 0.8 }), 0.4, 0.95);
  // 5) Uçurum Adası (ipuçları, şifreli kapı, zindan)
  const big = addIsland(-460 * SPREAD, -330 * SPREAD, 96, 8, 4);
  scatter(big, 12, (x, z, i) => place(cliffs[i % 4], x, z, { onIsland: big, scale: 3.5 + rng() * 1.5, col: 1.1 }), 0.5, 0.95);
  scatter(big, 18, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: big, col: 0.15, scale: 2.2 + rng() * 0.8 }), 0.1, 0.7);

  // 6) Köpekbalığı Resifi (köpekbalığı adamların kampı)
  const shark = addIsland(-330 * SPREAD, 70 * SPREAD, 50, 3.2, 3);
  scatter(shark, 9, (x, z, i) => place(cliffs[i % 4], x, z, { onIsland: shark, scale: 1.8 + rng() * 1.2, col: 1.0 }), 0.6, 0.92);
  scatter(shark, 10, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: shark, col: 0.15, scale: 2.1 }), 0.25, 0.85);
  place('Environment_LargeBones', shark.x + 6, shark.z - 4, { onIsland: shark, scale: 2.6, col: 0.8 });
  // 7) Kumar Koyu (ahtapot krupiyenin meyhanesi)
  const casino = addIsland(200 * SPREAD, -110 * SPREAD, 30, 2.4, 3);
  scatter(casino, 7, (x, z) => place(palms[Math.floor(rng() * 3)], x, z, { onIsland: casino, col: 0.15, scale: 2.1 }), 0.55, 0.9);
  // Denizde kayalık resifler
  const reef = (cx, cz, n, spread) => {
    for (let i = 0; i < n; i++) {
      const x = cx + (rng() - 0.5) * spread, z = cz + (rng() - 0.5) * spread;
      const s = 2.6 + rng() * 2.2;
      const o = place(cliffs[Math.floor(rng() * 4)], x, z, { y: -2.5 - rng(), scale: s });
      const b = new THREE.Box3().setFromObject(o);
      const r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.42;
      shipColliders.push({ x, z, r });
      propColliders.push({ x, z, r });
    }
  };
  reef(30 * SPREAD, 170 * SPREAD, 4, 40);
  reef(-260 * SPREAD, -80 * SPREAD, 5, 50);
  reef(160 * SPREAD, -270 * SPREAD, 4, 40);
  reef(-120 * SPREAD, 40 * SPREAD, 2, 16);

  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const groundHeight = (x, z) => {
    let h = -Infinity;
    for (const p of platforms) {
      const dx = x - p.x, dz = z - p.z;
      const a = dx * p.ux + dz * p.uz, b = -dx * p.uz + dz * p.ux;
      if (Math.abs(a) < p.hl && Math.abs(b) < p.hw) h = Math.max(h, p.y);
    }
    for (const i of islands) {
      if (Math.abs(x - i.x) > i.r * 1.4 || Math.abs(z - i.z) > i.r * 1.4) continue;
      h = Math.max(h, i.heightAt(x, z));
    }
    return h;
  };
  return { islands, shipColliders, propColliders, groundHeight, group, platforms, port: portInfo, named: { port, palm: palmI, skull: skullI, bar, big, shark, casino } };
}
