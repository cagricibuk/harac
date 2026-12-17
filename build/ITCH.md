# HARAÇ: itch.io yayın rehberi

## 1. Paketi üret

```bash
cd build
npm install        # ilk seferde
npm run itch       # → build/dist/harac-itch-v<sürüm>.zip
```

Sürüm numarası `index.html` içindeki `id="ver"` satırından okunur. Yeni sürümden önce orayı güncelle.

## 2. itch.io'da proje ayarları

**Create new project** sayfasında:

| Alan | Değer |
|---|---|
| Title | HARAÇ |
| Project URL | `cagricibuk.itch.io/harac` |
| Short description | Co-op pirate crew in your browser. Pay Barbarossa daily or walk the plank. |
| Classification | Games |
| Kind of project | **HTML** |
| Release status | In development (ya da Prototype) |
| Pricing | Senin kararın: "No payments" ya da "Name your own price" |
| Uploads | ZIP'i yükle → **"This file will be played in the browser"** kutusunu işaretle |

**Embed options:**

| Ayar | Değer | Neden |
|---|---|---|
| Embed in page | Seçili | |
| Viewport | **1280 × 720** | Menü ve HUD bu boyuta göre rahat |
| Fullscreen button | Açık | Oyuncular tek tıkla büyütebilsin |
| Mobile friendly | **Kapalı** | Klavye + fare gerekiyor (dokunmatik cihazda uyarı çıkar) |
| Automatically start on page load | Kapalı | Ses ve mikrofon için tık gerekiyor |
| Enable scrollbars | Kapalı | |
| SharedArrayBuffer support | Kapalı | Gerekmiyor |

**Metadata:**

- Genre: Action (ikinci olarak Adventure)
- Tags: `pirates`, `co-op`, `first-person`, `low-poly`, `3d`, `sailing`, `comedy`, `loot`, `skeletons`, `proximity-chat` (Metadata'da zaten seçilen multiplayer, dil ve giriş türünü tag olarak tekrarlama)
- Generative AI disclosure: Yes → Code, Text & Dialog (modeller Quaternius'un, sesler kodla üretiliyor)
- Inputs: Keyboard, Mouse
- Multiplayer: Ad-hoc networked multiplayer (sunucusuz, oyuncular arası doğrudan bağlantı); Player count: 1–4
- Languages: English, Turkish

**Görseller** (`build/store/`):

- Cover image: İngilizce sayfa için `HARAC_cover_EN_630x500.png`, Türkçe için `HARAC_kapak_630x500.png` (1260×1000, oran 630:500)
- Screenshots (İngilizce arayüzlü olanlar `en_` ile başlar): `ekran1_yelken.jpg`, `en_ekran2_dovus.jpg`, `en_ekran3_blackjack.jpg`, `ekran4_deniz_savasi.jpg`, `en_ekran5_menu.jpg`
- Tema: arka plan `#0b2a33`, vurgu `#ffc94d` (oyunun renkleri)

## 3. Sayfa metni (kopyala-yapıştır)

Tam İngilizce sayfa metni: `build/ITCH_PAGE_EN.md`. Biçimli kopyalamak için `build/ITCH_PAGE_EN.html` dosyasını tarayıcıda aç, **Copy page text** butonuna bas ve itch'teki **Description** alanına yapıştır. Aşağıdakiler kısa sürümler.

### Türkçe

> **Kaptan Barbarossa'ya borcun var.** Her gün bir taksit ödemen gerekiyor. Ödeyemezsen ya da gemi batarsa iskeleden yürürsün.
>
> HARAÇ, tarayıcıda çalışan, 1–4 kişilik birinci şahıs bir korsan oyunu. Tayfanla gemiyi birlikte yönet: biri çapayı kaldırsın, biri yelkenleri açsın, biri dümene geçsin. Adaları keşfet, hazine kaz, iskeletlerle kapış, düşman korsanlarla top atışına gir ve ganimeti limana getir. Kota her gün büyür.
>
> **Neler var?**
> - **Gerçek yelken:** Rüzgâra göre yelken açısını ayarla, rüzgâra karşı volta at.
> - **Beş ada, beş farklı görev:** Kolay bir kazı, bulmaca, fırtına savunması, köpekbalığı kampı baskını ve boss'lu bir zindan.
> - **Silahlar:** Pala, balta, tabanca, tüfek, çift namlulu ve bomba. Yeşil, mavi ve mor nadirlik seviyeleri var.
> - **Deniz savaşı:** Topları doldur, delikleri tamir et, suyu boşalt.
> - **Ahtapot Blackjack:** Kumar Koyu'nda kolları uzayan bir ahtapot krupiye var. Kasayı katla ya da hepsini kaybet.
> - **Rom:** Sarhoş olunca daha sert vurursun ama dümeni tutamazsın.
> - **Dükkân:** Gemiye, cana, zırha ve silahlara yükseltme al.
> - **Yakınlık sesli sohbeti:** Arkadaşının sesi uzaklaştıkça kısılır.
>
> **Diller:** Türkçe ve İngilizce. Oyun tarayıcının dilini seçer, ana menüden ya da Ayarlar'dan değiştirebilirsin. Farklı dilde oynayan arkadaşlar aynı odada oynayabilir.
>
> **Nasıl oynanır:** Tek başına "Denize aç" de. Arkadaşlarınla oynamak için biri "Oda kur" desin, 4 harfli kodu diğerlerine söylesin, onlar da kodu yazıp "Katıl"a bassın.
>
> **Kontroller:** WASD yürü · Fare bak / saldır / blok · E etkileşim · Q bırak · Z/C yelken açısı · 1–7 eşyalar · Tab eşya çarkı · B emote · M harita · T mikrofon · Esc menü
>
> Modeller: Quaternius "Pirate Kit" (CC0). Motor: three.js. Çok oyunculu bağlantı: Trystero (WebRTC).

### English

> **You owe Captain Barbarossa.** Pay an installment every day, or walk the plank. Sink the ship, and the run is over.
>
> HARAÇ is a 1–4 player first-person co-op pirate game that runs in your browser. Crew the ship together: raise the anchor, trim the sails, take the wheel. Raid islands, dig up treasure, fight skeletons, trade cannon fire with enemy pirates, and haul the loot back to port before sunset. The quota grows every day.
>
> - Real sailing with wind, sail trim and tacking
> - Five islands with different missions: a dig, a puzzle, a storm defense, a shark-camp raid and a dungeon with a boss
> - Cutlass, axe, pistol, rifle, double-barrel shotgun and bombs, in green, blue and purple rarities
> - Ship-to-ship cannon battles, leak repair and bailing water
> - Blackjack against an octopus dealer with stretchy arms
> - Rum: you hit harder, but you can't steer straight
> - Shop upgrades and proximity voice chat
>
> **Languages:** English and Turkish. The game picks your browser's language; switch any time from the main menu or Settings. Players in different languages can share the same room.
>
> **Multiplayer:** One player clicks "Create room" and shares the 4-letter code. The others type it in and click "Join".
>
> Models by Quaternius (Pirate Kit, CC0) · Built with three.js · P2P networking via Trystero

## 4. Dil desteği (geliştirici notu)

- Metinler kaynakta Türkçe yazılır ve `tr("…")` ile sarılır. İngilizce karşılıklar `build/i18n_en.py` içinde.
- Yeni metin ekledikten sonra şunu çalıştır:
  `node build/i18n-keys.mjs -v` (eksik çevirileri listeler), ardından `python3 build/i18n_en.py` (`js/lang-en.js` dosyasını üretir).
- Çevirisi olmayan metin oyunda Türkçe görünür; oyun çökmez.

## 5. Bilinen sınırlar (sayfaya "Known issues" olarak eklenebilir)

- **Bazı ağlarda bağlantı kurulmayabilir.** Çok oyunculu bağlantı sunucusuz ve oyuncular arası doğrudan kuruluyor. Bazı okul, şirket ya da mobil hotspot ağlarında oyuncular birbirine bağlanamayabilir. Çözümü TURN sunucusu eklemek.
- **İlk girişte izin gerekir.** Mikrofon için tarayıcı izin ister. İzin vermeden de oynanır.
- **Telefon ve tablet desteklenmiyor.**
- **Ortak odalar:** GitHub Pages sürümüyle itch sürümü aynı odaları kullanır. Farklı sitelerdeki oyuncular aynı kodla buluşabilir, ama ikisinin de aynı sürümde olması gerekir.
