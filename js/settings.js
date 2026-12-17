import { EMBED, copyText } from './env.js';
import { tr, LANG, setLang } from './i18n.js';
// Ayarlar ve Esc menüsü: ses kanalları, mikrofon, fare, görüş alanı, oda.
// Ayarlar tarayıcıda saklanır (localStorage).
const $ = (s, r = document) => r.querySelector(s);

const DEF = {
  master: 80, ambient: 100, ship: 100, combat: 100, ui: 100, voice: 100, mic: 100,
  sens: 50, fov: 72, invertY: false, gfx: 1, fps: false, peers: {},
};
const AUDIO = [
  ['master', tr("Ana ses"), 100],
  ['ambient', tr("Deniz ve rüzgâr"), 150],
  ['ship', tr("Gemi, adımlar ve işler"), 150],
  ['combat', tr("Dövüş"), 150],
  ['ui', tr("Barbarossa, altın ve bildirimler"), 150],
  ['voice', tr("Tayfanın sesi (sesli sohbet)"), 200],
  ['mic', tr("Mikrofonum (karşıya giden)"), 200],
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
    root.innerHTML = tr("\n      <div class=\"pbox\" role=\"dialog\" aria-label=\"Duraklatma menüsü\">\n        <h1 class=\"ptitle\">Duraklatıldı</h1>\n        <p class=\"pnote\" id=\"pnote\"></p>\n        <div class=\"ptabs\" role=\"tablist\">\n          <button data-tab=\"ses\" role=\"tab\">Ses</button>\n          <button data-tab=\"kontrol\" role=\"tab\">Kontroller</button>\n          <button data-tab=\"grafik\" role=\"tab\">Grafik</button>\n          <button data-tab=\"oda\" role=\"tab\">Oda</button>\n        </div>\n        <div class=\"ppane\" data-pane=\"ses\"></div>\n        <div class=\"ppane\" data-pane=\"kontrol\"></div>\n        <div class=\"ppane\" data-pane=\"grafik\"></div>\n        <div class=\"ppane\" data-pane=\"oda\"></div>\n        <div class=\"pbtns\">\n          <button id=\"presume\" class=\"gold\">Devam et</button>\n          <button id=\"pmenu\">Ana menü</button>\n        </div>\n      </div>");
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
        m.innerHTML = tr("<span id=\"pmicst\">Mikrofon kapalı</span><div class=\"pmeter\"><i></i></div><button id=\"pmicbtn\">Mikrofonu aç</button>");
        ses.append(m);
        $('#pmicbtn', m).addEventListener('click', async () => {
          const N = this.G.net;
          try { if (!N.mic) await N.enableMic(); else N.setMuted(!N.muted); } catch (e) { $('#pmicst').textContent = tr("Açılamadı: ") + e.message; }
          this.refresh();
        });
      }
    }
    const hint = document.createElement('p'); hint.className = 'phint';
    hint.textContent = tr("Kaydırırken örnek ses çalar. Tek tek oyuncuların sesini Oda sekmesinden ayarlayabilirsin.");
    ses.append(hint);

    // kontroller
    const ko = $('[data-pane=kontrol]', root);
    ko.innerHTML = tr("\n      <label class=\"prow\"><span>Fare hassasiyeti</span><input id=\"psens\" type=\"range\" min=\"1\" max=\"100\" value=\"{0}\" aria-label=\"Fare hassasiyeti\"><output>{1}</output></label>\n      <label class=\"prow\"><span>Görüş alanı (FOV)</span><input id=\"pfov\" type=\"range\" min=\"60\" max=\"95\" value=\"{2}\" aria-label=\"Görüş alanı\"><output>{3}°</output></label>\n      <label class=\"pcheck\"><input id=\"pinv\" type=\"checkbox\" {4}> Dikey bakışı ters çevir</label>\n      <div class=\"keys pkeys\">\n        <span><kbd>W A S D</kbd></span><span>Yürü · <kbd>Shift</kbd> koş · <kbd>Boşluk</kbd> zıpla / yüz</span>\n        <span><kbd>E</kbd></span><span>Etkileşim (bazıları basılı tutulur)</span>\n        <span><kbd>Q</kbd></span><span>Elindekini bırak · elin boşsa atıl</span>\n        <span><kbd>Sol tık</kbd></span><span>Saldır / ateş · basılı tut: ağır vuruş</span>\n        <span><kbd>Sağ tık</kbd></span><span>Blok (zamanlayınca parry) · ateşli silahta nişan</span>\n        <span><kbd>1</kbd>–<kbd>7</kbd></span><span>Yakın silah · ateşli silah · harita · pusula · eller · bomba · rom</span>\n        <span><kbd>Tab</kbd> / <kbd>B</kbd> basılı</span><span>Eşya çarkı / emote çarkı</span>\n        <span><kbd>V</kbd></span><span>Kamera · dümendeyken geniş kamera</span>\n        <span><kbd>M</kbd></span><span>Hazine haritası</span>\n        <span><kbd>Z</kbd> <kbd>C</kbd></span><span>Yelken açısı (dümende ya da direk dibinde)</span>\n        <span><kbd>E</kbd> topta</span><span>Topa geç · fareyle nişan, sol tık ateş</span>\n        <span><kbd>T</kbd></span><span>Mikrofonu sessize al / aç</span>\n        <span><kbd>Esc</kbd></span><span>Bu menü</span>\n      </div>", this.v.sens, this.v.sens, this.v.fov, this.v.fov, this.v.invertY ? 'checked' : '');
    // dil
    const lg = document.createElement('div'); lg.className = 'prow plang';
    lg.innerHTML = `<span>${tr("Dil / Language")}</span><span class="lang"><button data-l="tr">Türkçe</button><button data-l="en">English</button></span>`;
    ko.prepend(lg);
    lg.querySelectorAll('[data-l]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.l === LANG);
      b.addEventListener('click', () => { if (b.dataset.l !== LANG && confirmLang()) setLang(b.dataset.l); });
    });
    const sens = $('#psens', ko), fov = $('#pfov', ko);
    sens.addEventListener('input', () => { sens.nextElementSibling.textContent = sens.value; this.set('sens', +sens.value); });
    fov.addEventListener('input', () => { fov.nextElementSibling.textContent = fov.value + '°'; this.set('fov', +fov.value); });
    $('#pinv', ko).addEventListener('change', (e) => this.set('invertY', e.target.checked));

    // grafik
    const gr = $('[data-pane=grafik]', root);
    const Q = [[tr("Düşük"), tr("Düşük çözünürlük, parlama yok, yakın görüş. Zayıf laptoplar için.")], [tr("Orta"), tr("Önerilen. Normal çözünürlük, parlama açık.")], [tr("Yüksek"), tr("Keskin ekran (yüksek DPI), uzak görüş.")]];
    gr.innerHTML = tr("<div class=\"pq\">{0}</div><p class=\"phint\" id=\"pqnote\"></p>\n      <label class=\"pcheck\"><input id=\"pfps\" type=\"checkbox\" {1}> FPS sayacını göster</label>", Q.map(([n], i) => `<button data-q="${i}">${n}</button>`).join(''), this.v.fps ? 'checked' : '');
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
    $('.ptitle', this.el).textContent = fromMenu ? tr("Ayarlar") : tr("Duraklatıldı");
    $('#pmenu', this.el).style.display = fromMenu ? 'none' : '';
    $('#presume', this.el).textContent = fromMenu ? tr("Kapat") : tr("Devam et");
    $('#pnote', this.el).textContent = !fromMenu && this.G.net.active ? tr("Çok oyunculu oyunda oyun durmuyor: gemi ve düşmanlar arkada devam ediyor.") : '';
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
      st.textContent = !N.mic ? tr("Mikrofon kapalı") : N.muted ? tr("Mikrofon sessizde") : tr("Mikrofon açık");
      btn.textContent = !N.mic ? tr("Mikrofonu aç") : N.muted ? tr("Sesi aç") : tr("Sessize al");
      bar.style.width = `${Math.min(100, N.talkLevel() * 400)}%`;
    }
    if (this.tab === 'oda' && this.roomSig !== this.roomSignature()) this.buildRoom();
  }
  roomSignature() { const N = this.G.net; return [N.code, N.isHost, ...[...N.remotes.values()].map((r) => r.id + r.name)].join('|'); }
  buildRoom() {
    const N = this.G.net, pane = $('[data-pane=oda]', this.el);
    this.roomSig = this.roomSignature();
    if (!N.active) {
      pane.innerHTML = tr("<p class=\"phint\">Bir odada değilsin. Oda kurmak ya da birine katılmak için ana menüdeki <b>Çok oyunculu</b> bölümünü kullan.</p>");
      return;
    }
    const url = EMBED ? N.code : `${location.origin}${location.pathname}?oda=${N.code}`;
    pane.innerHTML = tr("\n      <div class=\"proom\"><span>Oda kodu</span><b class=\"pcode\">{0}</b><button id=\"pcopy\">{1}</button></div>\n      <p class=\"phint\">{2}</p>\n      <div class=\"ppeers\"></div>\n      <div class=\"pbtns\"><button id=\"pleave\" class=\"danger\">Odadan ayrıl</button></div>", N.code, EMBED ? tr("Kodu kopyala") : tr("Davet linkini kopyala"), N.isHost ? tr("Kaptan sensin: gemi, sefer ve düşmanlar senin bilgisayarında hesaplanıyor.") : tr("Kaptan odayı kuran oyuncu. O ayrılırsa kalanlardan biri devralır."));
    $('#pcopy', pane).addEventListener('click', (e) => copyText(url).then(() => { e.target.textContent = tr("Kopyalandı!"); }, () => { e.target.textContent = url; }));
    $('#pleave', pane).addEventListener('click', async () => { await N.leave(); this.G.toast(tr("Odadan ayrıldın"), tr("Artık tek başına oynuyorsun")); this.buildRoom(); });
    const list = $('.ppeers', pane);
    const me = document.createElement('div'); me.className = 'ppeer';
    me.innerHTML = tr("<span class=\"pname\">{0} <small>(sen)</small></span>", esc(N.name));
    list.append(me);
    if (!N.remotes.size) { const p = document.createElement('p'); p.className = 'phint'; p.textContent = tr("Henüz kimse yok. Davet linkini gönder."); list.append(p); }
    for (const r of N.remotes.values()) {
      const row = document.createElement('label'); row.className = 'ppeer';
      const val = Math.round(this.peerVol(r.name) * 100);
      row.innerHTML = `<span class="pname">${esc(r.name)}${r.id === N.hostId ? tr(" <small>(kaptan)</small>") : ''}</span><input type="range" min="0" max="200" step="5" value="${val}" aria-label="${esc(r.name)} ses seviyesi"><output>${val}%</output>`;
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

// oyun ortasında dil değişirse sayfa yenilenir: sefer kaybolur
function confirmLang() { return !document.querySelector('#hud')?.offsetParent || window.confirm(tr("Dil değişince oyun yeniden yüklenir ve bu sefer biter. Devam edilsin mi?")); }
