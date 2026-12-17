// itch.io paketi: tüm JS'i (three.js, three-mesh-bvh, Trystero dahil) tek dosyada toplar,
// modelleri kopyalar ve yüklemeye hazır bir ZIP üretir.
// Kullanım:  cd build && npm install && npm run itch   →  build/dist/harac-itch-<sürüm>.zip
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(HERE, 'dist', 'harac');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ver = (html.match(/id="ver"[^>]*>v([\d.]+)/) || [, 'dev'])[1];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1) JS paketi
await build({
  entryPoints: [path.join(ROOT, 'js/main.js')],
  bundle: true, format: 'esm', target: 'es2022', minify: true, sourcemap: false,
  outfile: path.join(OUT, 'game.js'),
  nodePaths: [path.join(HERE, 'node_modules')],
  legalComments: 'eof',
  plugins: [{
    name: 'trystero-yerel',
    setup(b) {
      // net.js Trystero'yu CDN'den dinamik yüklüyor; pakette yerel kopyayı kullan
      b.onLoad({ filter: /js[\\/]net\.js$/ }, (a) => ({
        contents: fs.readFileSync(a.path, 'utf8').replace('await import(TRYSTERO)', "await import('trystero')"),
        loader: 'js', resolveDir: path.dirname(a.path),
      }));
    },
  }],
});

// 2) index.html: importmap'i kaldır, paketi bağla
let out = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
  .replace('<script type="module" src="js/main.js"></script>', '<script type="module" src="game.js"></script>');
if (out.includes('src="js/')) throw new Error('index.html hâlâ js/ klasörüne bağlı');
fs.writeFileSync(path.join(OUT, 'index.html'), out);

// 2b) yazı tipleri: Google Fonts yerine pakete göm (çevrimdışı/engelli ağlarda da aynı görünsün)
{
  const fdir = path.join(OUT, 'fonts'); fs.mkdirSync(fdir);
  let css = '';
  for (const [pkg, weights] of [['pirata-one', [400]], ['nunito', [600, 800, 900]]]) {
    for (const w of weights) {
      const src = fs.readFileSync(path.join(HERE, 'node_modules/@fontsource', pkg, `${w}.css`), 'utf8');
      for (const block of src.split('/*').slice(1)) {
        if (!/^\s*[\w-]+-(latin|latin-ext)-\d+-normal\s*\*\//.test(block)) continue;
        const face = block.slice(block.indexOf('@font-face'));
        const f2 = face.match(/url\(\.\/files\/([^)]+\.woff2)\)/)[1];
        fs.copyFileSync(path.join(HERE, 'node_modules/@fontsource', pkg, 'files', f2), path.join(fdir, f2));
        css += face.replace(/src:[^;]+;/, `src: url(fonts/${f2}) format('woff2');`).trim() + '\n';
      }
    }
  }
  const before = out;
  out = out.replace(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*/, '')
    .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/, `<style>\n${css}</style>`);
  if (out === before || out.includes('googleapis')) throw new Error('Google Fonts bağlantısı değiştirilemedi');
  fs.writeFileSync(path.join(OUT, 'index.html'), out);
}

// 3) modeller
fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });

// 4) itch kuralları: ≤1000 dosya, ≤500 MB, dosya başı ≤200 MB, yol ≤240 karakter
let n = 0, total = 0;
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f), s = fs.statSync(p);
    if (s.isDirectory()) walk(p);
    else { n++; total += s.size; if (s.size > 200e6) throw new Error('çok büyük: ' + p); if (path.relative(OUT, p).length > 240) throw new Error('yol uzun: ' + p); }
  }
})(OUT);
if (n > 1000 || total > 500e6) throw new Error(`itch sınırı aşıldı: ${n} dosya, ${(total / 1e6).toFixed(1)} MB`);

// 5) ZIP (index.html kökte)
const zip = path.join(HERE, 'dist', `harac-itch-v${ver}.zip`);
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-qr9', zip, '.'], { cwd: OUT });
console.log(`hazır: ${path.relative(ROOT, zip)} · ${n} dosya · ${(total / 1e6).toFixed(1)} MB açık · ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB zip`);
