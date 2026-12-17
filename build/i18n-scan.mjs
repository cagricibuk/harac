// Kaynakta kullanıcıya görünen metin adaylarını listeler (dil desteği için).
import fs from 'node:fs'; import path from 'node:path';
import * as acorn from 'acorn'; import * as walk from 'acorn-walk';
const ROOT = path.resolve(import.meta.dirname, '..');
const files = process.argv.slice(2);
const TR = /[çğıöşüÇĞİÖŞÜ]/;
const out = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const push = (n, text, kind) => out.push({ f, line: n.loc.start.line, s: n.start, e: n.end, kind, text });
  walk.ancestor(ast, {
    Literal(n, st) {
      if (typeof n.value !== 'string') return;
      const v = n.value; const par = st[st.length - 2];
      if (par?.type === 'ImportDeclaration' || par?.type === 'ExportAllDeclaration') return;
      if (par?.type === 'Property' && par.key === n) return;
      if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]{2}/.test(v)) return;
      if (/^(Key|Digit|Arrow|Shift|Space|Escape|Tab|Enter)/.test(v) && !v.includes(' ')) return;
      if (/^[#.]?[a-z][\w-]*$/.test(v) && !TR.test(v)) return; // id, css sınıfı, iç kod
      if (/^(Characters|Environment|Prop|Weapon|UI|Ship)_/.test(v)) return;
      if (/^#[0-9a-f]{3,8}$/i.test(v) || /^(rgba?|hsl)/.test(v)) return;
      if (/^[\w./-]+\.(js|json|glb|gltf|png|jpg|css)$/.test(v)) return;
      if (/^(Idle|Walk|Run|Jump|Sword|Wave|Yes|No|Punch|Duck|Death|Swim)/.test(v) && !v.includes(' ')) return;
      push(n, v, 'lit');
    },
    TemplateLiteral(n, st) {
      const raw = n.quasis.map((q) => q.value.cooked).join('{}');
      if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]{2}/.test(raw.replace(/<[^>]+>/g, ''))) return;
      push(n, raw, 'tpl');
    },
  });
}
fs.writeFileSync(path.join(import.meta.dirname, 'i18n-candidates.json'), JSON.stringify(out, null, 0));
console.log(out.length, 'aday');
