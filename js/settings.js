import { EMBED, copyText } from './env.js';
// Ayarlar ve Esc menüsü: ses kanalları, mikrofon, fare, görüş alanı, oda.
// Ayarlar tarayıcıda saklanır (localStorage).
const $ = (s, r = document) => r.querySelector(s);

const DEF = {
  master: 80, ambient: 100, ship: 100, combat: 100, ui: 100, voice: 100, mic: 100,
  sens: 50, fov: 72, invertY: false, gfx: 1, fps: false, peers: {},
};
const AUDIO = [
  ['master', 'Ana ses', 100],
  ['ambient', 'Deniz ve rüzgâr', 150],
  ['ship', 'Gemi, adımlar ve işler', 150],
  ['combat', 'Dövüş', 150],
  ['ui', 'Barbarossa, altın ve bildirimler', 150],
  ['voice', 'Tayfanın sesi (sesli sohbet)', 200],
  ['mic', 'Mikrofonum (karşıya giden)', 200],
];

export class Settings {
  constructor(game) {
    this.G = game;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('harac-settings') || '{}'); } catch { /* yok */ }
    this.v = { ...DEF, ...saved, peers: { ...(saved.peers || {}) } };
    this.tab = 'ses';
    this.build();
  }
  save() { try { localStorage.setItem('harac-settings', JSON.stringify(this.v)); } catch { /* yok */ } }
  set(k, val) { this.v[k] = val; this.save(); this.apply(); }
  // fare hassasiyeti çarpanı: 1–100 → 0.25x–4x
  get sensMul() { return 2 ** ((this.v.sens - 50) / 25); }
  peerVol(name) { return (this.v.peers[name] ?? 100) / 100; }
  apply() {
    const G = this.G, v = this.v;
    G.sfx.setVolumes?.({ master: v.master / 100, ambient: v.ambient / 100, ship: v.ship / 100, combat: v.combat / 100, ui: v.ui / 100, voice: v.voice / 100 });
    G.net?.setMicGain?.(v.mic / 100);
    if (G.perf && G.perf.q !== v.gfx) G.perf.setQuality(v.gfx);
    G.perf?.showFps(v.fps);
  }

  // ---- arayüz ----
  build() {
    const root = document.createElement('div');
    root.id = 'pause'; root.className = 'ov';
    root.innerHTML = `
      <div class="pbox" role="dialog" aria-label="Duraklatma menüsü">
        <h1 class="ptitle">Duraklatıldı</h1>
        <p class="pnote" id="pnote"></p>
        <div class="ptabs" role="tablist">
          <button data-tab="ses" role="tab">Ses</button>
          <button data-tab="kontrol" role="tab">Kontroller</button>
          <button data-tab="grafik" role="tab">Grafik</button>
          <button data-tab="oda" role="tab">Oda</button>
        </div>
        <div class="ppane" data-pane="ses"></div>
        <div class="ppane" data-pane="kontrol"></div>
        <div class="ppane" data-pane="grafik"></div>
        <div class="ppane" data-pane="oda"></div>
        <div class="pbtns">
          <button id="presume" class="gold">Devam et</button>
          <button id="pmenu">Ana menü</button>
        </div>
      </div>`;
    document.body.append(root);
    this.el = root;
    root.querySelectorAll('.ptabs button').forEach((b) => b.addEventListener('click', () => this.show(b.dataset.tab)));
    $('#presume', root).addEventListener('click', () => this.G.closePause());
    $('#pmenu', root).addEventListener('click', () => this.G.closePause(true));

    // ses
    const ses = $('[data-pane=ses]', root);
    for (const [k, label, max] of AUDIO) {
      const row = document.createElement('label'); row.className = 'prow';
      row.innerHTML = `<span>${label}</span><input type="range" min="0" max="${max}" step="5" value="${this.v[k]}" aria-label="${label}"><output>${this.v[k]}%</output>`;
      const inp = $('input', row), out = $('output', row);
      inp.addEventListener('input', () => { out.textContent = inp.value + '%'; this.set(k, +inp.value); if (k !== 'mic' && k !== 'voice') this.preview(k); });
      ses.append(row);
      if (k === 'mic') {
        const m = document.createElement('div'); m.className = 'pmic';
        m.innerHTML = '<span id="pmicst">Mikrofon kapalı</span><div class="pmeter"><i></i></div><button id="pmicbtn">Mikrofonu aç</button>';
        ses.append(m);
        $('#pmicbtn', m).addEventListener('click', async () => {
          const N = this.G.net;
          try { if (!N.mic) await N.enableMic(); else N.setMuted(!N.muted); } catch (e) { $('#pmicst').textContent = 'Açılamadı: ' + e.message; }
          this.refresh();
        });
      }
    }
    const hint = document.createElement('p'); hint.className = 'phint';
    hint.textContent = 'Kaydırırken örnek ses çalar. Tek tek oyuncuların sesini Oda sekmesinden ayarlayabilirsin.';
    ses.append(hint);

    // kontroller
    const ko = $('[data-pane=kontrol]', root);
    ko.innerHTML = `
      <label class="prow"><span>Fare hassasiyeti</span><input id="psens" type="range" min="1" max="100" value="${this.v.sens}" aria-label="Fare hassasiyeti"><output>${this.v.sens}</output></label>
      <label class="prow"><span>Görüş alanı (FOV)</span><input id="pfov" type="range" min="60" max="95" value="${this.v.fov}" aria-label="Görüş alanı"><output>${this.v.fov}°</output></label>
      <label class="pcheck"><input id="pinv" type="checkbox" ${this.v.invertY ? 'checked' : ''}> Dikey bakışı ters çevir</label>
      <div class="keys pkeys">
        <span><kbd>W A S D</kbd></span><span>Yürü · <kbd>Shift</kbd> koş · <kbd>Boşluk</kbd> zıpla / yüz</span>
        <span><kbd>E</kbd></span><span>Etkileşim (bazıları basılı tutulur)</span>
        <span><kbd>Q</kbd></span><span>Elindekini bırak · silah elindeyken atıl</span>
        <span><kbd>Sol tık</kbd></span><span>Saldır · basılı tut: ağır vuruş</span>
        <span><kbd>Sağ tık</kbd></span><span>Blok (zamanlayınca parry) · tabancada nişan</span>
        <span><kbd>1</kbd> <kbd>2</kbd></span><span>Pala / tabanca</span>
        <span><kbd>V</kbd></span><span>Kamera · dümendeyken geniş kamera</span>
        <span><kbd>M</kbd></span><span>Hazine haritası</span>
        <span><kbd>Z</kbd> <kbd>C</kbd></span><span>Yelken açısı (dümende ya da direk dibinde)</span>
        <span><kbd>Tab</kbd> basılı</span><span>Eşya çarkı · 3 harita · 4 pusula · 5 boş el</span>
        <span><kbd>B</kbd> basılı</span><span>Emote çarkı</span>
        <span><kbd>E</kbd> topta</span><span>Topa geç · fareyle nişan, sol tık ateş</span>
        <span><kbd>T</kbd></span><span>Mikrofonu sessize al / aç</span>
        <span><kbd>Esc</kbd></span><span>Bu menü</span>
      </div>`;
    const sens = $('#psens', ko), fov = $('#pfov', ko);
    sens.addEventListener('input', () => { sens.nextElementSibling.textContent = sens.value; this.set('sens', +sens.value); });
    fov.addEventListener('input', () => { fov.nextElementSibling.textContent = fov.value + '°'; this.set('fov', +fov.value); });
    $('#pinv', ko).addEventListener('change', (e) => this.set('invertY', e.target.checked));

    // grafik
    const gr = $('[data-pane=grafik]', root);
    const Q = [['Düşük', 'Düşük çözünürlük, parlama yok, yakın görüş. Zayıf laptoplar için.'], ['Orta', 'Önerilen. Normal çözünürlük, parlama açık.'], ['Yüksek', 'Keskin ekran (yüksek DPI), uzak görüş.']];
    gr.innerHTML = `<div class="pq">${Q.map(([n], i) => `<button data-q="${i}">${n}</button>`).join('')}</div><p class="phint" id="pqnote"></p>
      <label class="pcheck"><input id="pfps" type="checkbox" ${this.v.fps ? 'checked' : ''}> FPS sayacını göster</label>`;
    const mark = () => { gr.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.q === this.v.gfx)); $('#pqnote', gr).textContent = Q[this.v.gfx][1]; };
    gr.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { this.set('gfx', +b.dataset.q); mark(); }));
    $('#pfps', gr).addEventListener('change', (e) => this.set('fps', e.target.checked));
    mark();

    this.show('ses');
  }
  show(tab) {
    this.tab = tab;
    this.el.querySelectorAll('.ptabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
    this.el.querySelectorAll('.ppane').forEach((p) => { p.style.display = p.dataset.pane === tab ? 'block' : 'none'; });
    if (tab === 'oda') this.buildRoom();
    this.refresh();
  }
  open(fromMenu) {
    this.fromMenu = fromMenu;
    this.el.style.display = 'grid';
    $('.ptitle', this.el).textContent = fromMenu ? 'Ayarlar' : 'Duraklatıldı';
    $('#pmenu', this.el).style.display = fromMenu ? 'none' : '';
    $('#presume', this.el).textContent = fromMenu ? 'Kapat' : 'Devam et';
    $('#pnote', this.el).textContent = !fromMenu && this.G.net.active ? 'Çok oyunculu oyunda oyun durmuyor: gemi ve düşmanlar arkada devam ediyor.' : '';
    this.G.sfx.init();
    this.show(this.tab);
    this.timer = setInterval(() => this.refresh(), 100);
  }
  close() { this.el.style.display = 'none'; clearInterval(this.timer); }
  get isOpen() { return this.el.style.display === 'grid'; }

  // mikrofon göstergesi ve oda listesi
  refresh() {
    const N = this.G.net;
    const st = $('#pmicst'), btn = $('#pmicbtn'), bar = $('.pmeter i', this.el);
    if (st) {
      st.textContent = !N.mic ? 'Mikrofon kapalı' : N.muted ? 'Mikrofon sessizde' : 'Mikrofon açık';
      btn.textContent = !N.mic ? 'Mikrofonu aç' : N.muted ? 'Sesi aç' : 'Sessize al';
      bar.style.width = `${Math.min(100, N.talkLevel() * 400)}%`;
    }
    if (this.tab === 'oda' && this.roomSig !== this.roomSignature()) this.buildRoom();
  }
  roomSignature() { const N = this.G.net; return [N.code, N.isHost, ...[...N.remotes.values()].map((r) => r.id + r.name)].join('|'); }
  buildRoom() {
    const N = this.G.net, pane = $('[data-pane=oda]', this.el);
    this.roomSig = this.roomSignature();
    if (!N.active) {
      pane.innerHTML = '<p class="phint">Bir odada değilsin. Oda kurmak ya da birine katılmak için ana menüdeki <b>Çok oyunculu</b> bölümünü kullan.</p>';
      return;
    }
    const url = EMBED ? N.code : `${location.origin}${location.pathname}?oda=${N.code}`;
    pane.innerHTML = `
      <div class="proom"><span>Oda kodu</span><b class="pcode">${N.code}</b><button id="pcopy">${EMBED ? 'Kodu kopyala' : 'Davet linkini kopyala'}</button></div>
      <p class="phint">${N.isHost ? 'Kaptan sensin: gemi, sefer ve düşmanlar senin bilgisayarında hesaplanıyor.' : 'Kaptan odayı kuran oyuncu. O ayrılırsa kalanlardan biri devralır.'}</p>
      <div class="ppeers"></div>
      <div class="pbtns"><button id="pleave" class="danger">Odadan ayrıl</button></div>`;
    $('#pcopy', pane).addEventListener('click', (e) => copyText(url).then(() => { e.target.textContent = 'Kopyalandı!'; }, () => { e.target.textContent = url; }));
    $('#pleave', pane).addEventListener('click', async () => { await N.leave(); this.G.toast('Odadan ayrıldın', 'Artık tek başına oynuyorsun'); this.buildRoom(); });
    const list = $('.ppeers', pane);
    const me = document.createElement('div'); me.className = 'ppeer';
    me.innerHTML = `<span class="pname">${esc(N.name)} <small>(sen)</small></span>`;
    list.append(me);
    if (!N.remotes.size) { const p = document.createElement('p'); p.className = 'phint'; p.textContent = 'Henüz kimse yok. Davet linkini gönder.'; list.append(p); }
    for (const r of N.remotes.values()) {
      const row = document.createElement('label'); row.className = 'ppeer';
      const val = Math.round(this.peerVol(r.name) * 100);
      row.innerHTML = `<span class="pname">${esc(r.name)}${r.id === N.hostId ? ' <small>(kaptan)</small>' : ''}</span><input type="range" min="0" max="200" step="5" value="${val}" aria-label="${esc(r.name)} ses seviyesi"><output>${val}%</output>`;
      const inp = $('input', row);
      inp.addEventListener('input', () => { inp.nextElementSibling.textContent = inp.value + '%'; this.v.peers[r.name] = +inp.value; this.save(); });
      list.append(row);
    }
  }
  // kaydırıcıyı oynatınca o kanaldan örnek ses
  preview(k) {
    const S = this.G.sfx; if (!S.ctx) return;
    const now = performance.now(); if (now - (this._pv || 0) < 250) return; this._pv = now;
    if (k === 'ambient') S.splash(0.8);
    else if (k === 'ship') S.bell();
    else if (k === 'combat') S.hitBone(false);
    else if (k === 'ui' || k === 'master') S.coin();
  }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
