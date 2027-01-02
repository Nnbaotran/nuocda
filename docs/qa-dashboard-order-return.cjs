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
const customerList=[customer,...Array.from({length:17},(_,i)=>({...customer,id:'c'+(i+2),name:'Khách DEMO '+String(i+2).padStart(2,'0'),phone:'09000000'+String(i+2).padStart(2,'0'),address:'Địa chỉ DEMO',is_active:(i+2)%5!==0}))];
const employees=Array.from({length:17},(_,i)=>({id:'e'+(i+1),name:'Nhân viên DEMO '+String(i+1).padStart(2,'0'),phone:'09010000'+String(i+1).padStart(2,'0'),position:i%2?'Giao hàng':'Bán hàng',salary_type:i%2?'daily':'monthly',salary_amount:i%2?300000:6000000,note:'',is_active:(i+1)%5!==0}));
const employeeRows=employees.map((e,i)=>({employee_id:e.id,employee_name:e.name,salary_type:e.salary_type,salary_amount:e.salary_amount,can_close:e.is_active,period_start:day.slice(0,7)+'-01',period_end:day,net_pay:1200000+i*1000,advance_amount:i===0?200000:0,carry_in:0,work_units:2,base_pay:1400000,bonus:0,penalty:0}));
const attendanceRows=[{employee_id:'e1',work_date:day,status:'present',units:1},{employee_id:'e2',work_date:day,status:'half',units:.5}];
let advanceWrites=0,employeeWrites=0;const expenseWrites=[],allocationWrites=[],manualWrites=[];
const product={id:'p1',sku:'P1',name:'Đá viên DEMO',unit:'Bao',price:25000,is_active:true,created_at:'2026-01-01'};
const order={id:'o1',code:'DH-DEMO-001',order_date:day+'T00:01:00+07:00',status:'active',total:50000,paid:0,note:'',customer_id:'c1',customers:{name:customer.name},items:[{product_id:'p1',product_name:product.name,unit:'Bao',quantity:2,unit_price:25000,line_total:50000}],logs:[]};
let updates=0,failSave=false;
const sampleOrders=[order,...Array.from({length:24},(_,i)=>({...order,id:'o'+(i+2),code:'DH-DEMO-'+String(i+2).padStart(3,'0'),total:(i+2)*25000,paid:i%2===0?25000:0,status:i%7===0?'cancelled':'active',customers:{name:'Khách DEMO '+(i+2)}}))];
const ledger=()=>({opening:0,entries:[{kind:'order',id:'o1',code:order.code,date:day,total:order.total,paid:0,increase:order.total,decrease:0}],products:[{product_name:product.name,quantity:2,unit:'Bao',total:order.total}],daily:[],order_count:1,sales_total:order.total});
function report(p){const from=p.p_from??day,to=p.p_to??day,payroll=p.p_include_payroll?5000:0;const series=[];for(let t=Date.parse(from);t<=Date.parse(to);t+=86400000){const key=new Date(t).toISOString().slice(0,10);const revenue=from===to?50000:((series.length%7)+1)*650000;series.push({key,revenue,expenses:10000,payroll,profit:revenue-10000-payroll});}
 const revenue=series.reduce((s,r)=>s+r.revenue,0);
 return {summary:{revenue,collected:20000,expenses:10000,payroll,order_count:1,profit:revenue-10000-payroll,receivable:50000,payroll_open_months:[]},range:{from,to},by_customer:[{id:'c1',name:customer.name,debt:50000,revenue,order_count:1},...(p.p_from==null?[{id:'c2',name:'Khách DEMO 02',debt:-10000,revenue:20000,order_count:1}]:[])],by_product:[{product_id:'p1',name:product.name,quantity:2,unit:'Bao',revenue}],granularity:'day',series};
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
  else if(p.endsWith('/employees')){if(method==='PATCH'){employeeWrites++;data={id:'e1'};}else data=employees;}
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
  else if(p.endsWith('/customer_balances'))data=customerList.map(c=>({customer_id:c.id,balance:c.id==='c1'?50000:c.id==='c2'?-10000:0}));
  else if(p.endsWith('/v8_list_delta')){const rows=args.p_kind==='products'?[product]:customerList;data={ids:rows.map(row=>row.id),changed:rows.map(row=>({row,version:'a'.repeat(64)}))};}
  else if(p.endsWith('/report_overview'))data=report(args);
  else if(p.endsWith('/cashbook_overview')){
   const rows=[{kind:'manual_in',source_id:'m1',event_date:day,amount:123000,label:'Thu khác DEMO',account:'cash'},{kind:'expense',source_id:'m2',event_date:day,amount:-17000,label:'Chi phí · electricity · DEMO',account:'bank'},{kind:'manual_transfer',source_id:'m3',event_date:day,amount:-10000,label:'Chuyển quỹ',account:'cash'},{kind:'manual_transfer_in',source_id:'m3',event_date:day,amount:10000,label:'Chuyển quỹ',account:'bank'}];
   data={opening:{start_on:day.slice(0,7)+'-01',cash:100000,bank:200000},balances:{cash:213000,bank:193000,unassigned_net:0,unassigned_count:0},totals:{in:123000,out:17000,net:106000,unassigned_count:0},rows,count:rows.length};}
  else if(p.endsWith('/expenses')&&method==='POST'){expenseWrites.push(args);data=null;}
  else if(p.endsWith('/cashbook_classify')){allocationWrites.push(args);data=null;}
  else if(p.endsWith('/cashbook_add')){manualWrites.push(args);data=null;}
  else if(p.endsWith('/v8_attendance'))data={emps:employees,recs:attendanceRows,locks:[]};
  else if(p.endsWith('/v8_payroll'))data={rows:employeeRows,adjustments:[],advances:[{id:'a1',employee_id:'e1',paid_on:day,effective_date:day,amount:200000,employees:{name:employees[0].name}}],locks:[]};
  else if(p.endsWith('/record_salary_advance_on')){advanceWrites++;data={id:'new-advance'};}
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
 for(const width of [320,390,430,1280,1920]){
  const ctx=await setup(b,width);
  for(const entry of ['/','/v2/']){
   const pg=await ctx.newPage();await pg.goto(base+entry+'#/khach-hang');await pg.locator('.customer-directory [data-list] a[href="#/khach-hang/c1"]').waitFor();
   await pg.waitForFunction(()=>document.querySelector('[data-directory-stats]').innerText.includes('50.000'));
   assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.match(await pg.locator('[data-directory-stats]').innerText(),/18/);
   assert.equal(await pg.getByText('Quản lý hồ sơ và công nợ khách hàng',{exact:true}).count(),0);
   const ca=pg.locator('.customer-directory .directory-toolbar [data-add]');assert.equal(await ca.count(),1);const caBox=await ca.boundingBox(),cfBox=await pg.locator('.customer-directory [data-filter-toggle]').boundingBox(),ctBox=await pg.locator('.customer-directory .directory-toolbar').boundingBox();assert.ok(caBox.x>cfBox.x);assert.ok(Math.abs(caBox.y-cfBox.y)<=2);assert.ok(ctBox.x+ctBox.width-caBox.x-caBox.width<=15);
   await ca.click();await pg.getByRole('dialog',{name:'Thêm khách – Bước 1/2: Thông tin'}).waitFor();await pg.locator('.modal-panel [data-close]').first().click();await pg.locator('.modal-panel').waitFor({state:'hidden'});
   await pg.locator('[data-status-tab=all]').click();assert.equal(await pg.locator('[data-count]').innerText(),'18 khách');
   await pg.screenshot({path:path.join(out,(entry==='/v2/'?'v2-customers-':'customers-')+width+'.png'),fullPage:true});
   await pg.locator('[data-dir-page-to=last]').click();assert.match(await pg.locator('[data-pager]').innerText(),/2 \/ 2/);
   await pg.locator('[data-search]').fill('khach demo 18');await pg.waitForFunction(()=>document.querySelector('[data-count]').innerText==='1 khách');
   await pg.locator('[data-search]').fill('');await pg.waitForFunction(()=>document.querySelector('[data-count]').innerText==='18 khách');
   await pg.locator('[data-filter-toggle]').click();await pg.locator('[data-debt]').selectOption('due');assert.equal(await pg.locator('[data-count]').innerText(),'1 khách');
   await pg.locator('[data-reset]').click();assert.equal(await pg.locator('[data-debt]').inputValue(),'all');checks++;
   await pg.goto(base+entry+'#/nhan-vien');await pg.locator('.employee-directory [data-edit=e1]').waitFor();await pg.waitForFunction(()=>document.querySelector('[data-directory-stats]').innerText.includes('200.000'));
   assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await pg.getByText('Quản lý nhân sự, mức lương và chấm công',{exact:true}).count(),0);
   const ea=pg.locator('.employee-directory .directory-toolbar [data-add]');assert.equal(await ea.count(),1);const eaBox=await ea.boundingBox(),etBox=await pg.locator('.employee-directory .directory-toolbar').boundingBox();assert.ok(etBox.x+etBox.width-eaBox.x-eaBox.width<=15);
   if(width>=1280||width<768){const eFilter=await pg.locator('.employee-directory .directory-toolbar a[href="#/cham-cong"]').boundingBox();assert.ok(Math.abs(eaBox.y-eFilter.y)<=2);}
   if(width<768){const card=pg.locator('.employee-directory .directory-mobile-card').first();const cb=await card.boundingBox(),edit=await card.locator('[data-edit]').boundingBox(),del=await card.locator('[data-delete]').boundingBox(),info=await card.locator('span.flex-1').boundingBox();assert.ok(edit.x>=info.x+info.width-1);assert.ok(del.x>edit.x);assert.ok(Math.abs(edit.y-del.y)<=1);assert.ok(del.x+del.width<=cb.x+cb.width);assert.ok(edit.y>=cb.y&&edit.y+edit.height<=cb.y+cb.height);}
   await ea.click();await pg.getByRole('dialog',{name:'Thêm nhân viên'}).waitFor();await pg.locator('.modal-panel [data-close]').first().click();await pg.locator('.modal-panel').waitFor({state:'hidden'});
   await pg.locator('[data-status-tab=all]').click();assert.equal(await pg.locator('[data-count]').innerText(),'17 người');
   await pg.screenshot({path:path.join(out,(entry==='/v2/'?'v2-employees-':'employees-')+width+'.png'),fullPage:true});
   await pg.locator('[data-dir-page-to=last]').click();assert.match(await pg.locator('[data-pager]').innerText(),/2 \/ 2/);
   await pg.locator('[data-search]').fill('nhan vien demo 01');await pg.waitForFunction(()=>document.querySelector('[data-count]').innerText==='1 người');
   await pg.locator('[data-edit=e1]').click();assert.equal(await pg.locator('#ef-name').inputValue(),'Nhân viên DEMO 01');await pg.locator('.modal-panel [data-close]').first().click();await pg.locator('.modal-panel').waitFor({state:'hidden'});
   if(width<768)await pg.locator('[data-open-menu]').click();
   const scope=width<768?pg.locator('[data-drawer]'):pg.locator('.sidebar-menu');
   const toggle=scope.locator('[data-employee-group-toggle]');assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.deepEqual(await scope.locator('[data-employee-subnav] a').evaluateAll(es=>es.map(e=>e.textContent.trim())),['Danh sách','Chấm công','Bảng lương','Ứng lương']);
   await toggle.click();assert.equal(await scope.locator('[data-employee-subnav]').isVisible(),false);await toggle.click();
   await scope.locator('a[href="#/luong/ung-luong"]').click();await pg.locator('[data-advance]').waitFor();assert.equal(await pg.locator('[data-close]').count(),0);assert.match(await pg.locator('#page').innerText(),/200.000/);
   const priorAdvances=advanceWrites;await pg.locator('[data-advance]').click();await pg.getByRole('dialog',{name:'Ứng lương'}).waitFor();await pg.locator('.modal-panel input[name=amount]').fill('10000');await pg.locator('.modal-panel [data-submit]').click();await pg.locator('.modal-panel').waitFor({state:'hidden'});assert.equal(advanceWrites,priorAdvances+1);checks++;
   await pg.close();
  }await ctx.close();
 }
 for(const width of [320,390,768,1024,1280,1920]){
  const ctx=await setup(b,width);
  for(const entry of ['/','/v2/']){
   const pg=await ctx.newPage();await pg.goto(base+entry+'#/ban-hang');await pg.locator('.pos-customer-grid a[href="#/ban-hang/c1"]').waitFor();await pg.waitForFunction(()=>document.querySelector('.pos-customer-grid').innerText.includes('50.000'));
   const expected=width>=1024?4:2;const cols=await pg.locator('.pos-customer-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);assert.equal(cols,expected);assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   const coords=await pg.locator('.pos-customer-grid > li').evaluateAll((es,n)=>es.slice(0,n+1).map(e=>e.getBoundingClientRect().top),expected);assert.ok(coords.slice(0,expected).every(y=>Math.abs(y-coords[0])<1));assert.ok(coords[expected]>coords[0]);
   if(entry==='/'&&[390,1280].includes(width))await pg.screenshot({path:path.join(out,'pos-'+width+'.png'),fullPage:true});
   await pg.locator('[data-q]').fill('Khách DEMO 02');await pg.locator('.pos-customer-grid a[href="#/ban-hang/c2"]').waitFor();await pg.waitForFunction(()=>document.querySelectorAll('.pos-customer-grid a').length===1);checks++;
   await pg.goto(base+entry+'#/luong');await pg.locator('[data-close]').waitFor();assert.equal(await pg.locator('[data-advance]').count(),0);assert.equal(await pg.getByRole('heading',{name:'Ứng lương trong tháng'}).count(),0);assert.equal(await pg.locator('[data-del-advance]').count(),0);assert.match(await pg.locator('[data-body]').innerText(),/200.000/);
   await pg.goto(base+entry+'#/luong/ung-luong');await pg.locator('[data-advance]').waitFor();assert.equal(await pg.getByRole('heading',{name:'Ứng lương trong tháng'}).count(),1);assert.equal(await pg.locator('[data-del-advance]').count(),1);checks++;
   await pg.close();
  }await ctx.close();
 }
 for(const width of [320,390,1280,1920]){
  const ctx=await setup(b,width);
  for(const entry of ['/','/v2/']){
   const pg=await ctx.newPage();await pg.goto(base+entry+'#/bao-cao');await pg.locator('.report-donut').waitFor();await pg.locator('.report-trend-card [data-chart] svg').waitFor();
   assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.match(await pg.locator('.report-cost-body').innerText(),/5.000/);
   await pg.screenshot({path:path.join(out,(entry==='/v2/'?'v2-reports-':'reports-')+width+'.png'),fullPage:true});
   await pg.locator('[data-toggle-table]').click();await pg.locator('.report-trend-card table').waitFor();
   await pg.locator('[data-toggle-table]').click();await pg.locator('.report-trend-card [data-chart] svg').waitFor();
   await pg.locator('.report-visual-card [data-tab=customers]').click();await pg.locator('[data-export=customers]').waitFor();
   await pg.locator('.retail-report-tabs [data-tab=products]').click();await pg.locator('[data-export=products]').waitFor();
   await pg.locator('.retail-report-tabs [data-tab=total]').click();await pg.locator('.report-donut').waitFor();
   await pg.locator('[data-payroll]').uncheck();await pg.waitForFunction(()=>document.querySelector('.report-cost-body')?.innerText.includes('đang loại trừ'));checks++;
   await pg.goto(base+entry+'#/so-quy');await pg.waitForFunction(()=>document.querySelector('[data-cash-count]')?.innerText.includes('4 toàn kỳ'));assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.match(await pg.locator('[data-cash-stats]').innerText(),/123.000/);assert.equal(await pg.locator('.sidebar-menu a[href="#/chi-phi"]').count(),0);
   await pg.screenshot({path:path.join(out,(entry==='/v2/'?'v2-cashbook-':'cashbook-')+width+'.png'),fullPage:true});
   await pg.locator('[data-cash-kind=out]').click();assert.match(await pg.locator('[data-cash-count]').innerText(),/^1 \/ 4/);await pg.locator('[data-cash-kind=all]').click();
   const oldExpenses=expenseWrites.length,oldAllocations=allocationWrites.length;await pg.locator('[data-new=out]').click();
   await pg.locator('.cashbook-side-modal [name=category]').selectOption('other');await pg.locator('.cashbook-side-modal [name=custom]').waitFor();await pg.locator('.cashbook-side-modal [name=custom]').fill('Thuê DEMO');
   await pg.locator('.cashbook-side-modal [name=amount]').fill('12000');await pg.locator('.cashbook-side-modal [name=account]').selectOption('bank');
   if(width===1280&&entry==='/')await pg.screenshot({path:path.join(out,'cashbook-voucher-1280.png')});
   await pg.locator('.cashbook-side-modal [data-submit]').click();await pg.locator('.cashbook-side-modal').waitFor({state:'hidden'});
   assert.equal(expenseWrites.length,oldExpenses+1);assert.equal(allocationWrites.length,oldAllocations+1);assert.equal(expenseWrites.at(-1).category,'other');assert.match(expenseWrites.at(-1).note,/Thuê DEMO/);assert.equal(allocationWrites.at(-1).p_id,expenseWrites.at(-1).id);assert.equal(allocationWrites.at(-1).p_amount,-12000);
   await pg.locator('[data-new=out]').waitFor();const oldManual=manualWrites.length;
   await pg.locator('[data-new=out]').click();await pg.locator('.cashbook-side-modal [name=business]').uncheck();await pg.locator('.cashbook-side-modal [name=category]').selectOption('electricity');await pg.locator('.cashbook-side-modal [name=amount]').fill('9000');await pg.locator('.cashbook-side-modal [data-submit]').click();await pg.locator('.cashbook-side-modal').waitFor({state:'hidden'});
   assert.equal(manualWrites.length,oldManual+1);assert.equal(manualWrites.at(-1).p_kind,'out');assert.equal(manualWrites.at(-1).p_note,'Điện');assert.equal(expenseWrites.length,oldExpenses+1);checks++;await pg.close();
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
 await c.close();
 // Real local service worker registration (dev app skips localhost automatically).
 // Simulate standalone mobile UI; no production API or native-device install claimed.
 const pw=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'allow'});
 await route(pw);await pw.addInitScript(({profile,sess})=>{Object.defineProperty(navigator,'standalone',{value:true,configurable:true});localStorage.setItem('lexuan-profile',JSON.stringify(profile));localStorage.setItem('sb-fixture-auth-token',JSON.stringify(sess));},{profile,sess});
 const pp=await pw.newPage();await pp.goto(base+'/#/');await pp.locator('.home-chart').waitFor();
 assert.equal(await pp.locator('html').evaluate(e=>e.classList.contains('is-standalone')),true);
 await pp.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});await navigator.serviceWorker.ready;});
 await pp.waitForFunction(()=>!!navigator.serviceWorker.controller);await pp.reload();
 for(const entry of ['/','/v2/']){
   await pp.goto(base+entry+'#/khach-hang');await pp.reload();await pp.locator('.customer-directory [data-list] a').first().waitFor();
   assert.equal(await pp.locator('html').evaluate(e=>e.classList.contains('is-standalone')),true);
   await pp.goto(base+entry+'#/nhan-vien');await pp.locator('.employee-directory [data-edit]').first().waitFor();
   await pp.locator('[data-open-menu]').click();assert.equal(await pp.locator('[data-drawer] [data-employee-subnav] a').count(),4);
   await pp.locator('[data-drawer] a[href="#/luong/ung-luong"]').click();await pp.locator('[data-advance]').waitFor();checks++;
 }
 await pp.waitForFunction(async()=>{const root=await caches.match('/'),v2=await caches.match('/v2/');return root?.ok&&v2?.ok;});
 await pw.setOffline(true);
 for(const entry of ['/','/v2/']){const r=await pp.goto(base+entry+'#/');assert.equal(r.status(),200);assert.match(await r.text(),/lexuan-retail/);checks++;}
 await pw.close();console.log('PASS',checks,'browser scenarios');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
