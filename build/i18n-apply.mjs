// Seçilen adayları t(...) ile sarar. Kullanım: node i18n-apply.mjs <hariç tutulacak indeksler...>
import fs from 'node:fs'; import path from 'node:path';
import * as acorn from 'acorn'; import * as walk from 'acorn-walk'; import MagicString from 'magic-string';
const ROOT = path.resolve(import.meta.dirname, '..');
const cand = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'i18n-candidates.json'), 'utf8'));
const skip = new Set(process.argv.slice(2).flatMap((x) => { const [a, b] = x.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; }));
const byFile = {};
cand.forEach((c, i) => { if (!skip.has(i)) (byFile[c.f] ||= []).push(c); });
for (const [f, list] of Object.entries(byFile)) {
  const p = path.join(ROOT, f), src = fs.readFileSync(p, 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const nodes = new Map();
  walk.full(ast, (n) => { if (n.type === 'Literal' || n.type === 'TemplateLiteral') nodes.set(n.start + ':' + n.end, n); });
  const ms = new MagicString(src);
  // içten dışa: küçük aralıklar önce
  list.sort((a, b) => (a.e - a.s) - (b.e - b.s));
  for (const c of list) {
    const n = nodes.get(c.s + ':' + c.e);
    if (n.type === 'Literal') { ms.overwrite(n.start, n.end, `t(${JSON.stringify(n.value)})`); continue; }
    let key = '', args = [];
    n.quasis.forEach((q, i) => { key += q.value.cooked; if (i < n.expressions.length) { key += `{${i}}`; args.push(ms.slice(n.expressions[i].start, n.expressions[i].end)); } });
    ms.overwrite(n.start, n.end, `t(${JSON.stringify(key)}${args.map((a) => ', ' + a).join('')})`);
  }
  let out = ms.toString();
  if (!/import \{ t \} from '\.\/i18n\.js'/.test(out)) {
    const m = out.match(/^(import[^\n]*\n)+/m);
    const at = m ? m.index + m[0].length : 0;
    out = out.slice(0, at) + "import { t } from './i18n.js';\n" + out.slice(at);
  }
  fs.writeFileSync(p, out);
  console.log(f, list.length);
}
