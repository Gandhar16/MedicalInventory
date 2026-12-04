const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const demoUrl=pathToFileURL(path.resolve(__dirname,'../public/index.html')).href;
async function withPage(fn,initScript) {
  const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
  try { const context=await browser.newContext(); const page=await context.newPage();if(initScript)await page.addInitScript(initScript); const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(demoUrl); await fn(page,errors);
  } finally { await browser.close(); }
}
const nav=(page,name)=>page.getByRole('navigation').getByRole('button',{name,exact:false}).click();
const role=(page,id)=>page.locator('#role').selectOption(id);
async function createConsolidatedOrder(page){
  await role(page,'x');await nav(page,'Approvals and sourcing');
  await page.getByRole('button',{name:'Create upstream order'}).click();
  await page.getByText('Consolidated upstream order created. It will be delivered to your store.').waitFor();
}
async function deliverConsolidatedOrder(page,reviewer='kds'){
  await createConsolidatedOrder(page);
  await role(page,reviewer);await nav(page,'Approvals and sourcing');
  await page.getByRole('button',{name:'Open order'}).first().click();
  await page.getByRole('button',{name:'Approve',exact:true}).click();
  const source=page.locator('form[data-form="allocate"] select[name="source"]');
  const value=await source.locator('option').filter({hasText:reviewer==='cds'?'Central Drug Store':'Kalyan Divisional Store'}).first().getAttribute('value');
  await source.selectOption(value);
  const quantity=page.locator('form[data-form="allocate"] input[name="qty"]');
  await quantity.fill(await quantity.getAttribute('max'));
  await page.getByRole('button',{name:'Reserve from source'}).click();
  await nav(page,'Transfers');await page.getByRole('button',{name:'Confirm dispatch'}).click();
  await role(page,'x');await nav(page,'Receive stock');
  await page.getByLabel('Quantity accepted now').fill('40');
  await page.getByRole('button',{name:'Confirm receipt'}).click();
}

describe('browser workflows',()=>{
  it('requires an assigned account and hides the demo role switcher when authentication is configured',async()=>withPage(async(page,errors)=>{
    await page.getByRole('heading',{name:'Sign in to your workspace'}).waitFor();
    assert.equal(await page.locator('#auth-gate').isVisible(),true);
    assert.equal(await page.locator('#layout').isVisible(),false);
    assert.equal(await page.locator('.role-switch').isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Sign up'}).count(),0);
    assert.ok(await page.getByLabel('Work email').count());
    assert.deepEqual(errors,[]);
  },()=>{window.KDMC_AUTH_CONFIG={url:'https://auth-test.supabase.co',anonKey:'public-test-key'};}));

  it('fails closed on a Vercel deployment when its auth provider configuration is missing',async()=>withPage(async(page,errors)=>{
    await page.getByRole('heading',{name:'Sign in to your workspace'}).waitFor();
    assert.match(await page.locator('#auth-message').innerText(),/configured/i);
    assert.equal(await page.locator('#auth-form button[type=submit]').isDisabled(),true);
    assert.equal(await page.locator('#layout').isVisible(),false);
    assert.deepEqual(errors,[]);
  },()=>{window.KDMC_AUTH_CONFIG={required:true};}));

  it('maps an authenticated HWC account to only its assigned facility pages and inventory',async()=>withPage(async(page,errors)=>{
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('kdmc:authenticated',{detail:{
      user_id:'user-hwc-a',email:'a@example.gov',display_name:'HWC A Counter',role:'counter',facility_id:'a',
      facility:{id:'a',name:'HWC A',type:'HWC',parent_id:'x'},scope:[{id:'a',name:'HWC A',type:'HWC',parent_id:'x'}],can_manage_accounts:false
    }})));
    await page.getByRole('navigation').getByRole('button',{name:'Facility hierarchy'}).click();
    const tree=await page.locator('.facility-tree').innerText();
    assert.match(tree,/HWC A/);
    assert.doesNotMatch(tree,/UPHC X|HWC B|HWC C/);
    await page.getByRole('navigation').getByRole('button',{name:'Stock and batches'}).click();
    assert.deepEqual(await page.locator('.facility-stock-card strong').allTextContents(),['HWC A']);
    assert.equal(await page.locator('.role-switch').isVisible(),false);
    assert.deepEqual(errors,[]);
  }));

  it('maps an authenticated UPHC administrator to its own descendant branch and account page',async()=>withPage(async(page,errors)=>{
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('kdmc:authenticated',{detail:{
      user_id:'user-uphc-x',email:'x@example.gov',display_name:'UPHC X Admin',role:'facility_admin',facility_id:'x',
      facility:{id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds'},scope:[
        {id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds'},
        {id:'a',name:'HWC A',type:'HWC',parent_id:'x'},
        {id:'b',name:'HWC B',type:'HWC',parent_id:'x'}
      ],can_manage_accounts:true
    }})));
    await page.getByRole('navigation').getByRole('button',{name:'Facility hierarchy'}).click();
    const tree=await page.locator('.facility-tree').innerText();
    assert.match(tree,/UPHC X[\s\S]*HWC A[\s\S]*HWC B/);
    assert.doesNotMatch(tree,/Kalyan Divisional Store|UPHC Y|HWC C|HWC D/);
    await page.locator('#nav button[data-page="accounts"]').click();
    assert.ok(await page.getByRole('heading',{name:'Invite an account'}).count());
    await page.locator('#main form[data-form="account"] select[name="facility"]').selectOption('a');
    assert.deepEqual(await page.locator('#main form[data-form="account"] select[name="facility"] option').evaluateAll(options=>options.map(o=>o.value)),['x','a','b']);
    assert.deepEqual(errors,[]);
  }));

  it('lets a parent counter read its descendant branch while keeping approval tools role-gated',async()=>withPage(async(page,errors)=>{
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('kdmc:authenticated',{detail:{
      user_id:'user-uphc-counter',email:'counter@example.gov',display_name:'UPHC X Counter',role:'counter',facility_id:'x',
      facility:{id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds'},scope:[
        {id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds'},
        {id:'a',name:'HWC A',type:'HWC',parent_id:'x'},
        {id:'b',name:'HWC B',type:'HWC',parent_id:'x'}
      ],can_manage_accounts:false
    }})));
    await page.getByRole('navigation').getByRole('button',{name:'Facility hierarchy'}).click();
    const tree=await page.locator('.facility-tree').innerText();
    assert.match(tree,/UPHC X[\s\S]*HWC A[\s\S]*HWC B/);
    assert.doesNotMatch(tree,/Kalyan Divisional Store|UPHC Y|HWC C/);
    await page.getByRole('navigation').getByRole('button',{name:'Stock and batches'}).click();
    assert.deepEqual(await page.locator('.facility-stock-card strong').allTextContents(),['UPHC X','HWC A','HWC B']);
    assert.equal(await page.locator('#nav button[data-page="approvals"]').count(),0);
    assert.deepEqual(errors,[]);
  }));

  it('switches between accessible light and dark themes and remembers the selected theme',async()=>withPage(async(page,errors)=>{
    const initial=await page.evaluate(()=>document.documentElement.dataset.theme);
    const switchLabel=initial==='dark'?'Switch to light mode':'Switch to dark mode';
    await page.getByRole('button',{name:switchLabel}).click();
    const selected=initial==='dark'?'light':'dark';
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),selected);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),selected);
    assert.equal(await page.getByRole('button',{name:selected==='dark'?'Switch to light mode':'Switch to dark mode'}).getAttribute('aria-pressed'),String(selected==='dark'));
    const pageColor=await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
    assert.notEqual(pageColor,'rgba(0, 0, 0, 0)');
    await page.reload();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),selected);
    await page.getByRole('navigation').getByRole('button',{name:'Stock and batches'}).click();
    assert.ok(await page.locator('#main .section').count());
    assert.deepEqual(errors,[]);
  }));

  it('submits a 2,000-unit request from the real form and shows it in history',async()=>withPage(async(page,errors)=>{
    await nav(page,'My requests');
    await page.locator('select[name="item"]').selectOption('syringe10');
    await page.getByLabel('Quantity',{exact:true}).fill('2000');
    await page.getByRole('button',{name:'Submit request'}).click();
    await page.getByText('Stock request submitted.').waitFor();
    assert.match(await page.locator('#main').innerText(),/2,000 units/);
    assert.deepEqual(errors,[]);
  }));

  it('consolidates several child orders into one editable upstream order, preserving the child requests',async()=>withPage(async(page,errors)=>{
    await nav(page,'My requests');
    const lines=page.locator('#request-rows .form-line');
    await lines.nth(0).locator('select[name="item"]').selectOption('syringe10');
    await lines.nth(0).locator('input[name="qty"]').fill('3');
    await page.getByRole('button',{name:'Add item',exact:true}).click();
    const second=page.locator('#request-rows .form-line').nth(1);
    await second.locator('select[name="item"]').selectOption('tablet');
    await second.locator('input[name="qty"]').fill('2');
    await page.getByRole('button',{name:'Submit request'}).click();
    await page.getByText('Stock request submitted.').waitFor();
    await role(page,'x');await nav(page,'Approvals and sourcing');
    const rows=page.locator('form[data-form="consolidate"] .consolidation-line');
    assert.equal(await rows.count(),2);
    assert.match((await rows.allTextContents()).join('\n'),/Sterile syringe · 10 mL[\s\S]*43 units/);
    await rows.filter({hasText:'Sterile syringe · 10 mL'}).locator('input[name="qty"]').fill('41');
    await rows.filter({hasText:'Paracetamol · 500 mg'}).locator('input[name="qty"]').fill('1');
    await page.getByRole('button',{name:'Add medicine'}).click();
    const extra=page.locator('#consolidate-rows .form-line').first();
    await extra.locator('select[name="item"]').selectOption('saline500');
    await extra.locator('input[name="qty"]').fill('4');
    await page.getByRole('button',{name:'Create upstream order'}).click();
    await page.getByText('Consolidated upstream order created. It will be delivered to your store.').waitFor();
    assert.match(await page.locator('#main').innerText(),/My consolidated upstream orders[\s\S]*REQ-[0-9]+/);
    assert.match(await page.locator('#main').innerText(),/Normal saline · 500 mL · ordered 4 units/);
    await page.getByRole('button',{name:'Open order'}).first().click();
    assert.match(await page.locator('#main').innerText(),/Requested by: HWC A/);
    assert.equal(await page.getByRole('button',{name:'Approve',exact:true}).count(),0,'child decisions wait until the UPHC receives consolidated stock');
    assert.deepEqual(errors,[]);
  }));

  it('shows scoped facility stock-value cards, then category groups or one complete item list',async()=>withPage(async(page,errors)=>{
    await role(page,'x');await nav(page,'Stock and batches');
    const cards=page.locator('.facility-stock-card');
    assert.equal(await cards.count(),3);
    assert.match(await cards.filter({hasText:'UPHC X'}).innerText(),/₹[\d,]+\.\d{2}/);
    await page.locator('select[data-facility-type]').selectOption('HWC');
    assert.equal(await page.locator('.facility-stock-card:visible').count(),2);
    await page.locator('[data-facility-search]').fill('HWC A');
    assert.equal(await page.locator('.facility-stock-card:visible').count(),1);
    await page.locator('[data-facility-search]').fill('');await page.locator('select[data-facility-type]').selectOption('');
    await cards.filter({hasText:'UPHC X'}).click();
    assert.match(await page.locator('#main').innerText(),/Syringes/);
    assert.match(await page.locator('#main').innerText(),/Salines/);
    assert.ok(await page.getByRole('columnheader',{name:'Cost / unit'}).count()>0);
    assert.ok(await page.getByRole('columnheader',{name:'Total item value'}).count()>0);
    await page.getByRole('button',{name:'All items'}).click();
    assert.match(await page.locator('#main').innerText(),/Category[\s\S]*Salines[\s\S]*Syringes/);
    await page.locator('[data-table-filter="0"]').selectOption('Salines');
    assert.ok(await page.locator('tr[data-filter-row]:visible').count()>=3);
    await page.locator('[data-table-search]').fill('Normal saline · 100 mL');
    assert.equal(await page.locator('tr[data-filter-row]:visible').count(),1);
    await page.getByRole('button',{name:'Clear filters'}).click();
    assert.ok(await page.locator('tr[data-filter-row]:visible').count()>1);
    await page.getByRole('button',{name:'Back to facilities'}).click();
    await role(page,'a');await nav(page,'Stock and batches');
    assert.equal(await page.locator('.facility-stock-card').count(),1);
    assert.match(await page.locator('.facility-stock-card').innerText(),/HWC A/);
    assert.doesNotMatch(await page.locator('#main').innerText(),/HWC B|UPHC Y|Dombivli/);
    assert.deepEqual(errors,[]);
  }));

  it('shows decision-ready stock and dispensing insights only to CDS and higher authorities',async()=>withPage(async(page,errors)=>{
    await role(page,'kds');assert.equal(await page.getByRole('navigation').getByRole('button',{name:'Insights',exact:true}).count(),0);
    await role(page,'cds');await nav(page,'Insights');
    assert.match(await page.locator('#main').innerText(),/Facility stock handling/);
    assert.match(await page.locator('#main').innerText(),/Expired stock still on hand/);
    assert.match(await page.locator('#main').innerText(),/Most issued medicine and facility/);
    assert.match(await page.locator('#main').innerText(),/[1-9]\d* records/);
    assert.match(await page.locator('#main').innerText(),/Expired stock still on hand\s*₹(?!0\.00)[\d,]+\.\d{2}/);
    await page.locator('[data-insights-period]').selectOption('90');
    assert.match(await page.locator('#main').innerText(),/Last 90 days/);
    await role(page,'com');await nav(page,'Insights');assert.match(await page.locator('#main').innerText(),/Facility stock handling/);
    assert.deepEqual(errors,[]);
  }));

  it('lets a divisional store edit the combined UPHC quantities and add a catalogue medicine',async()=>withPage(async(page,errors)=>{
    await createConsolidatedOrder(page);
    await role(page,'kds');await nav(page,'Approvals and sourcing');
    const rows=page.locator('form[data-form="consolidate"] .consolidation-line');
    assert.equal(await rows.count(),1);
    assert.match(await rows.first().innerText(),/Sterile syringe · 10 mL[\s\S]*40 units/);
    await rows.first().locator('input[name="qty"]').fill('52');
    await page.getByRole('button',{name:'Add medicine'}).click();
    const extra=page.locator('#consolidate-rows .form-line').first();
    await extra.locator('select[name="item"]').selectOption('saline500');
    await extra.locator('input[name="qty"]').fill('6');
    await page.getByRole('button',{name:'Create upstream order'}).click();
    await page.getByText('Consolidated upstream order created. It will be delivered to your store.').waitFor();
    const body=await page.locator('#main').innerText();
    assert.match(body,/52 units/);assert.match(body,/Normal saline · 500 mL · ordered 6 units/);
    assert.deepEqual(errors,[]);
  }));

  for(const supervisor of ['kds','cds']) it(`${supervisor} can approve directly from its own approvals page`,async()=>withPage(async(page,errors)=>{
    await createConsolidatedOrder(page);
    await role(page,supervisor);await nav(page,'Approvals and sourcing');await page.getByRole('button',{name:'Open order'}).first().click();
    await page.getByRole('button',{name:'Approve',exact:true}).click();
    await page.getByText('Decision recorded.').waitFor();
    assert.deepEqual(errors,[]);
  }));

  it('consolidates upstream stock, then routes HWC B supply through UPHC before HWC A receives it',async()=>withPage(async(page,errors)=>{
    await deliverConsolidatedOrder(page);
    await role(page,'x');await nav(page,'Approvals and sourcing');await page.getByRole('button',{name:'Open order'}).first().click();
    await page.getByRole('button',{name:'Approve',exact:true}).click();
    await page.locator('form[data-form="supply"] select[name="source"]').selectOption('b|SY-B18');
    await page.getByLabel('Quantity',{exact:true}).fill('10');
    await page.getByRole('button',{name:'Send supply request'}).click();
    await page.getByText('Supply request sent to the selected HWC.').waitFor();
    await role(page,'b');await nav(page,'Supply requests');
    await page.getByRole('button',{name:'Approve',exact:true}).click();
    await nav(page,'Transfers');await page.getByRole('button',{name:'Confirm dispatch'}).click();
    await role(page,'x');await nav(page,'Receive stock');
    await page.getByLabel('Quantity accepted now').fill('10');
    await page.getByRole('button',{name:'Confirm receipt'}).click();
    await nav(page,'Approvals and sourcing');await page.getByRole('button',{name:'Open order'}).first().click();
    const allocation=page.locator('form[data-form="allocate"]');
    await allocation.locator('select[name="source"]').selectOption('x|SY-B18');
    await allocation.locator('input[name="qty"]').fill('10');
    await allocation.getByRole('button',{name:'Reserve from source'}).click();
    await nav(page,'Transfers');await page.getByRole('button',{name:'Confirm dispatch'}).click();
    await role(page,'a');await nav(page,'Receive stock');
    await page.getByLabel('Quantity accepted now').fill('10');
    await page.getByRole('button',{name:'Confirm receipt'}).click();
    await nav(page,'Order / stock updates');
    assert.match(await page.locator('#main').innerText(),/10 units/);
    assert.deepEqual(errors,[]);
  }));

  it('does not offer the requesting HWC as a source for its own request',async()=>withPage(async(page,errors)=>{
    await nav(page,'My requests');
    await page.locator('select[name="item"]').first().selectOption('syringe10');
    await page.getByLabel('Quantity',{exact:true}).fill('3');
    await page.getByRole('button',{name:'Submit request'}).click();
    await page.getByText('Stock request submitted.').waitFor();
    await deliverConsolidatedOrder(page);
    await role(page,'x');await nav(page,'Approvals and sourcing');await page.getByRole('button',{name:'Open order'}).first().click();
    await page.getByRole('button',{name:'Approve',exact:true}).click();
    const source=page.locator('form[data-form="supply"] select[name="source"]');
    await source.waitFor();
    assert.equal(await source.locator('option[value^="a|"]').count(),0);
    assert.ok(await source.locator('option[value^="b|"]').count());
    assert.deepEqual(errors,[]);
  }));

  it('allows CDS only to add catalogue medicines and post a full batch receipt',async()=>withPage(async(page,errors)=>{
    await role(page,'x');await nav(page,'My requests');
    assert.equal(await page.getByText('Add medicine to CDS catalogue').count(),0);
    await role(page,'purchase');await nav(page,'CDS goods receipt');
    const search=page.locator('.search-pick').first();
    await search.fill('20 mL');
    assert.equal(await page.locator('select[name="item"]').first().inputValue(),'syringe20');
    await page.getByLabel('Medicine / product name').fill('Edge Test Medicine');
    await page.getByLabel('Product size').fill('50 tablets/strip');
    await page.getByLabel('Count unit').fill('strips');
    await page.getByLabel('Category').selectOption('Tablets');
    await page.getByLabel('Tablets per strip').fill('50');
    await page.getByRole('button',{name:'Add medicine'}).click();
    await page.getByText('Medicine added to CDS catalogue.').waitFor();
    const product=page.locator('select[name="item"]');
    const newItem=await product.locator('option').filter({hasText:'Edge Test Medicine'}).getAttribute('value');
    await product.selectOption(newItem);
    await page.getByLabel('Batch number').fill('ETM-2026-01');
    await page.getByLabel('Manufacturer').fill('Demo Manufacturer Ltd');
    await page.getByLabel('Supplier').fill('KDMC Sample Supplier');
    await page.getByLabel('Company').fill('Demo Pharma Co.');
    await page.getByLabel('Manufacturing date').fill('2026-01-01');
    await page.getByLabel('Expiry date').fill('2027-12-31');
    await page.getByLabel('Accepted quantity').fill('30');
    await page.getByLabel('Supply cost per unit (₹)').fill('25.50');
    await page.getByRole('button',{name:'Post goods receipt'}).click();
    await page.getByText('CDS stock updated with batch and supply-cost details.').waitFor();
    await nav(page,'Stock and batches');
    await page.locator('.facility-stock-card').filter({hasText:'Central Drug Store'}).click();
    await page.getByRole('button',{name:'All items'}).click();
    const row=page.getByRole('row').filter({hasText:'ETM-2026-01'});
    await row.getByText('Batch details').click();
    assert.match(await row.innerText(),/Demo Manufacturer Ltd/);
    assert.match(await row.innerText(),/765\.00/);
    await page.reload();await role(page,'purchase');await nav(page,'CDS goods receipt');
    assert.match(await page.locator('select[name="item"]').innerText(),/Edge Test Medicine/);
    await nav(page,'Stock and batches');
    await page.locator('.facility-stock-card').filter({hasText:'Central Drug Store'}).click();
    assert.match(await page.locator('#main').innerText(),/Tablets[\s\S]*Edge Test Medicine/);
    assert.deepEqual(errors,[]);
  }));

  it('lets a facility supervisor write off an expired batch and shows it to CDS insights',async()=>withPage(async(page,errors)=>{
    await role(page,'x');await nav(page,'Stock and batches');
    await page.locator('.facility-stock-card').filter({hasText:'UPHC X'}).click();
    await page.getByRole('button',{name:'All items'}).click();
    const expired=page.getByRole('row').filter({hasText:'DEMO-EXPIRED-X-SYRUP'});
    await expired.getByLabel('Expired quantity').fill('2');
    const diagnostic=await expired.evaluate(row=>({action:row.querySelector('[data-action="writeoff"]')?.dataset.action,
      value:row.querySelector('[data-writeoff-qty]')?.value,valid:row.querySelector('[data-writeoff-qty]')?.checkValidity()}));
    assert.deepEqual(diagnostic,{action:'writeoff',value:'2',valid:true});
    await expired.getByRole('button',{name:'Confirm write-off'}).click();
    assert.equal(await page.locator('#flash').innerText(),'Expiry write-off recorded.');
    await role(page,'cds');await nav(page,'Insights');
    assert.match(await page.locator('#main').innerText(),/Recorded expiry write-offs[\s\S]*DEMO-EXPIRED-X-SYRUP[\s\S]*2 bottles/);
    assert.deepEqual(errors,[]);
  }));

  it('saves the patient profile for browser-local reuse but never stores a full Aadhaar number',async()=>withPage(async(page,errors)=>{
    await nav(page,'Dispense to patient');
    await page.getByLabel('Patient name').fill('Fictional Patient 7831');
    await page.getByLabel('Aadhaar number').fill('123456789012');
    await page.getByLabel('Phone').fill('5550109');
    await page.getByLabel('Address').fill('123 Demo Street');
    await page.locator('select[name="item"]').selectOption('syringe10|SY-A24');
    await page.getByLabel('Quantity',{exact:true}).fill('1');
    await page.getByRole('button',{name:'Confirm free issue'}).click();
    const stored=await page.evaluate(()=>localStorage.getItem('kdmc-store-demo-v7'));
    const directory=await page.evaluate(()=>localStorage.getItem('kdmc-demo-patients-v1'));
    assert.equal(stored.includes('123456789012'),false);assert.equal(directory.includes('123456789012'),false);
    assert.equal(directory.includes('Fictional Patient 7831'),true);assert.equal(directory.includes('5550109'),true);assert.equal(directory.includes('123 Demo Street'),true);
    assert.equal(directory.includes('"aadhaarLast3":"012"'),true);
    await nav(page,'Patient directory');
    const directoryText=await page.locator('#main').innerText();
    assert.match(directoryText,/Fictional Patient 7831[\s\S]*XXX[\s\S]*XXX[\s\S]*XXXXXXXXX012/);
    assert.doesNotMatch(directoryText,/5550109|123 Demo Street|123456789012/);
    assert.equal(stored.includes('Fictional Patient 7831'),false);
    await nav(page,'Dispensing history');assert.match(await page.locator('#main').innerText(),/Fictional Patient 7831/);
    await page.reload();await nav(page,'Dispensing history');assert.match(await page.locator('#main').innerText(),/Fictional Patient 7831/);
    assert.deepEqual(errors,[]);
  }));

  it('shares searchable patient profiles between demo facilities and permits all roles to view the directory',async()=>withPage(async(page,errors)=>{
    await nav(page,'Patient directory');
    await page.getByLabel('Patient name').fill('Fictional Returning Patient');
    await page.getByLabel('Aadhaar number').fill('321098765432');
    await page.getByLabel('Phone').fill('5550198');await page.getByLabel('Address').fill('42 Demo Lane');
    await page.getByRole('button',{name:'Save patient'}).click();
    await page.getByText('Fictional Returning Patient',{exact:true}).waitFor();
    const storedDirectory=await page.evaluate(()=>localStorage.getItem('kdmc-demo-patients-v1'));
    assert.equal(storedDirectory.includes('321098765432'),false);assert.equal(storedDirectory.includes('"aadhaarLast3":"432"'),true);
    assert.match(await page.locator('#main').innerText(),/Fictional Returning Patient[\s\S]*XXX[\s\S]*XXX[\s\S]*XXXXXXXXX432/);
    await role(page,'aread');await nav(page,'Patient directory');
    const readOnlyDirectory=await page.locator('#main').innerText();
    assert.match(readOnlyDirectory,/Fictional Returning Patient[\s\S]*XXX[\s\S]*XXX[\s\S]*XXXXXXXXX432/);
    assert.doesNotMatch(readOnlyDirectory,/5550198|42 Demo Lane|321098765432/);
    assert.equal(await page.getByRole('button',{name:'Save patient'}).count(),0);
    await role(page,'com');await nav(page,'Patient directory');assert.match(await page.locator('#main').innerText(),/Fictional Returning Patient/);
    await role(page,'b');await nav(page,'Dispense to patient');
    const search=page.getByLabel('Find returning patient');
    const suggestion=await page.locator('#patient-options option').getAttribute('value');
    await search.fill(suggestion);await search.dispatchEvent('change');
    assert.equal(await page.getByLabel('Patient name').inputValue(),'Fictional Returning Patient');
    assert.equal(await page.getByLabel('Phone').inputValue(),'XXX');
    assert.equal(await page.getByLabel('Address').inputValue(),'XXX');
    assert.equal(await page.locator('form[data-form="dispense"] input[name="phone"]').inputValue(),'5550198');
    assert.equal(await page.locator('form[data-form="dispense"] input[name="address"]').inputValue(),'42 Demo Lane');
    assert.equal(await page.getByLabel('Aadhaar number').inputValue(),'');
    const anotherBrowser=await page.context().browser().newPage();
    await anotherBrowser.goto(demoUrl);await role(anotherBrowser,'aread');await nav(anotherBrowser,'Patient directory');
    assert.doesNotMatch(await anotherBrowser.locator('#main').innerText(),/Fictional Returning Patient/);
    await anotherBrowser.close();
    assert.deepEqual(errors,[]);
  }));

  it('shows each account only its own facility tree and descendants',async()=>withPage(async(page,errors)=>{
    await role(page,'xentry');await nav(page,'Facility hierarchy');
    let tree=await page.locator('#main').innerText();
    assert.match(tree,/UPHC X[\s\S]*HWC A[\s\S]*HWC B/);
    assert.doesNotMatch(tree,/Kalyan Divisional Store|HWC C|Dombivli/);
    await role(page,'a');await nav(page,'Facility hierarchy');tree=await page.locator('#main').innerText();
    assert.match(tree,/HWC A/);assert.doesNotMatch(tree,/UPHC X|HWC B|Kalyan Divisional Store/);
    await role(page,'cds');await nav(page,'Facility hierarchy');tree=await page.locator('#main').innerText();
    assert.match(tree,/Central Drug Store[\s\S]*Kalyan Divisional Store[\s\S]*Dombivli Divisional Store/);
    assert.deepEqual(errors,[]);
  }));
});
