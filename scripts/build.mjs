// Build site tĩnh vào thư mục dist/.
//   npm run build  -> build 1 lần (Cloudflare Pages dùng lệnh này)
//   npm run dev    -> chạy thử ở máy: http://localhost:5173 (tự build lại khi sửa file)
// Cấu hình Supabase đọc từ biến môi trường hoặc file .env (xem .env.example).
import { build, context } from 'esbuild';
import { optimizeV2Scripts } from './v2-perf.mjs';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const serve = process.argv.includes('--serve');

function loadEnvFile() {
  const file = resolve(root, '.env');
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const env = { ...loadEnvFile(), ...process.env };
const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`\n[build] Thiếu biến môi trường: ${missing.join(', ')}`);
  console.error('[build] Ở máy: tạo file .env theo mẫu .env.example. Trên Cloudflare: Settings > Variables.\n');
  process.exit(1);
}

const version = Date.now().toString(36);

function copyStatic() {
  mkdirSync(resolve(dist, 'assets'), { recursive: true });
  const html = readFileSync(resolve(root, 'index.html'), 'utf8')
    .replaceAll('__BUILD_VERSION__', version)
    .replaceAll('__SUPABASE_ORIGIN__', new URL(env.SUPABASE_URL).origin);
  if (existsSync(resolve(root, 'public'))) cpSync(resolve(root, 'public'), dist, { recursive: true });
  // Owner-approved Retail V2 is now the official root presentation; /v2/ remains compatible.
  const themed = (cls, color, css) => html.replace('<html lang="vi">', `<html lang="vi" class="${cls}">`)
    .replace('content="#eaf4fc"', `content="${color}"`)
    .replace('</head>', `  <link rel="stylesheet" href="/assets/${css}?v=${version}" />\n  </head>`);
  writeFileSync(resolve(dist, 'index.html'), themed('lexuan-retail','#f4f5f7','retail.css'));
  mkdirSync(resolve(dist, 'v2'), { recursive: true });
  writeFileSync(resolve(dist, 'v2/index.html'), themed('lexuan-retail','#f4f5f7','retail.css')
    .replace('href="/manifest.webmanifest"', 'href="/v2/manifest.webmanifest"'));
  // Mỗi bản build có mã riêng để service worker bỏ bộ nhớ đệm cũ
  const sw = resolve(dist, 'sw.js');
  if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replaceAll('__BUILD_VERSION__', version));
}

const options = {
  // Chia nhỏ mã (code splitting): app.js chỉ chứa phần khởi động; mỗi trang + thư viện Supabase
  // nằm ở file riêng trong assets/chunks/ (tên có mã băm -> trình duyệt nhớ lâu, đổi nội dung là đổi tên).
  entryPoints: { app: resolve(root, 'src/main.js') },
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2020',
  minify: !serve,
  sourcemap: serve,
  outdir: resolve(dist, 'assets'),
  chunkNames: 'chunks/[name]-[hash]',
  define: {
    __SUPABASE_URL__: JSON.stringify(env.SUPABASE_URL),
    __SUPABASE_ANON_KEY__: JSON.stringify(env.SUPABASE_ANON_KEY),
  },
  logLevel: 'info',
};

rmSync(dist, { recursive: true, force: true });
copyStatic();

if (serve) {
  const css = spawn('tailwindcss', ['-i', 'src/styles.css', '-o', 'dist/assets/app.css', '--watch'], {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  process.on('exit', () => css.kill());
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: dist, port: 5173 });
  console.log(`\n[dev] Mở http://localhost:${port}\n`);
} else {
  const result = await build({ ...options, metafile: true });
  const entry = Object.keys(result.metafile.outputs).find(p => p.endsWith('/assets/app.js'));
  if (!entry) throw Error('Missing V2 entry');
  optimizeV2Scripts(dist, result.metafile.outputs, entry);
  // Build-only audit: dynamic imports included; never delete test-only or external entry points automatically.
  const used = new Set(Object.keys(result.metafile.inputs).map(p => resolve(p)));
  function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = resolve(dir, entry.name);
      return entry.isDirectory() ? walk(path) : entry.isFile() && /\.(?:m?js|ts)$/.test(path) ? [path] : [];
    });
  }
  const sources = walk(resolve(root, 'src'));
  const unbundled = sources.filter(p => !used.has(p)).map(p => relative(root, p).replaceAll('\\', '/'));
  const bytes = Object.entries(result.metafile.outputs).reduce((sum, [path, out]) => sum + (path.endsWith('.js') ? out.bytes : 0), 0);
  console.log('[unslop-audit] ' + JSON.stringify({ sourceFiles: sources.length, bundledSourceFiles: sources.length - unbundled.length, unbundled, jsBytes: bytes }));
  // R04: conservative source inventory. Candidates are evidence for review, never automatic deletions.
  const sourceText = sources.map(path => ({ path: relative(root, path).replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }));
  const testText = existsSync(resolve(root, 'tests')) ? walk(resolve(root, 'tests')).map(p => readFileSync(p, 'utf8')).join('\n') : '';
  const names = (text, name) => (text.match(new RegExp('\\b' + name + '\\b', 'g')) || []).length;
  const exportCandidates = [], localCandidates = [];
  for (const file of sourceText) {
    const other = sourceText.filter(f => f !== file).map(f => f.text).join('\n');
    for (const match of file.text.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\b/gm)) {
      const name = match[1];
      if (!names(other, name)) exportCandidates.push({ file: file.path, name, localRefs: names(file.text, name) - 1, testRefs: names(testText, name) });
    }
    for (const match of file.text.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)) {
      if (names(file.text, match[1]) === 1) localCandidates.push({ file: file.path, name: match[1] });
    }
  }
  function allFiles(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = resolve(dir, entry.name);
      return entry.isDirectory() ? allFiles(path) : entry.isFile() ? [path] : [];
    });
  }
  const publicDir = resolve(root, 'public');
  const publicFiles = existsSync(publicDir) ? allFiles(publicDir) : [];
  const runtimeText = sourceText.map(f => f.text).join('\n') + '\n' + readFileSync(resolve(root, 'index.html'), 'utf8') + '\n' + readFileSync(resolve(root, 'src/styles.css'), 'utf8') + '\n' + publicFiles.filter(p => /\.(?:js|json|webmanifest|html|css|txt)$/i.test(p) && !p.endsWith('.map')).map(p => readFileSync(p, 'utf8')).join('\n');
  const assetCandidates = publicFiles.filter(p => /\.(?:png|jpe?g|webp|svg|ico|woff2?|ttf|gif|avif)$/i.test(p)).map(p => relative(publicDir, p).replaceAll('\\', '/')).filter(p => !runtimeText.includes(p) && !runtimeText.includes(p.split('/').at(-1)));
  const ui = sourceText.find(f => f.path === 'src/lib/ui.js')?.text ?? '';
  const iconBlock = ui.match(/const ICON_PATHS = \{([\s\S]*?)\n\};/)?.[1] ?? '';
  const iconNames = [...iconBlock.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/gm)].map(m => m[1]);
  const iconCandidates = iconNames.filter(name => !runtimeText.includes("'" + name + "'") && !runtimeText.includes('"' + name + '"'));
  console.log('[unslop-r04-exports] ' + JSON.stringify(exportCandidates));
  console.log('[unslop-r04-locals] ' + JSON.stringify(localCandidates));
  console.log('[unslop-r04-assets] ' + JSON.stringify({ publicFiles: publicFiles.map(p => relative(publicDir, p).replaceAll('\\', '/')), assetCandidates, iconNames: iconNames.length, iconCandidates }));

}
