# HARAÇ

Tefeci Mako'ya borcun var. Gün batana kadar 300 altın bul, yoksa iskeleden yürürsün.

Sea of Thieves'in gemi hissiyle Lethal Company tarzı kota döngüsünü birleştiren, tarayıcıda çalışan birinci şahıs korsan oyunu. Şu an tek oyunculu prototip; sıradaki adım 2–4 kişilik co-op ve proximity ses.

**Oyna:** https://cagricibuk.github.io/harac/

## Kontroller

| Tuş | Ne yapar |
|---|---|
| W A S D · Shift · Boşluk | Yürü · koş · zıpla / yüz |
| Fare | Bak (tıkla: fare kilidi) |
| E | Etkileşim (bazıları basılı tutulur: çapa, yelken, kazı, tamir) |
| Q | Elindekini bırak · elin boşsa atıl |
| 1 / 2 · sol tık · sağ tık | Pala / tabanca · saldır · blok (zamanında = parry) / nişan |
| M | Hazine haritası (sis perdeli) |
| V | 1. / 3. şahıs · dümendeyken geniş dümen kamerası |
| Esc | Menü |

## Sefer

1. İskeledeki Mako ile konuş, haritayı al.
2. Çapayı kaldır, yelkenleri aç, dümene geç.
3. Palmiye adasında X'i kaz (iskeletler uyanır), Kafatası adasında lanetli kafatasını kap (kafasız sahibi peşine düşer).
4. Ganimeti gemiye taşı, limana dön, Mako'ya teslim et.

Menüdeki **Dövüş testi** ayrı bir arenada pala, tabanca ve düşmanları denemek için.

## Teknik

- [three.js](https://threejs.org/) 0.170 + [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh), import map ile CDN'den; derleme adımı yok.
- Gerstner dalgalı deniz shader'ı, gemi-lokal kapsül karakter kontrolcüsü, iki kemikli IK ile birinci şahıs kollar, koddan üretilen stilize efektler ve WebAudio ile koddan üretilen geçici sesler.
- Yerelde çalıştırmak için herhangi bir statik sunucu yeter: `python3 -m http.server` ve `http://localhost:8000`.

## Varlıklar

3D modeller: [Quaternius — Pirate Kit](https://quaternius.com/) (CC0). Sesler şimdilik koddan üretiliyor.
