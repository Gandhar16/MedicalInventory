const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const demoUrl=pathToFileURL(path.resolve(__dirname,'../public/index.html')).href;
async function withPage(fn) {
  const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
  try { const context=await browser.newContext(); const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
    await cards.filter({hasText:'UPHC X'}).click();
    assert.match(await page.locator('#main').innerText(),/Syringes/);
    assert.match(await page.locator('#main').innerText(),/Salines/);
    await page.getByRole('button',{name:'All items'}).click();
    assert.match(await page.locator('#main').innerText(),/Category[\s\S]*Salines[\s\S]*Syringes/);
    await page.getByRole('button',{name:'Back to facilities'}).click();
    await role(page,'a');await nav(page,'Stock and batches');
    assert.equal(await page.locator('.facility-stock-card').count(),1);
    assert.match(await page.locator('.facility-stock-card').innerText(),/HWC A/);
    assert.doesNotMatch(await page.locator('#main').innerText(),/HWC B|UPHC Y|Dombivli/);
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
    await role(page,'cds');await nav(page,'CDS goods receipt');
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
    await page.reload();await role(page,'cds');await nav(page,'CDS goods receipt');
    assert.match(await page.locator('select[name="item"]').innerText(),/Edge Test Medicine/);
    await nav(page,'Stock and batches');
    await page.locator('.facility-stock-card').filter({hasText:'Central Drug Store'}).click();
    assert.match(await page.locator('#main').innerText(),/Tablets[\s\S]*Edge Test Medicine/);
    assert.deepEqual(errors,[]);
  }));

  it('does not persist entered patient identifiers or contact details in browser storage',async()=>withPage(async(page,errors)=>{
    await nav(page,'Dispense to patient');
    await page.getByLabel('Patient name').fill('Fictional Patient 7831');
    await page.getByLabel('Aadhaar number').fill('123456789012');
    await page.getByLabel('Phone').fill('5550109');
    await page.getByLabel('Address').fill('123 Demo Street');
    await page.locator('select[name="item"]').selectOption('syringe10|SY-A24');
    await page.getByLabel('Quantity',{exact:true}).fill('1');
    await page.getByRole('button',{name:'Confirm free issue'}).click();
    const stored=await page.evaluate(()=>localStorage.getItem('kdmc-store-demo-v7'));
    for(const sensitive of ['123456789012','Fictional Patient 7831','5550109','123 Demo Street'])assert.equal(stored.includes(sensitive),false);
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
