// Liman dükkânı: tayfa kasasından (teslim edilen altın) gemi ve kişisel yükseltmeler, silah ve eşya.
// Kaptan onaylar: kasa ortak, gemi yükseltmeleri ortak, kişisel yükseltmeler alan oyuncuya ait.
import * as THREE from 'three';
import { RARITY, WEAPONS } from './combat.js';
import { tr } from './i18n.js';

const $ = (s, r = document) => r.querySelector(s);
export const UPGRADES = {
  ship: [
    { k: 'hull', name: tr("Sağlam gövde"), desc: tr("Deliklerden %20 daha yavaş su alır"), cost: [200, 400, 700], icon: '🛡' },
    { k: 'sail', name: tr("Geniş yelken"), desc: tr("+%8 seyir hızı"), cost: [200, 400, 700], icon: '⛵' },
    { k: 'cannon', name: tr("Top ustası"), desc: tr("%15 hızlı dolum, +%20 gülle hasarı"), cost: [250, 450, 750], icon: '💥' },
    { k: 'bucket', name: tr("Büyük kova"), desc: tr("Her kovada %50 daha çok su"), cost: [150, 300, 500], icon: '🪣' },
  ],
  p: [
    { k: 'hp', name: tr("Demir mide"), desc: tr("+25 en yüksek can"), cost: [150, 300, 500], icon: '❤' },
    { k: 'armor', name: tr("Deri zırh"), desc: tr("Alınan hasar %12 azalır"), cost: [180, 360, 600], icon: '🧥' },
    { k: 'blade', name: tr("Bileği taşı"), desc: tr("Yakın dövüş hasarı +%15"), cost: [150, 300, 500], icon: '⚔' },
    { k: 'powder', name: tr("İyi barut"), desc: tr("Ateşli silah %15 hızlı dolum, +%10 hasar"), cost: [150, 300, 500], icon: '✹' },
  ],
  items: [
    { k: 'bomb', name: tr("Bomba ×3"), desc: tr("Sıradan bomba"), cost: 120, icon: '💣', give: { bombs: 3 } },
    { k: 'rum', name: tr("Rom şişesi ×2"), desc: tr("İç: can + cesaret, ama sarhoş eder"), cost: 40, icon: '🍾', give: { rum: 2 } },
    { k: 'axe1', name: tr("Nadir Balta"), desc: tr("hasar ×{0}", (1.45 * 1.25).toFixed(2)), cost: 300, icon: '🪓', give: { w: 'axe', r: 1 } },
    { k: 'shotgun1', name: tr("Nadir Çift namlulu"), desc: tr("{0}×7 saçma", Math.round(20 * 1.25)), cost: 400, icon: '✸', give: { w: 'shotgun', r: 1 } },
    { k: 'rifle1', name: tr("Nadir Tüfek"), desc: tr("{0} hasar, uzak menzil", Math.round(105 * 1.25)), cost: 450, icon: '➶', give: { w: 'rifle', r: 1 } },
  ],
};
const find = (k) => [...UPGRADES.ship.map((u) => ['ship', u]), ...UPGRADES.p.map((u) => ['p', u]), ...UPGRADES.items.map((u) => ['items', u])].find(([, u]) => u.k === k);

export class Shop {
  constructor(game) {
    this.G = game;
    const el = document.createElement('div'); el.id = 'shop'; el.className = 'ov';
    el.innerHTML = tr("<div class=\"sbox\"><h1 class=\"stitle\">Tersane & Silahhane</h1>\n      <p class=\"swallet\"></p>\n      <div class=\"scols\"><section><h3>Gemi <small>(tüm tayfa)</small></h3><div data-c=\"ship\"></div></section>\n      <section><h3>Kişisel <small>(sadece sen)</small></h3><div data-c=\"p\"></div></section>\n      <section><h3>Silah ve eşya</h3><div data-c=\"items\"></div></section></div>\n      <div class=\"pbtns\"><button class=\"sclose\">Kapat</button></div></div>");
    document.body.append(el);
    this.el = el;
    $('.sclose', el).addEventListener('click', () => this.close());
  }
  get isOpen() { return this.el.style.display === 'grid'; }
  open() {
    const G = this.G;
    G.playing = false; G.paused = true; G.pauseT = performance.now();
    if (document.pointerLockElement) { G.hadLock = false; document.exitPointerLock(); }
    Object.assign(G.input, { f: 0, b: 0, l: 0, r: 0, lmb: false, rmb: false, mx: 0, my: 0 });
    this.el.style.display = 'grid';
    this.render();
    this.timer = setInterval(() => this.render(), 400);
  }
  close() {
    this.el.style.display = 'none'; clearInterval(this.timer);
    const G = this.G; G.paused = false; G.playing = true; G.lock();
  }
  render() {
    const G = this.G, Q = G.quest, up = Q.up, mine = up.p[Q.me()] || {};
    $('.swallet', this.el).innerHTML = tr("Tayfa kasası: <b>{0}</b> altın <small>· teslim edilen her altın kasaya da girer</small>", Q.wallet);
    for (const c of ['ship', 'p', 'items']) {
      const box = $(`[data-c=${c}]`, this.el);
      const html = UPGRADES[c].map((u) => {
        const lvl = c === 'ship' ? up.ship[u.k] || 0 : c === 'p' ? mine[u.k] || 0 : 0;
        const max = c !== 'items' && lvl >= u.cost.length;
        const cost = c === 'items' ? u.cost : u.cost[lvl];
        const dots = c === 'items' ? '' : `<span class="sdots">${[0, 1, 2].map((i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</span>`;
        const col = u.give?.r !== undefined && u.give.w !== 'bomb' ? ` style="color:${RARITY[u.give.r].color}"` : '';
        return `<div class="scard"><span class="sicon">${u.icon}</span><div><b${col}>${u.name}</b>${dots}<small>${u.desc}</small></div>
          <button data-k="${u.k}" ${max || cost > Q.wallet ? 'disabled' : ''}>${max ? tr("TAM") : cost + ' ⛁'}</button></div>`;
      }).join('');
      if (box._h !== html) {
        box.innerHTML = html; box._h = html;
        box.querySelectorAll('button[data-k]').forEach((b) => b.addEventListener('click', () => this.buy(b.dataset.k)));
      }
    }
  }
  buy(k) {
    const G = this.G, Q = G.quest;
    if (Q.auth()) this.apply(k, Q.me());
    else G.net.send('q', { a: 'buy', k });
    G.sfx.coin?.();
  }
  // kaptan: satın almayı doğrula ve uygula
  apply(k, who) {
    const G = this.G, Q = G.quest, f = find(k); if (!f) return;
    const [c, u] = f;
    const up = Q.up; up.p[who] ||= {};
    const lvl = c === 'ship' ? up.ship[k] || 0 : c === 'p' ? up.p[who][k] || 0 : 0;
    if (c !== 'items' && lvl >= u.cost.length) return;
    const cost = c === 'items' ? u.cost : u.cost[lvl];
    if (cost > Q.wallet) return;
    Q.wallet -= cost; Q.dirty = true;
    if (c === 'ship') up.ship[k] = lvl + 1;
    else if (c === 'p') up.p[who][k] = lvl + 1;
    else if (who === Q.me()) G.giveItem(u.give);
    else G.net.send('give', u.give, who);
    G.sfx.sell?.();
    this.render();
  }
}

// satın alınan yükseltmelerin her kare etkisi
export function applyUpgrades(G) {
  const Q = G.quest; if (!Q) return;
  const s = Q.up.ship, m = Q.up.p[Q.me()] || {};
  G.ship.upg = s;
  const C = G.combat;
  const maxHp = 100 + 25 * (m.hp || 0);
  if (C.maxHp !== maxHp) { C.hp += maxHp - C.maxHp; C.maxHp = maxHp; }
  C.armor = 1 - 0.12 * (m.armor || 0);
}
