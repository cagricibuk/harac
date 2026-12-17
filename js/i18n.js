// Dil desteği: kaynakta metinler Türkçe yazılır, t() seçili dile çevirir.
// Anahtar = Türkçe metnin kendisi; {0}, {1}… yer tutucuları sırayla doldurulur.
import { EN } from './lang-en.js';

const pick = () => {
  try { const s = localStorage.getItem('harac-lang'); if (s === 'tr' || s === 'en') return s; } catch { /* yok */ }
  return /^tr\b/i.test(navigator.language || '') ? 'tr' : 'en';
};
export const LANG = pick();
document.documentElement.lang = LANG;

const miss = new Set();
export function tr(key, ...a) {
  let s = key;
  if (LANG === 'en') {
    const e = EN[key];
    if (e === undefined) { if (!miss.has(key)) { miss.add(key); (globalThis.__i18nMiss ||= []).push(key); } }
    else s = e;
  }
  return a.length ? s.replace(/\{(\d+)\}/g, (m, i) => (a[+i] ?? '')) : s;
}
export function setLang(l) { try { localStorage.setItem('harac-lang', l); } catch { /* yok */ } location.reload(); }

// index.html'deki sabit metinler: data-i18n="anahtar" ya da öğenin kendi Türkçe içeriği
export function translateDom(root = document) {
  if (LANG === 'tr') return;
  for (const el of root.querySelectorAll('[data-i18n]')) el.innerHTML = tr(el.dataset.i18n || el.innerHTML.trim());
  for (const el of root.querySelectorAll('[data-i18n-ph]')) el.placeholder = tr(el.placeholder);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = tr(el.title);
}
