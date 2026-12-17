// Üstte pusula şeridi (radar): yön harfleri + Mako, gemi, tayfa, korsan, ganimet ve hedef işaretleri.
import * as THREE from 'three';
import { tr } from './i18n.js';

const SPAN = 200; // şeritte görünen açı (derece)
const wrap = (d) => ((d + 540) % 360) - 180;

export class Radar {
  constructor(game) {
    this.G = game; this.t = 0;
    const el = document.createElement('div'); el.id = 'radar';
    el.innerHTML = '<div class="rticks"></div><div class="rmarks"></div><div class="rcenter"></div><div class="rhead"></div>';
    document.getElementById('hud').append(el);
    this.el = el; this.ticks = el.querySelector('.rticks'); this.marks = el.querySelector('.rmarks'); this.headEl = el.querySelector('.rhead');
    // yön harfleri ve çentikler (her 15°)
    this.tickEls = [];
    for (let d = 0; d < 360; d += 15) {
      const s = document.createElement('span');
      const L = { 0: tr("K"), 45: tr("KD"), 90: tr("D"), 135: tr("GD"), 180: tr("G"), 225: tr("GB"), 270: tr("B"), 315: tr("KB") }[d];
      s.className = L ? (L.length === 1 ? 'big' : 'mid') : 'tick';
      s.textContent = L || '';
      this.ticks.append(s); this.tickEls.push([d, s]);
    }
    this.pool = [];
  }
  update(dt) {
    const G = this.G;
    const show = G.playing && G.mode === 'sail';
    this.el.style.display = show ? 'block' : 'none';
    if (!show) return;
    const cam = G.camera, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const head = (Math.atan2(f.x, -f.z) * 180) / Math.PI;
    const W = this.el.clientWidth, px = (rel) => W / 2 + (rel / (SPAN / 2)) * (W / 2);
    for (const [d, s] of this.tickEls) {
      const rel = wrap(d - head);
      if (Math.abs(rel) > SPAN / 2) { s.style.display = 'none'; continue; }
      s.style.display = 'block'; s.style.left = `${px(rel)}px`;
      s.style.opacity = 1 - Math.max(0, Math.abs(rel) - SPAN * 0.35) / (SPAN * 0.15);
    }
    this.headEl.textContent = `${Math.round((head + 360) % 360)}°`;
    // işaretler (saniyede ~15 kez yeterli)
    this.t -= dt; if (this.t > 0) return; this.t = 1 / 15;
    const list = this.collect(cam.position);
    while (this.pool.length < list.length) { const d = document.createElement('div'); d.className = 'rm'; d.innerHTML = '<i></i><small></small>'; this.marks.append(d); this.pool.push(d); }
    this.pool.forEach((d, i) => {
      const m = list[i];
      if (!m) { d.style.display = 'none'; return; }
      const dx = m.p.x - cam.position.x, dz = m.p.z - cam.position.z;
      const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
      let rel = wrap(bearing - head);
      const edge = Math.abs(rel) > SPAN / 2 - 6;
      rel = Math.max(-SPAN / 2 + 6, Math.min(SPAN / 2 - 6, rel));
      const dist = Math.hypot(dx, dz);
      d.style.display = 'block'; d.style.left = `${px(rel)}px`;
      d.className = `rm ${m.cls}${edge ? ' edge' : ''}`;
      const ic = d.firstChild, sm = d.lastChild;
      if (ic.textContent !== m.icon) ic.textContent = m.icon;
      const label = `${m.name ? m.name + ' ' : ''}${dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km'}`;
      if (sm.textContent !== label) sm.textContent = label;
    });
  }
  collect(me) {
    const G = this.G, Q = G.quest, S = G.ship, P = G.player, list = [];
    list.push({ p: Q.mako.position, icon: '⚓', cls: 'mako', name: 'Barbarossa' });
    if (P.mode !== 'ship') list.push({ p: S.root.position, icon: '⛵', cls: 'ship', name: tr("Gemi") });
    if (G.net?.active) for (const r of G.net.remotes.values()) if (r.has) { const w = r.worldPos(); if (w.distanceTo(me) > 6) list.push({ p: w, icon: '●', cls: 'crew', name: r.name }); }
    for (const p of G.naval.pirates) {
      if (p.sinkT > 0) continue;
      const d = p.pos.distanceTo(me);
      if (p.alerted || d < 450 || Q.seenAt(p.pos.x, p.pos.z)) list.push({ p: p.pos, icon: '☠', cls: 'pirate', name: '' });
    }
    for (const it of Q.items) if (it.where === 'world' && it.float && it.pos.distanceTo(me) < 700) list.push({ p: it.pos, icon: '✦', cls: 'loot', name: '' });
    if (Q.hasMap && !Q.dug) list.push({ p: Q.dig, icon: '✕', cls: 'dig', name: '' });
    if (Q.hasMap && Q.skull?.onPedestal) list.push({ p: Q.skull.pos, icon: '💀', cls: 'skull', name: '' });
    return list;
  }
}
