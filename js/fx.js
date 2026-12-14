// Efektler: iz köpüğü, su damlacıkları (sıçrama, sızıntı fıskiyesi, pruva serpintisi)
import * as THREE from 'three';
import { waterHeight } from './ocean.js';

export class Foam {
  constructor(scene, max = 420) {
    this.max = max; this.n = 0; this.list = [];
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1); base.rotateX(-Math.PI / 2);
    geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    this.aOff = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.aDat = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.aOff.setUsage(THREE.DynamicDrawUsage); this.aDat.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOff', this.aOff); geo.setAttribute('aDat', this.aDat);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aOff; attribute vec4 aDat; varying vec2 vUv; varying vec4 vD;
        void main(){ vUv = uv; vD = aDat; float c=cos(aDat.w), s=sin(aDat.w);
          vec3 p = vec3(position.x*c - position.z*s, 0.0, position.x*s + position.z*c) * aDat.x + aOff;
          gl_Position = projectionMatrix * viewMatrix * vec4(p,1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),u.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x), u.y); }
        void main(){ vec2 q = vUv - 0.5; float r = length(q)*2.0;
          float nn = n(vUv*6.0 + vD.z*10.0) * 0.6 + n(vUv*13.0 - vD.z*7.0) * 0.4;
          float a = smoothstep(1.0, 0.35, r + (nn-0.5)*0.6) * smoothstep(0.15, 0.55, nn + 0.25 - r*0.3);
          gl_FragColor = vec4(vec3(0.95,0.98,1.0), a * vD.y);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }
  spawn(x, z, size, life = 6) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ x, z, s0: size, age: 0, life, seed: Math.random(), rot: Math.random() * 6 });
  }
  update(dt, t) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) { L[i].age += dt; if (L[i].age > L[i].life) L.splice(i, 1); }
    const o = this.aOff.array, d = this.aDat.array;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], k = p.age / p.life;
      o[i * 3] = p.x; o[i * 3 + 1] = waterHeight(p.x, p.z, t) + 0.06; o[i * 3 + 2] = p.z;
      d[i * 4] = p.s0 * (1 + k * 2.2); d[i * 4 + 1] = (1 - k) * Math.min(1, p.age * 4) * 0.85; d[i * 4 + 2] = p.seed; d[i * 4 + 3] = p.rot + k;
    }
    this.mesh.geometry.instanceCount = L.length;
    this.aOff.needsUpdate = true; this.aDat.needsUpdate = true;
  }
}

export class Drops {
  constructor(scene, max = 2500, color = null) {
    this.max = max; this.list = [];
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.dat = new Float32Array(max * 2);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aDat', new THREE.BufferAttribute(this.dat, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 }, uCol: { value: color || new THREE.Color(0.78, 0.93, 1.0) }, uTint: { value: color ? 1 : 0 } },
      vertexShader: `attribute vec2 aDat; varying float vA; uniform float uScale;
        void main(){ vA = aDat.y; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aDat.x * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; uniform vec3 uCol; uniform float uTint; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q); if (r>0.5) discard;
        vec3 c = mix(uCol, uTint > 0.5 ? uCol * 1.15 : vec3(1.0), smoothstep(0.35, 0.0, r));
        gl_FragColor = vec4(c, vA * smoothstep(0.5, 0.25, r));
        #include <colorspace_fragment>
      }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    scene.add(this.points);
  }
  emit(p, v, n = 10, spread = 1, size = 0.08, life = 1.2) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= this.max) this.list.shift();
      this.list.push({
        x: p.x, y: p.y, z: p.z,
        vx: v.x + (Math.random() - 0.5) * spread, vy: v.y + (Math.random() - 0.3) * spread, vz: v.z + (Math.random() - 0.5) * spread,
        age: 0, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8),
      });
    }
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.age += dt;
      if (p.age > p.life) { L.splice(i, 1); continue; }
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.dat[i * 2] = p.size; this.dat[i * 2 + 1] = 1 - p.age / p.life;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, L.length);
    g.attributes.position.needsUpdate = true; g.attributes.aDat.needsUpdate = true;
  }
}
