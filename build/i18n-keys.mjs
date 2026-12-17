// Koddaki tüm t("...") anahtarlarını ve lang-en.js'de eksik olanları listeler.
import fs from 'node:fs'; import path from 'node:path';
import * as acorn from 'acorn'; import * as walk from 'acorn-walk';
const ROOT = path.resolve(import.meta.dirname, '..');
const keys = new Set();
for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
  if (!f.endsWith('.js') || f === 'lang-en.js') continue;
  const ast = acorn.parse(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' });
  walk.simple(ast, { CallExpression(n) { if (n.callee.name === 'tr' && n.arguments[0]?.type === 'Literal') keys.add(n.arguments[0].value); } });
}
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
for (const m of html.matchAll(/<(\w+)[^>]*?\sdata-i18n(?:="([^"]*)")?(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g)) keys.add(m[2] || m[3].trim());
for (const m of html.matchAll(/data-i18n-(?:ph|title)[^>]*?(?:placeholder|title)="([^"]+)"|(?:placeholder|title)="([^"]+)"[^>]*data-i18n-(?:ph|title)/g)) keys.add(m[1] || m[2]);
let have = {};
try { have = (await import(path.join(ROOT, 'js/lang-en.js') + '?' + Date.now())).EN; } catch { /* yok */ }
const missing = [...keys].filter((k) => !(k in have));
const unused = Object.keys(have).filter((k) => !keys.has(k));
fs.writeFileSync(path.join(import.meta.dirname, 'i18n-missing.json'), JSON.stringify(missing, null, 1));
fs.writeFileSync(path.join(import.meta.dirname, 'i18n-all.json'), JSON.stringify([...keys], null, 1));
console.log(`${keys.size} anahtar · ${missing.length} eksik · ${unused.length} kullanılmayan`);
if (process.argv.includes('-v')) { for (const k of missing) console.log('EKSİK', JSON.stringify(k)); for (const k of unused) console.log('FAZLA', JSON.stringify(k)); }
