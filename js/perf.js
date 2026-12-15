// Performans: ışık havuzu, uzaklık budaması, grafik kalitesi, FPS sayacı.
import * as THREE from 'three';

// Sahnede kaç nokta ışık olursa olsun, gölgelendiriciler sabit sayıda (POOL) ışıkla derlenir.
// Oyundaki ışıklar "vekil" olur (görünmez); her kare kameraya en yakın yanan vekiller havuza kopyalanır.
// Böylece hem piksel başı maliyet düşer hem de ışık eklenip çıkınca shader yeniden derlenmez (takılma olmaz).
const POOL = 3;
const _p = new THREE.Vector3();

export class Perf {
  constructor(game) {
    this.G = game;
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 10, 2);
      l.userData.pool = true;
      game.scene.add(l); this.pool.push(l);
    }
    this.cand = [];
    this.cullT = 0;
    this.q = -1; this.distMul = 0.85;
    this.fps = { el: null, n: 0, t: 0 };
  }
  // dünya dekoru: uzakta (sisin içinde) kalanları çizme
  collectCull() {
    const W = this.G.world, box = new THREE.Box3(), s = new THREE.Sphere();
    this.cull = [];
    for (const o of W.group.children) {
      if (o.userData.island || o.isLight) continue;
      box.setFromObject(o); box.getBoundingSphere(s);
      if (!isFinite(s.radius)) continue;
      // büyük kayalar uzaktan da görünsün, küçük eşyalar yakında kalsın
      const base = s.radius > 7 ? 1000 : s.radius > 2.5 ? 520 : 240;
      this.cull.push({ o, c: s.center.clone(), r: s.radius, base });
    }
  }
  setQuality(q) {
    this.q = q;
    const G = this.G, r = G.renderer;
    const pr = [0.75, 1, Math.min(devicePixelRatio, 1.5)][q];
    r.setPixelRatio(pr);
    G.composer?.setPixelRatio(pr);
    G.resize();
    if (G.bloom) G.bloom.enabled = q >= 1;
    const ms = [1024, 2048, 2048][q];
    const sh = G.sun.shadow;
    if (sh.mapSize.x !== ms) { sh.mapSize.set(ms, ms); sh.map?.dispose(); sh.map = null; }
    this.distMul = [0.6, 0.85, 1.1][q];
    this.cullT = 0;
  }
  update(dt) {
    const G = this.G, cam = G.camera;
    // budama (0.25 sn'de bir)
    if ((this.cullT -= dt) <= 0 && this.cull) {
      this.cullT = 0.25;
      const cx = cam.position.x, cz = cam.position.z, m = this.distMul;
      for (const k of this.cull) {
        const d = Math.hypot(k.c.x - cx, k.c.z - cz) - k.r;
        k.o.visible = d < k.base * m;
      }
    }
    // ışık havuzu
    const cand = this.cand; cand.length = 0;
    G.scene.traverse((o) => {
      if (!o.isPointLight || o.userData.pool) return;
      if (!o.userData.proxy) { o.userData.proxy = true; o.userData.on = o.visible; }
      if (o.visible) { o.userData.on = true; o.visible = false; } // oyun kodu açtıysa
      if (o.intensity <= 0.01 || !o.userData.on) return;
      for (let p = o.parent; p; p = p.parent) if (!p.visible) return;
      o.getWorldPosition(_p);
      const range = o.distance || 60;
      const d = _p.distanceTo(cam.position);
      if (d > range + 35) return;
      cand.push({ o, d: d / Math.sqrt(o.intensity), x: _p.x, y: _p.y, z: _p.z });
    });
    cand.sort((a, b) => a.d - b.d);
    const n = this.q === 0 ? 2 : POOL;
    for (let i = 0; i < POOL; i++) {
      const l = this.pool[i], c = i < n ? cand[i] : null;
      if (!c) { l.intensity = 0; continue; }
      const o = c.o;
      l.position.set(c.x, c.y, c.z); l.color.copy(o.color); l.intensity = o.intensity; l.distance = o.distance; l.decay = o.decay;
    }
    // FPS sayacı
    const f = this.fps;
    if (f.el) {
      f.n++; f.t += dt;
      if (f.t >= 0.5) {
        const inf = G.renderer.info.render;
        f.el.textContent = `${Math.round(f.n / f.t)} FPS · ${inf.calls} çizim · ${Math.round(inf.triangles / 1000)}k üçgen`;
        f.n = 0; f.t = 0;
      }
    }
  }
  showFps(on) {
    const f = this.fps;
    if (on && !f.el) { f.el = document.createElement('div'); f.el.id = 'fps'; document.body.append(f.el); }
    else if (!on && f.el) { f.el.remove(); f.el = null; }
  }
}
