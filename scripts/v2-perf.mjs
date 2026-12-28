import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';

export function staticPreloads(outputs, entry) {
  const seen = new Set([entry]);
  function visit(file) {
    for (const im of outputs[file]?.imports ?? []) {
      if (im.external || im.kind !== 'import-statement' || !outputs[im.path] || seen.has(im.path)) continue;
      seen.add(im.path); visit(im.path);
    }
  }
  visit(entry); return [...seen].slice(1);
}
const hash = value => createHash('sha256').update(value).digest('hex').slice(0,20);
export function optimizeV2Scripts(dist, outputs, entry) {
  const file = resolve(dist,'v2/index.html');
  const input = readFileSync(resolve(dist,'assets/app.js'));
  const name = `app-v2-${hash(input)}.js`;
  writeFileSync(resolve(dist,'assets',name),input);
  const paths=staticPreloads(outputs,entry).map(p=>'/'+relative(dist,resolve(p)).replaceAll('\\','/'));
  if(paths.some(p=>!p.startsWith('/assets/chunks/')))throw Error('Unexpected V2 static dependency');
  const html = readFileSync(file,'utf8').replace(/\/assets\/app\.js\?v=[^" ]+/g,`/assets/${name}`);
  const preload=paths.map(p=>`  <link rel="modulepreload" href="${p}" />`).join('\n');
  writeFileSync(file,html.replace('</head>',`${preload}\n  </head>`));
  console.log('[v2-perf] static dependencies preloaded:',paths.length);
}
export function optimizeV2Css(dist) {
  const file=resolve(dist,'v2/index.html');
  const css=Buffer.concat([readFileSync(resolve(dist,'assets/app.css')),Buffer.from('\n'),readFileSync(resolve(dist,'assets/v2.css'))]);
  const name=`app-v2-${hash(css)}.css`;
  writeFileSync(resolve(dist,'assets',name),css);
  const html=readFileSync(file,'utf8');
  writeFileSync(file,html.replace(/\/assets\/app\.css\?v=[^" ]+/g,`/assets/${name}`).replace(/^\s*<link rel="stylesheet" href="\/assets\/v2\.css\?v=[^" ]+" \/>\n/m,''));
  console.log('[v2-perf] one stylesheet:',name,css.length,'bytes');
}
if(process.argv[2]==='--css') optimizeV2Css(resolve(import.meta.dirname,'../dist'));
