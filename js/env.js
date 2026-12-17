// itch.io gibi bir sayfanın içine gömülü mü?
export const EMBED = (() => { try { return window.top !== window.self || /itch\.(zone|io)$/.test(location.hostname); } catch { return true; } })();
// iframe'de clipboard izni olmayabilir: eski yöntemle yedekle
export function copyText(t) {
  return (navigator.clipboard?.writeText(t) ?? Promise.reject()).catch(() => new Promise((res, rej) => {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* yok */ } ta.remove(); ok ? res() : rej();
  }));
}
