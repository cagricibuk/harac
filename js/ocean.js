// Deniz: Gerstner dalgaları (GPU + CPU aynı formül), gökyüzü ve bulutlar
import * as THREE from 'three';

const G = 9.8;
export const sea = {
  amp: 0.85,
  waves: [
    { dir: [1.0, 0.35], L: 44, steep: 0.12 },
    { dir: [0.55, 1.0], L: 23, steep: 0.10 },
    { dir: [-0.45, 0.9], L: 12.5, steep: 0.085 },
    { dir: [0.85, -0.55], L: 6.8, steep: 0.06 },
  ],
};
for (const w of sea.waves) {
  const l = Math.hypot(w.dir[0], w.dir[1]);
  w.d = [w.dir[0] / l, w.dir[1] / l];
  w.k = (2 * Math.PI) / w.L;
  w.w = Math.sqrt(G * w.k);
  w.a = w.steep / w.k;
}
const CHOP = 0.8;

const _g = { x: 0, y: 0, z: 0 };
function gerstner(x, z, t) {
  let dx = 0, dy = 0, dz = 0;
  for (const w of sea.waves) {
    const a = w.a * sea.amp;
    const f = w.k * (w.d[0] * x + w.d[1] * z) - w.w * t;
    const c = Math.cos(f), s = Math.sin(f);
    dx += w.d[0] * a * CHOP * c;
    dz += w.d[1] * a * CHOP * c;
    dy += a * s;
  }
  _g.x = dx; _g.y = dy; _g.z = dz;
  return _g;
}

// Verilen dünya xz noktasındaki su yüksekliği (yatay kaymayı ters çözer)
export function waterHeight(x, z, t) {
  let px = x, pz = z;
  for (let i = 0; i < 3; i++) {
    const g = gerstner(px, pz, t);
    px = x - g.x; pz = z - g.z;
  }
  return gerstner(px, pz, t).y;
}

const glslWaves = () => sea.waves.map((w, i) =>
  `W[${i}] = vec4(${w.d[0].toFixed(5)}, ${w.d[1].toFixed(5)}, ${w.k.toFixed(5)}, ${w.a.toFixed(5)});`).join('\n');

export function createWater(islands) {
  // Merkezde sık, uzakta seyrek ızgara
  const N = 220, R = 1400;
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const map = (u) => R * (0.08 * u + 0.92 * u * u * u);
  const SNAP = map(2 / N) * 3; // merkezdeki ızgara aralığının 3 katı
  let o = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1, v = (j / N) * 2 - 1;
    pos[o++] = map(u); pos[o++] = 0; pos[o++] = map(v);
  }
  const idx = new Uint32Array(N * N * 6);
  o = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

  const isl = [];
  for (let i = 0; i < 16; i++) isl.push(new THREE.Vector4(0, 0, -1, 0));
  islands.slice(0, 16).forEach((s, i) => isl[i].set(s.x, s.z, s.r, 0));

  const uniforms = {
    uTime: { value: 0 }, uAmp: { value: 1 },
    uOffset: { value: new THREE.Vector2() },
    uCam: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0.5, 0.45, -0.4).normalize() },
    uSunCol: { value: new THREE.Color(1.0, 0.86, 0.62) },
    uDeep: { value: new THREE.Color('#0b4a73') },
    uMid: { value: new THREE.Color('#13799a') },
    uCrest: { value: new THREE.Color('#3fc3c4') },
    uLagoon: { value: new THREE.Color('#38d1c4') },
    uSky: { value: new THREE.Color('#5aa9e6') },
    uHorizon: { value: new THREE.Color('#cfe6ee') },
    uFoam: { value: new THREE.Color('#f4fbff') },
    uIsl: { value: isl },
    uShip: { value: new THREE.Vector4(0, 0, 0, 0) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime, uAmp; uniform vec2 uOffset; uniform vec3 uCam;
      varying vec3 vPos; varying vec3 vNrm; varying float vH; varying float vFold;
      vec4 W[4];
      vec3 gerst(vec2 p, float dist){
        vec3 o = vec3(0.0);
        for(int i=0;i<4;i++){
          vec4 w = W[i];
          float fade = (w.z > 0.6) ? 1.0 - smoothstep(90.0, 260.0, dist) : 1.0 - smoothstep(500.0, 1100.0, dist);
          float a = w.w * uAmp * fade;
          float f = w.z * dot(w.xy, p) - sqrt(9.8*w.z) * uTime;
          float c = cos(f), s = sin(f);
          o.x += w.x * a * ${CHOP.toFixed(2)} * c;
          o.z += w.y * a * ${CHOP.toFixed(2)} * c;
          o.y += a * s;
        }
        return o;
      }
      void main(){
        ${glslWaves()}
        vec2 p = position.xz + uOffset;
        float dist = length(p - uCam.xz);
        float e = 0.35;
        vec3 g0 = gerst(p, dist);
        vec3 gx = gerst(p + vec2(e,0.0), dist);
        vec3 gz = gerst(p + vec2(0.0,e), dist);
        vec3 P0 = vec3(p.x, 0.0, p.y) + g0;
        vec3 T = vec3(e,0.0,0.0) + gx - g0;
        vec3 B = vec3(0.0,0.0,e) + gz - g0;
        vec3 n = normalize(cross(B, T));
        vFold = length(cross(B, T)) / (e*e);
        vNrm = n; vPos = P0; vH = g0.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(P0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAmp; uniform vec3 uCam, uSunDir, uSunCol, uDeep, uMid, uCrest, uLagoon, uSky, uHorizon, uFoam;
      uniform vec4 uIsl[16]; uniform vec4 uShip;
      varying vec3 vPos; varying vec3 vNrm; varying float vH; varying float vFold;
      float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      void main(){
        vec2 q = vPos.xz;
        float dist = length(uCam - vPos);
        if (!gl_FrontFacing) {
          // su altından yüzeye bakış
          vec3 uc = mix(vec3(0.16, 0.62, 0.68), vec3(0.05, 0.3, 0.4), clamp(dist / 40.0, 0.0, 1.0));
          gl_FragColor = vec4(uc, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        float detail = 1.0 - smoothstep(30.0, 140.0, dist);
        vec3 n = normalize(vNrm);
        // küçük dalgacıklar
        float t = uTime;
        vec2 r = vec2(
          sin(q.x*1.9 + t*1.6 + sin(q.y*0.7)*2.0) + sin(q.x*3.7 - q.y*1.3 + t*2.3)*0.5,
          sin(q.y*2.1 - t*1.4 + sin(q.x*0.9)*2.0) + sin(q.y*4.1 + q.x*1.7 - t*2.7)*0.5);
        n = normalize(n + vec3(r.x, 0.0, r.y) * 0.035 * detail);
        vec3 V = normalize(uCam - vPos);
        float ndv = max(dot(n, V), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        float hN = clamp(vH / (1.4*uAmp + 0.01), -1.0, 1.0);
        vec3 base = mix(uDeep, uMid, smoothstep(-0.9, 0.3, hN));
        base = mix(base, uCrest, smoothstep(0.25, 1.0, hN) * 0.55);
        // ışığın dalga tepesinden geçmesi
        float sss = pow(max(dot(V, -uSunDir), 0.0), 3.0) * smoothstep(0.0, 1.0, hN);
        base += uCrest * sss * 0.35;
        // adalar: lagün rengi ve kıyı köpüğü
        float lag = 0.0, shoreFoam = 0.0;
        for (int i=0;i<16;i++){
          vec4 s = uIsl[i]; if (s.z < 0.0) continue;
          float d = length(q - s.xy) - s.z;
          lag = max(lag, 1.0 - smoothstep(-2.0, 26.0, d));
          float band = 1.6 + 0.8*sin(t*1.1 + s.x);
          shoreFoam = max(shoreFoam, (1.0 - smoothstep(0.0, band, abs(d - 0.6 - 0.5*sin(t*0.9 + q.x*0.2)))) );
        }
        base = mix(base, uLagoon, lag * 0.75);
        vec3 R = reflect(-V, n);
        vec3 refl = mix(mix(uHorizon, uSky, 0.45), uSky, clamp(R.y * 2.5, 0.0, 1.0));
        vec3 col = mix(base, refl, fres * 0.8);
        // güneş parlaması
        float spec = pow(max(dot(R, uSunDir), 0.0), 220.0);
        col += uSunCol * spec * 4.0;
        col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 18.0) * 0.08;
        // köpük
        float fn = noise(q*0.9 + vec2(t*0.25, -t*0.18)) * noise(q*2.3 - vec2(t*0.3, t*0.1));
        float crest = smoothstep(0.92, 0.74, vFold) * smoothstep(0.1, 0.5, hN);
        float foam = crest * smoothstep(0.08, 0.3, fn + crest*0.2);
        foam = max(foam, shoreFoam * smoothstep(0.05, 0.35, fn + 0.12));
        col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.9);
        // sis
        float fog = 1.0 - exp(-dist * 0.0021);
        col = mix(col, uHorizon, fog);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.update = (time, cam) => {
    uniforms.uTime.value = time;
    uniforms.uAmp.value = sea.amp;
    uniforms.uCam.value.copy(cam);
    // ızgara, merkezdeki göz aralığının katlarıyla kayar: yakındaki dalgalar yerinden oynamaz
    uniforms.uOffset.value.set(Math.round(cam.x / SNAP) * SNAP, Math.round(cam.z / SNAP) * SNAP);
  };
  return mesh;
}

export function createSky(sunDir) {
  const geo = new THREE.SphereGeometry(4500, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: { value: sunDir },
      uZen: { value: new THREE.Color('#2f7fcf') },
      uHor: { value: new THREE.Color('#cfe6ee') },
      uWarm: { value: new THREE.Color('#ffd9a0') },
      uLow: { value: new THREE.Color('#1d6f93') },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix*vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 uSun, uZen, uHor, uWarm, uLow; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float y = d.y;
        vec3 col = mix(uHor, uZen, pow(clamp(y,0.0,1.0), 0.5));
        float sd = max(dot(d, uSun), 0.0);
        col = mix(col, uWarm, pow(sd, 6.0) * 0.55 * (1.0 - clamp(y,0.0,1.0)));
        col += vec3(1.0,0.9,0.7) * pow(sd, 400.0) * 1.5 + vec3(1.0,0.85,0.6)*pow(sd,40.0)*0.25;
        if (y < 0.0) col = mix(uHor, uLow, clamp(-y*4.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  return m;
}

export function createClouds(rng) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#c9dcec', emissiveIntensity: 0.45, flatShading: true, fog: false });
  const ball = new THREE.IcosahedronGeometry(1, 1);
  // bütün bulut topları tek çizimde (instancing)
  const mats = [];
  const c = new THREE.Object3D(), m = new THREE.Object3D();
  c.add(m);
  for (let i = 0; i < 22; i++) {
    const n = 4 + Math.floor(rng() * 5);
    const pieces = [];
    for (let j = 0; j < n; j++) {
      const s = 14 + rng() * 22;
      pieces.push([s, (j - n / 2) * 18 + rng() * 10, rng() * 8, rng() * 14]);
    }
    const a = rng() * Math.PI * 2, d = 700 + rng() * 1300;
    c.position.set(Math.cos(a) * d, 140 + rng() * 160, Math.sin(a) * d);
    c.rotation.y = rng() * Math.PI;
    for (const [s, x, y, z] of pieces) {
      m.scale.set(s * 1.3, s * 0.75, s); m.position.set(x, y, z);
      c.updateMatrixWorld(true); mats.push(m.matrixWorld.clone());
    }
  }
  const im = new THREE.InstancedMesh(ball, mat, mats.length);
  mats.forEach((x, i) => im.setMatrixAt(i, x));
  im.frustumCulled = false;
  g.add(im);
  return g;
}
