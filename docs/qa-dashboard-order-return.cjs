const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const dist=path.resolve(__dirname,'../dist');
assert.match(fs.readFileSync(path.join(dist,'index.html'),'utf8'),/https:\/\/fixture\.invalid/);
const out=path.resolve(process.env.NUOCDA_QA_OUTPUT||'/tmp/nuocda-jan02-evidence');fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{let p=new URL(req.url,'http://localhost').pathname;if(p.endsWith('/'))p+='index.html';const f=path.join(dist,p);if(!fs.existsSync(f)){res.writeHead(404);return res.end('missing')};res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))});
const user={id:'fixture-owner',email:'owner@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
const profile={id:user.id,full_name:'Chủ DEMO',role:'OWNER',is_active:true};
const jwt=['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+7200,role:'authenticated'})).toString('base64url'),'fixture'].join('.');
const sess={access_token:jwt,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user};
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const customer={id:'c1',name:'Khách DEMO',phone:'',address:'',note:'',is_active:true,reminder_days:[],opening_debt:0};
const product={id:'p1',sku:'P1',name:'Đá viên DEMO',unit:'Bao',price:25000,is_active:true,created_at:'2026-01-01'};
const order={id:'o1',code:'DH-DEMO-001',order_date:day+'T00:01:00+07:00',status:'active',total:50000,paid:0,note:'',customer_id:'c1',customers:{name:customer.name},items:[{product_id:'p1',product_name:product.name,unit:'Bao',quantity:2,unit_price:25000,line_total:50000}],logs:[]};
let updates=0,failSave=false;
const sampleOrders=[order,...Array.from({length:24},(_,i)=>({...order,id:'o'+(i+2),code:'DH-DEMO-'+String(i+2).padStart(3,'0'),total:(i+2)*25000,paid:i%2===0?25000:0,status:i%7===0?'cancelled':'active',customers:{name:'Khách DEMO '+(i+2)}}))];
const ledger=()=>({opening:0,entries:[{kind:'order',id:'o1',code:order.code,date:day,total:order.total,paid:0,increase:order.total,decrease:0}],products:[{product_name:product.name,quantity:2,unit:'Bao',total:order.total}],daily:[],order_count:1,sales_total:order.total});
function report(p){const from=p.p_from,to=p.p_to;const series=[];for(let t=Date.parse(from);t<=Date.parse(to);t+=86400000){const key=new Date(t).toISOString().slice(0,10);const revenue=from===to?50000:((series.length%7)+1)*650000;series.push({key,revenue,expenses:10000,payroll:0,profit:revenue-10000});}
 const revenue=series.reduce((s,r)=>s+r.revenue,0);
 return {summary:{revenue,collected:20000,expenses:10000,payroll:0,order_count:1,profit:revenue-10000,receivable:50000,payroll_open_months:[]},range:{from,to},by_customer:[{id:'c1',name:customer.name,debt:50000,revenue,order_count:1}],by_product:[{product_id:'p1',name:product.name,quantity:2,unit:'Bao',revenue}],granularity:'day',series};
}
async function route(ctx){
 await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='localhost'?r.continue():r.abort());
 await ctx.route('https://fixture.invalid/**',async r=>{
  const req=r.request(),url=new URL(req.url()),p=url.pathname,method=req.method();let args={};try{args=req.postDataJSON()??{}}catch{}
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','access-control-expose-headers':'content-range','content-type':'application/json','content-range':'0-0/1'};
  if(method==='OPTIONS')return r.fulfill({status:204,headers});
  let data=[];
  if(p.endsWith('/user'))data=user;else if(p.endsWith('/profiles'))data=profile;else if(p.endsWith('/token'))data=sess;
  else if(p.endsWith('/customers'))data=customer;
  else if(p.endsWith('/customer_prices'))data=[{product_id:'p1',price:25000,visible_in_pos:true}];
  else if(p.endsWith('/orders')){
   let rows=sampleOrders;
   const filter=url.searchParams.get('code'),status=url.searchParams.get('status'),cust=url.searchParams.get('customer_id');
   if(filter)rows=rows.filter(o=>o.code.toLowerCase().includes(filter.replace(/^ilike\.%|%$/g,'').toLowerCase()));
   if(status)rows=rows.filter(o=>status==='eq.'+o.status);
   if(cust)rows=rows.filter(o=>cust==='eq.'+o.customer_id);
   const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||10);
   data=rows.slice(offset,offset+limit);headers['content-range']=rows.length?offset+'-'+(offset+data.length-1)+'/'+rows.length:'*/0';
  }
  else if(p.endsWith('/customer_balances'))data=[{customer_id:'c1',balance:50000}];
  else if(p.endsWith('/v8_list_delta')){const row=args.p_kind==='products'?product:customer;data={ids:[row.id],changed:[{row,version:'a'.repeat(64)}]};}
  else if(p.endsWith('/report_overview'))data=report(args);
  else if(p.endsWith('/cashbook_overview'))data={totals:{in:123000,out:17000},rows:[],count:0};
  else if(p.endsWith('/v8_attendance'))data={emps:[],recs:[],locks:[]};
  else if(p.endsWith('/v7_home_schedule'))data={pay:{day:0,count:0},due:0};
  else if(p.endsWith('/v8_order_detail'))data=order;
  else if(p.endsWith('/customer_debt_workspace')||p.endsWith('/customer_ledger'))data=ledger();
  else if(p.endsWith('/update_order')||p.endsWith('/change_order_day')){
   if(failSave)return r.fulfill({status:400,headers,body:JSON.stringify({message:'Fixture save failed',code:'P0001'})});
   updates++;data={id:order.id,code:order.code,total:order.total,paid:0};
  }
  return r.fulfill({status:200,headers,body:JSON.stringify(data)});
 });
}
async function setup(b,width){let c=await b.newContext({viewport:{width,height:width<500?844:1000},serviceWorkers:'block'});await route(c);await c.addInitScript(({profile,sess})=>{localStorage.setItem('lexuan-profile',JSON.stringify(profile));localStorage.setItem('sb-fixture-auth-token',JSON.stringify(sess));},{profile,sess});return c;}
const base='http://localhost:5178';
(async()=>{await new Promise(r=>server.listen(5178,r));const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});let checks=0;
 try{
 for(const width of [320,390,1280,1920]){
  const c=await setup(b,width);
  for(const entry of ['/','/v2/']){
   const p=await c.newPage();p.on('pageerror',e=>console.log('pageerror',e.message));
   await p.goto(base+entry+'#/');await p.locator('.home-metric-value').first().waitFor();await p.locator('.home-chart').waitFor();
   const heightBefore=await p.locator('.home-chart').evaluate(e=>e.getBoundingClientRect().height);const cardBefore=await p.locator('.home-revenue-panel').evaluate(e=>e.getBoundingClientRect().height);await p.locator('.home-recent-row').first().waitFor();await p.locator('[data-home-cash] a').waitFor();assert.match(await p.locator('[data-home-cash]').innerText(),/123[.]000/);if(entry==='/'&&width===1280)await p.screenshot({path:path.join(out,'home-month-1280.png'),fullPage:true});await p.locator('[data-home-period]').selectOption('lastmonth');
   await p.waitForFunction(()=>document.querySelectorAll('.home-chart-bar').length>=28);
   assert.equal(await p.locator('.home-rank-list').count(),2);
   const chartHeight=()=>p.locator('.home-chart').evaluate(e=>e.getBoundingClientRect().height);const cardHeight=()=>p.locator('.home-revenue-panel').evaluate(e=>e.getBoundingClientRect().height);
   assert.equal(await chartHeight(),heightBefore,'month vs lastmonth chart height '+width);assert.ok(Math.abs(await cardHeight()-cardBefore)<=1,'month vs lastmonth panel height '+width);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'page overflows '+width);
   await p.screenshot({path:path.join(out,entry==='/v2/'?'v2-'+width+'.png':'home-'+width+'.png'),fullPage:true});
   await p.locator('[data-home-group=weekday]').click();
   assert.equal(await p.locator('.home-chart-bar').count(),7);assert.equal(await chartHeight(),heightBefore);assert.ok(Math.abs(await cardHeight()-cardBefore)<=1);
   await p.locator('[data-home-group=day]').click();await p.locator('[data-home-period]').selectOption('7d');await p.waitForFunction(()=>document.querySelectorAll('.home-chart-bar').length===7);assert.equal(await chartHeight(),heightBefore);assert.ok(Math.abs(await cardHeight()-cardBefore)<=1);
   await p.locator('[data-home-product-metric]').selectOption('quantity');
   assert.match(await p.locator('[data-home-products]').innerText(),/2 Bao/);
   if(entry==='/'&&width===1280){await p.setViewportSize({width:390,height:844});await p.waitForFunction(()=>document.querySelector('.home-chart')?.getBoundingClientRect().height===200);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.setViewportSize({width:1280,height:1000});await p.waitForFunction(()=>document.querySelector('.home-chart')?.getBoundingClientRect().height===242);}await p.close();checks++;
  }
  await c.close();
 }
 for(const width of [320,390,1024,1280,1920]){
  const ctx=await setup(b,width);for(const entry of ['/','/v2/']){
   const pg=await ctx.newPage();await pg.goto(base+entry+'#/don-hang');await pg.locator('a[href="#/don-hang/o1"]').waitFor();
   assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   if(width>=1050){const rail=await pg.locator('.retail-order-sidebar').boundingBox(), table=await pg.locator('.retail-order-results').boundingBox();assert.ok(rail.x+rail.width<=table.x+1);assert.equal(await pg.locator('.retail-order-subtotal').count(),1);}
   else {assert.equal(await pg.locator('[data-filter-panel]').isVisible(),false);await pg.locator('[data-filter-toggle]').click();assert.equal(await pg.locator('[data-filter-panel]').isVisible(),true);await pg.locator('[data-filter-toggle]').click();}
   await pg.screenshot({path:path.join(out,(entry==='/v2/'?'v2-orders-':'orders-')+width+'.png'),fullPage:true});
   const query=pg.locator('[data-search]');await query.fill('DH-DEMO-025');await query.press('Enter');await pg.locator('a[href="#/don-hang/o25"]').waitFor();assert.equal(await pg.locator('[data-count]').innerText(),'1 đơn');
   await query.fill('NONE');await query.press('Enter');await pg.getByText('Không có đơn nào trong khoảng này').waitFor();
   await query.fill('');await query.press('Enter');await pg.locator('a[href="#/don-hang/o1"]').waitFor();
   await pg.locator('[data-page-to=last]').click();await pg.locator('a[href="#/don-hang/o25"]').waitFor();assert.match(await pg.locator('[data-pager]').innerText(),/3 \/ 3/);
   await pg.locator('[data-page-to=first]').click();await pg.locator('a[href="#/don-hang/o1"]').waitFor();assert.match(await pg.locator('[data-pager]').innerText(),/1 \/ 3/);
   await pg.close();checks++;
  }await ctx.close();
 }
 const c=await setup(b,1280),p=await c.newPage();p.on('pageerror',e=>console.log('pageerror',e.message));
 async function openDebt(){await p.goto(base+'/#/khach-hang/c1/cong-no');const link=p.locator('a[href="#/khach-hang/c1/cong-no/don-hang/o1"]');await link.waitFor();await link.click();await p.locator('[data-edit]').waitFor();assert.equal(await p.locator('[data-header-back]').getAttribute('href'),'#/khach-hang/c1/cong-no');}
 async function openOrders(){await p.goto(base+'/#/don-hang');const link=p.locator('a[href="#/don-hang/o1"]');await link.waitFor();await link.click();await p.locator('[data-edit]').waitFor();}
 async function edit(){await p.locator('[data-edit]').click();await p.locator('.pos-tile').first().waitFor();const debt=p.locator('[data-act="debt"]');if(await debt.count())await debt.click();else await p.getByRole('button',{name:/Ghi nợ hết/}).click();await p.locator('[data-act="save"]').click();}
 await openDebt();await p.reload();await p.locator('[data-edit]').waitFor();await edit();await p.waitForURL('**/#/khach-hang/c1/cong-no');assert.equal(updates,1);await p.locator('[data-ledger-list]').waitFor();checks++;
 await openOrders();await edit();await p.waitForURL('**/#/don-hang');assert.equal(updates,2);checks++;
 await openDebt();failSave=true;await edit();await p.locator('[data-error]:not(.hidden)').waitFor();assert.match(p.url(),/cong-no\/don-hang\/o1$/);assert.equal(updates,2);failSave=false;checks++;
 await p.locator('.modal-panel [data-close]').first().click();await p.locator('.modal-panel').waitFor({state:'hidden'});
 await openDebt();await p.locator('[data-edit-day]').click();const yesterday=new Date(Date.parse(day)-86400000).toISOString().slice(0,10).split('-').reverse().join('/');await p.locator('.modal-panel input[type=text]').fill(yesterday);await p.locator('.modal-panel [data-submit]').click();await p.waitForURL('**/#/khach-hang/c1/cong-no');assert.equal(updates,3);checks++;
 await c.close();console.log('PASS',checks,'browser scenarios');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
