import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { staticPreloads, optimizeV2Scripts, optimizeV2Css } from '../scripts/v2-perf.mjs';

test('only static module graph loaded, no duplicate, no dynamic or external imports',()=>{
  const imp=(path,kind='import-statement',external=false)=>({path,kind,external});
  const graph={entry:{imports:[imp('a'),imp('b'),imp('lazy','dynamic-import'),imp('external','import-statement',true)]},a:{imports:[imp('b'),imp('entry')]},b:{},lazy:{},external:{}};
  assert.deepEqual(staticPreloads(graph,'entry'),['a','b']);
});
test('root and retail combine their own exact CSS and share hashed JS',()=>{
  const dir=mkdtempSync(join(tmpdir(),'nuocda-perf-'));
  try {
    mkdirSync(join(dir,'assets/chunks'),{recursive:true});mkdirSync(join(dir,'v2'));
    const index='<head>\n<link rel="modulepreload" href="/assets/app.js?v=old" />\n<link rel="stylesheet" href="/assets/app.css?v=old" />\n</head><script type="module" src="/assets/app.js?v=old"></script>';
    writeFileSync(join(dir,'index.html'),index.replace('</head>','<link rel="stylesheet" href="/assets/v2.css?v=old" />\n</head>'));writeFileSync(join(dir,'v2/index.html'),index.replace('</head>','<link rel="stylesheet" href="/assets/retail.css?v=old" />\n</head>'));
    const js='import "./chunks/a.js";', css='body{color:red}',v2='.lexuan-v2 body{color:blue}';
    writeFileSync(join(dir,'assets/app.js'),js);writeFileSync(join(dir,'assets/app.css'),css);writeFileSync(join(dir,'assets/v2.css'),v2);const retail='.lexuan-retail body{color:navy}';writeFileSync(join(dir,'assets/retail.css'),retail);
    const entry=relative(process.cwd(),join(dir,'assets/app.js')),dep=relative(process.cwd(),join(dir,'assets/chunks/a.js'));
    optimizeV2Scripts(dir,{[entry]:{imports:[{kind:'import-statement',path:dep}]},[dep]:{}},entry);optimizeV2Css(dir);
    const html=readFileSync(join(dir,'v2/index.html'),'utf8');const files=readdirSync(join(dir,'assets')).filter(f=>f.startsWith('app-v2-'));
    assert.equal(files.length,3);assert.equal(readFileSync(join(dir,'assets',files.find(f=>f.endsWith('.js'))),'utf8'),js);
    const cssFile=markup=>markup.match(/href="\/assets\/(app-v2-[a-f0-9]+\.css)"/)[1];
    const root=readFileSync(join(dir,'index.html'),'utf8');
    assert.equal(readFileSync(join(dir,'assets',cssFile(root)),'utf8'),css+'\n'+v2);assert.equal(readFileSync(join(dir,'assets',cssFile(html)),'utf8'),css+'\n'+retail);
    // Promotion: both root and /v2/ may select the same retail overlay.
    writeFileSync(join(dir,'index.html'),index.replace('</head>','<link rel="stylesheet" href="/assets/retail.css?v=old" />\n</head>'));
    writeFileSync(join(dir,'v2/index.html'),index.replace('</head>','<link rel="stylesheet" href="/assets/retail.css?v=old" />\n</head>'));
    optimizeV2Css(dir);
    assert.equal(cssFile(readFileSync(join(dir,'index.html'),'utf8')),cssFile(readFileSync(join(dir,'v2/index.html'),'utf8')));
    for(const markup of [root,html]){assert.match(markup,/href="\/assets\/chunks\/a.js"/);assert.doesNotMatch(markup,/\/assets\/(retail\.css|v2\.css|app\.css|app\.js)\?/);}

  }finally{rmSync(dir,{recursive:true,force:true});}
});
