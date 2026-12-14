// Stilize efektler: low-poly duman, uzayan kıvılcımlar, sekip duran parçalar,
// darbe yıldızı, şok halkası, pala izi. Hepsi koddan; dış doku yok.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const rnd = (a, b) => a + Math.random() * (b - a);

function starTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.translate(64, 64);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 64, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) {
    g.save(); g.rotate((i * Math.PI) / 2);
    g.beginPath(); g.moveTo(-7, 0); g.lineTo(0, -62); g.lineTo(7, 0); g.closePath(); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 34, 64, 64, 63);
  grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.55, 'rgba(255,255,255,1)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

class InstPool {
  constructor(scene, geo, mat, max) {
    this.max = max; this.list = [];
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  add(o) { if (this.list.length >= this.max) this.list.shift(); this.list.push(o); return o; }
}

export class VFX {
  constructor(scene, vmScene, ground) {
    this.scene = scene; this.ground = ground || (() => -100);
    // low-poly duman topları (saydamlık yok: büyür, sonra küçülerek kaybolur)
    this.puffs = new InstPool(scene, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), 260);
    this.puffs.mesh.castShadow = false;
    // parçalar (kemik, kum, pul)
    this.chunks = new InstPool(scene, new THREE.TetrahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true, emissive: new THREE.Color(0.25, 0.24, 0.2) }), 420);
    this.chunks.mesh.castShadow = true;
    // kıvılcımlar: hıza göre uzayan ince şeritler
    this.sparkMax = 500; this.sparks = [];
    const sg = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1); base.translate(0, 0.5, 0);
    sg.index = base.index; sg.attributes.position = base.attributes.position; sg.attributes.uv = base.attributes.uv;
    this.sPos = new THREE.InstancedBufferAttribute(new Float32Array(this.sparkMax * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sVel = new THREE.InstancedBufferAttribute(new Float32Array(this.sparkMax * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sDat = new THREE.InstancedBufferAttribute(new Float32Array(this.sparkMax * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.sCol = new THREE.InstancedBufferAttribute(new Float32Array(this.sparkMax * 3), 3).setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('aPos', this.sPos); sg.setAttribute('aVel', this.sVel); sg.setAttribute('aD', this.sDat); sg.setAttribute('aCol', this.sCol);
    sg.instanceCount = 0;
    this.sparkMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() } },
      vertexShader: `attribute vec3 aPos, aVel, aCol; attribute vec4 aD; uniform vec3 uCam; varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){ vUv = uv; vA = aD.z; vC = aCol;
          float sp = length(aVel);
          vec3 axis = sp > 0.001 ? aVel / sp : vec3(0.0,1.0,0.0);
          vec3 view = normalize(uCam - aPos);
          vec3 side = normalize(cross(axis, view));
          float len = aD.x * (0.4 + sp * 0.06);
          vec3 p = aPos - axis * position.y * len + side * position.x * aD.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying float vA; varying vec3 vC;
        void main(){ float a = (1.0 - abs(vUv.x*2.0-1.0)) * (0.35 + 0.65*(1.0-vUv.y)); gl_FragColor = vec4(vC * 2.2, a * vA); }`,
    });
    this.sparkMesh = new THREE.Mesh(sg, this.sparkMat);
    this.sparkMesh.frustumCulled = false; this.sparkMesh.renderOrder = 5;
    scene.add(this.sparkMesh);
    // yıldız parlamaları ve halkalar
    this.starTex = starTexture(); this.ringTex = ringTexture();
    this.flashes = []; this.rings = [];
    // pala izi (viewmodel sahnesinde, kamera uzayında)
    this.trailN = 18;
    const tg = new THREE.BufferGeometry();
    this.tPos = new Float32Array(this.trailN * 2 * 3); this.tA = new Float32Array(this.trailN * 2);
    tg.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('aA', new THREE.BufferAttribute(this.tA, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < this.trailN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    tg.setIndex(idx);
    this.trailMesh = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(1, 0.95, 0.85) } },
      vertexShader: `attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol * 1.6, vA * 0.55); }`,
    }));
    this.trailMesh.frustumCulled = false; this.trailMesh.visible = false; this.trailMesh.renderOrder = 20;
    vmScene.add(this.trailMesh);
    this.trail = [];
  }

  // ---- yayıcılar ----
  puff(pos, { n = 8, color = '#e8e4da', size = 0.35, spread = 1.2, rise = 0.8, life = 0.8, vel = null } = {}) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.3, 1) * spread);
      if (vel) v.add(vel);
      v.y += rise;
      const k = rnd(0.85, 1.1);
      this.puffs.add({ p: pos.clone(), v, s: size * rnd(0.6, 1.4), age: 0, life: life * rnd(0.7, 1.3), c: c.clone().multiplyScalar(k), r: new THREE.Euler(rnd(0, 6), rnd(0, 6), 0), spin: rnd(-3, 3) });
    }
  }
  burstChunks(pos, { n = 10, color = '#f1ead4', size = 0.06, speed = 4, up = 3, life = 1.6, vel = null } = {}) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rnd(-1, 1), rnd(0.2, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.4, 1) * speed);
      v.y += up * rnd(0.5, 1);
      if (vel) v.add(vel);
      this.chunks.add({ p: pos.clone(), v, s: size * rnd(0.5, 1.5), age: 0, life: life * rnd(0.7, 1.2), c: c.clone().multiplyScalar(rnd(0.8, 1.1)), r: new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)), w: new THREE.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)) });
    }
  }
  burstSparks(pos, { n = 16, color = '#ffd27a', speed = 9, len = 0.35, width = 0.035, life = 0.35, dir = null, cone = 1, gravity = 9 } = {}) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      let v = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
      if (dir) v = dir.clone().normalize().multiplyScalar(1).add(v.multiplyScalar(cone)).normalize();
      v.multiplyScalar(speed * rnd(0.4, 1));
      if (this.sparks.length >= this.sparkMax) this.sparks.shift();
      this.sparks.push({ p: pos.clone(), v, len: len * rnd(0.6, 1.3), w: width * rnd(0.7, 1.2), age: 0, life: life * rnd(0.6, 1.3), c, g: gravity });
    }
  }
  flash(pos, { size = 1.2, color = '#ffffff', life = 0.14, rot = true } = {}) {
    const m = new THREE.SpriteMaterial({ map: this.starTex, color: new THREE.Color(color).multiplyScalar(1.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    if (rot) m.rotation = Math.random() * Math.PI;
    const s = new THREE.Sprite(m); s.position.copy(pos); s.renderOrder = 6;
    this.scene.add(s);
    this.flashes.push({ s, age: 0, life, size });
  }
  ring(pos, { size = 3, color = '#ffffff', life = 0.4, ground = true, opacity = 0.9 } = {}) {
    const m = new THREE.MeshBasicMaterial({ map: this.ringTex, color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.position.copy(pos);
    if (ground) mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 6;
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, life, size, ground, opacity });
  }

  // ---- pala izi ----
  trailPush(tip, base) {
    this.trail.unshift({ tip: tip.clone(), base: base.clone(), age: 0 });
    if (this.trail.length > this.trailN) this.trail.length = this.trailN;
  }

  update(dt, camera) {
    // duman
    {
      const P = this.puffs, L = P.list;
      for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; o.age += dt; if (o.age > o.life) L.splice(i, 1); }
      for (let i = 0; i < L.length; i++) {
        const o = L[i], k = o.age / o.life;
        o.v.multiplyScalar(Math.exp(-dt * 3)); o.p.addScaledVector(o.v, dt);
        o.r.x += o.spin * dt; o.r.y += o.spin * 0.7 * dt;
        const sc = o.s * (k < 0.2 ? 0.4 + 3 * k : 1 - Math.pow((k - 0.2) / 0.8, 2) * 0.98);
        _m.compose(o.p, _q.setFromEuler(o.r), _s.setScalar(Math.max(0.001, sc)));
        P.mesh.setMatrixAt(i, _m); P.mesh.setColorAt(i, o.c);
      }
      P.mesh.count = L.length; P.mesh.instanceMatrix.needsUpdate = true; if (P.mesh.instanceColor) P.mesh.instanceColor.needsUpdate = true;
    }
    // parçalar
    {
      const P = this.chunks, L = P.list;
      for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; o.age += dt; if (o.age > o.life) L.splice(i, 1); }
      for (let i = 0; i < L.length; i++) {
        const o = L[i];
        o.v.y -= 14 * dt; o.p.addScaledVector(o.v, dt);
        const g = this.ground(o.p.x, o.p.z);
        if (o.p.y < g + o.s * 0.5) { o.p.y = g + o.s * 0.5; if (o.v.y < 0) o.v.y *= -0.35; o.v.x *= 0.6; o.v.z *= 0.6; o.w.multiplyScalar(0.6); }
        o.r.x += o.w.x * dt; o.r.y += o.w.y * dt; o.r.z += o.w.z * dt;
        const k = o.age / o.life, sc = o.s * (k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1);
        _m.compose(o.p, _q.setFromEuler(o.r), _s.setScalar(Math.max(0.001, sc)));
        P.mesh.setMatrixAt(i, _m); P.mesh.setColorAt(i, o.c);
      }
      P.mesh.count = L.length; P.mesh.instanceMatrix.needsUpdate = true; if (P.mesh.instanceColor) P.mesh.instanceColor.needsUpdate = true;
    }
    // kıvılcımlar
    {
      const L = this.sparks;
      for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; o.age += dt; if (o.age > o.life) L.splice(i, 1); }
      const P = this.sPos.array, Vv = this.sVel.array, D = this.sDat.array, C = this.sCol.array;
      for (let i = 0; i < L.length; i++) {
        const o = L[i];
        o.v.y -= o.g * dt; o.v.multiplyScalar(Math.exp(-dt * 2)); o.p.addScaledVector(o.v, dt);
        P[i * 3] = o.p.x; P[i * 3 + 1] = o.p.y; P[i * 3 + 2] = o.p.z;
        Vv[i * 3] = o.v.x; Vv[i * 3 + 1] = o.v.y; Vv[i * 3 + 2] = o.v.z;
        D[i * 4] = o.len; D[i * 4 + 1] = o.w; D[i * 4 + 2] = 1 - o.age / o.life;
        C[i * 3] = o.c.r; C[i * 3 + 1] = o.c.g; C[i * 3 + 2] = o.c.b;
      }
      this.sparkMesh.geometry.instanceCount = L.length;
      this.sPos.needsUpdate = this.sVel.needsUpdate = this.sDat.needsUpdate = this.sCol.needsUpdate = true;
      this.sparkMat.uniforms.uCam.value.copy(camera.position);
    }
    // yıldızlar
    for (const f of this.flashes) {
      f.age += dt; const k = f.age / f.life;
      const sc = f.size * (k < 0.3 ? k / 0.3 : 1 + (k - 0.3) * 0.4);
      f.s.scale.setScalar(sc); f.s.material.opacity = k < 0.3 ? 1 : 1 - (k - 0.3) / 0.7;
      if (k >= 1) { f.s.removeFromParent(); f.s.material.dispose(); f.dead = true; }
    }
    this.flashes = this.flashes.filter((f) => !f.dead);
    // halkalar
    for (const r of this.rings) {
      r.age += dt; const k = r.age / r.life;
      const sc = r.size * (1 - Math.pow(1 - k, 3));
      r.mesh.scale.set(sc, sc, sc);
      r.mesh.material.opacity = r.opacity * (1 - k);
      if (!r.ground) r.mesh.quaternion.copy(camera.quaternion);
      if (k >= 1) { r.mesh.removeFromParent(); r.mesh.material.dispose(); r.mesh.geometry.dispose(); r.dead = true; }
    }
    this.rings = this.rings.filter((r) => !r.dead);
    // pala izi
    const T = this.trail;
    for (const s of T) s.age += dt;
    while (T.length && T[T.length - 1].age > 0.12) T.pop();
    this.trailMesh.visible = T.length > 2;
    if (this.trailMesh.visible) {
      for (let i = 0; i < this.trailN; i++) {
        const s = T[Math.min(i, T.length - 1)];
        const a = i < T.length ? (1 - i / T.length) * (1 - s.age / 0.12) : 0;
        this.tPos.set([s.tip.x, s.tip.y, s.tip.z], i * 6);
        // iz bıçağın dış yarısında: kökü uca doğru kaydır
        _p.copy(s.base).lerp(s.tip, 0.35);
        this.tPos.set([_p.x, _p.y, _p.z], i * 6 + 3);
        this.tA[i * 2] = a; this.tA[i * 2 + 1] = a * 0.15;
      }
      const g = this.trailMesh.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true;
    }
  }
}
