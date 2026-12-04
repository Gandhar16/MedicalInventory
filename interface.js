(() => {
  'use strict';
  const K = KDMC, storeKey = 'kdmc-store-demo-v7', patientStoreKey='kdmc-demo-patients-v1';
  const main = document.querySelector('#main'), nav = document.querySelector('#nav');
  const roleSelect = document.querySelector('#role'), flash = document.querySelector('#flash');
  const themeToggle=document.querySelector('#theme-toggle'),themeKey='kdmc-store-theme';
  let theme;
  try { theme=localStorage.getItem(themeKey); } catch { /* Continue with the default theme. */ }
  if(!['light','dark'].includes(theme))theme=window.matchMedia?.('(prefers-color-scheme: dark)').matches?'dark':'light';
  function setTheme(next,persist=true){
    theme=next==='dark'?'dark':'light';
    document.documentElement.dataset.theme=theme;
    document.documentElement.style.colorScheme=theme;
    const dark=theme==='dark';
    themeToggle.setAttribute('aria-pressed',String(dark));
    themeToggle.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
    themeToggle.title=dark?'Switch to light mode':'Switch to dark mode';
    themeToggle.innerHTML='<span aria-hidden="true">'+(dark?'☀':'☾')+'</span><span>'+(dark?'Light mode':'Dark mode')+'</span>';
    if(persist)try{localStorage.setItem(themeKey,theme);}catch{/* Theme still works for this page session. */}
  }
  themeToggle.addEventListener('click',()=>setTheme(theme==='dark'?'light':'dark'));
  setTheme(theme,false);
  const headings = {
    home:['Overview','Today’s work and stock exceptions at a glance.'],
    stock:['Stock and batches','On-hand quantities, reservations, and expiry dates.'],
    insights:['Insights','See stock value, dispensing patterns, and expiry risk across your authority.'],
    requests:['My requests','Submit a request and view decisions for your facility.'],
    receive:['Receive stock','Confirm what actually arrived at your facility.'],
    dispense:['Dispense to patient','Record exactly what was handed out for free.'],
    dispensingHistory:['Dispensing history','Find past free issues recorded at your facility.'],
    patients:['Patient directory','Find or register a patient for quicker counter entry.'],
    approvals:['Approvals and sourcing','Consolidate child requests, then approve and fulfil each request line.'],
    transfers:['Transfers','Coordinate dispatch, intermediate stops, and short shipments.'],
    intake:['CDS goods receipt','Add accepted external deliveries to central stock.'],
    alerts:['Alerts','Review low stock and batch expiry within your scope.'],
    history:['History','Stock activity recorded within your scope.']
    ,supply:['Supply requests','Approve and dispatch requests for stock from this HWC.'],
    orders:['Order / stock updates','Follow each requested quantity through shipment and receipt.'],
    hierarchy:['Facility hierarchy','View your facility and the facilities below it.'],
    accounts:['Accounts','Assign named accounts to roles and facilities within your branch.']
  };
  let state;
  try { const saved = JSON.parse(localStorage.getItem(storeKey)); if(saved?.catalog)Object.assign(K.items,saved.catalog); state = saved?.version === 1 ? saved : K.init(); }
  catch { state = K.init(); }
  let role = 'a', tab = 'home', openRequest = null, flashTimer, stockSite = '', stockView = 'category', insightsDays='30', selectedPatientId='', authProfile=null, managedAccounts=[],accountsTotal=0,accountsPage=0,accountsSearch='',accountsFacility='',accountsRole='';
  const canSeeSite = site => {
    if(authProfile)return (authProfile.scope||[]).some(entry=>entry.id===site);
    const assigned=K.roles[role],rootType=K.facilities[assigned?.site]?.type;
    if(['counter','reader'].includes(assigned?.kind)&&rootType!=='HWC')return K.inBranch(assigned.site,site);
    return K.canSeeSite(role,site);
  };
  function loadPatients(){try{const saved=JSON.parse(localStorage.getItem(patientStoreKey));return Array.isArray(saved)?saved.filter(p=>p&&p.id&&p.name):[];}catch{return[];}}
  let patients=loadPatients();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const own = () => K.roles[role].site;
  const accountRoleLabels={facility_admin:'Facility administrator',supervisor:'Facility supervisor',counter:'Stock counter',reader:'Read only',purchase:'CDS Purchase Department',cpo:'Chief Pharmacy Officer',mo:'Medical Officer',moh:'Medical Officer of Health',dc:'Deputy Commissioner',ac:'Adjunct Commissioner',com:'Commissioner'};
  const accountRolesForFacility=site=>site==='cds'?['facility_admin','supervisor','reader','purchase','cpo','mo','moh','dc','ac','com']:
    ['facility_admin','supervisor','reader',...(['HWC','UPHC','RPHC'].includes(K.facilities[site]?.type)?['counter']:[])];
  const date = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(value));
  const moment = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value));
  const quantity = (n,item) => '<span class="number">'+esc(K.fmt(n).toLocaleString('en-IN'))+'</span> '+esc(K.items[item].unit);
  const money = value => '₹'+Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const patientDisplay=patient=>patient.name;
  const maskedAadhaar=patient=>patient.aadhaarLast3?'XXXXXXXXX'+patient.aadhaarLast3:'XXX';
  function savePatientProfile(input){
    const profile={id:input.id||'PAT-'+crypto.randomUUID().slice(0,8).toUpperCase(),name:String(input.name||'').trim(),
      phone:String(input.phone||'').trim(),address:String(input.address||'').trim(),updatedAt:new Date().toISOString()};
    const aadhaar=String(input.aadhaar||'').replace(/\D/g,'');
    if(aadhaar){if(!/^\d{12}$/.test(aadhaar))throw new Error('Enter a 12-digit Aadhaar number or leave it blank.');profile.aadhaarLast3=aadhaar.slice(-3);}
    if(!profile.name)throw new Error('Enter the patient name.');
    const existing=patients.findIndex(p=>p.id===profile.id);
    if(existing>=0)patients[existing]={...patients[existing],...profile,aadhaarLast3:profile.aadhaarLast3||patients[existing].aadhaarLast3};else patients.unshift({...profile,createdAt:profile.updatedAt});
    localStorage.setItem(patientStoreKey,JSON.stringify(patients));
    return profile;
  }
  const button = (text,action,extra='',style='') => '<button type="button" class="button '+style+'" data-action="'+action+'" '+extra+'>'+esc(text)+'</button>';
  const go = (text,page,style='') => button(text,'go','data-page="'+page+'"',style);
  const badge = text => {
    const tone = ['Approved','Received','Confirmed'].includes(text) ? 'good' : /Rejected|Expired|short/i.test(text) ? 'bad' : /Pending|waiting|stock|expiry|transit|Reserved/i.test(text) ? 'wait' : '';
    return '<span class="badge '+tone+'">'+esc(text)+'</span>';
  };
  const section = (title,body) => '<section class="section"><h2>'+esc(title)+'</h2>'+body+'</section>';
  const stripMarkup=value=>String(value??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const table = (headers,rows,empty='No records yet.',filters=null) => {
    if(!rows.length)return '<p class="empty">'+esc(empty)+'</p>';
    const config=filters===false?null:(filters|| (rows.length>=5?{}:null));
    const selects=config?.selects||[];
    const controls=config?'<div class="table-filters">'+(config.search===false?'':'<label>'+esc(config.searchLabel||'Search this list')+'<input type="search" data-table-search placeholder="Type to filter…" autocomplete="off"></label>')+
      selects.map((filter,index)=>'<label>'+esc(filter.label)+'<select data-table-filter="'+index+'"><option value="">All</option>'+filter.options.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join('')+'</select></label>').join('')+'<button type="button" class="button quiet" data-action="clear-list-filters">Clear filters</button></div>':'';
    const body=rows.map((row,index)=>{
      const cells=Array.isArray(row)?row:row.cells;
      const attrs=(config?.rowAttributes?.(row,index)||'')+selects.map((filter,filterIndex)=>' data-filter'+filterIndex+'="'+esc(filter.getValue?filter.getValue(row,index):stripMarkup(cells[filter.index]||''))+'"').join('');
      return '<tr data-filter-row '+attrs+'>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';
    }).join('');
    return controls+'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+
      '</tr></thead><tbody>'+body+'</tbody></table></div>'+(config?'<p class="empty filter-empty" hidden>No results match these filters.</p>':'');
  };
  function applyTableFilters(sectionNode){
    const rows=[...sectionNode.querySelectorAll('[data-filter-row]')],search=(sectionNode.querySelector('[data-table-search]')?.value||'').trim().toLocaleLowerCase();
    const filters=[...sectionNode.querySelectorAll('[data-table-filter]')],visible=rows.filter(row=>{
      const haystack=(row.dataset.search||row.innerText).toLocaleLowerCase();
      const matchesSearch=!search||haystack.includes(search);
      const matchesSelect=filters.every(select=>!select.value||row.dataset['filter'+select.dataset.tableFilter]===select.value);
      row.hidden=!(matchesSearch&&matchesSelect);return !row.hidden;
    });
    const empty=sectionNode.querySelector('.filter-empty');if(empty)empty.hidden=visible.length>0;
  }
  function applyFacilityFilters(){
    const search=(main.querySelector('[data-facility-search]')?.value||'').trim().toLocaleLowerCase();
    const type=main.querySelector('[data-facility-type]')?.value||'';
    main.querySelectorAll('.facility-stock-card').forEach(card=>{card.hidden=!!((search&&!card.innerText.toLocaleLowerCase().includes(search))||(type&&card.dataset.facilityType!==type));});
  }
  const localId=()=>globalThis.crypto?.randomUUID?globalThis.crypto.randomUUID():'local-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
  const reqKeys = (req,line) => 'data-request="'+req.id+'" data-line="'+line.id+'"';
  const ownRequests = () => state.requests.filter(req=>req.site===own());
  const ownReceipts = () => state.transfers.filter(t=>t.dest===own()&&K.readyToReceive(t));
  const manageable = () => state.transfers.filter(t=>K.canManageTransfer(role,t)&&(canSeeSite(t.source)||canSeeSite(t.dest)));
  const branchLines = () => state.requests.filter(req=>canSeeSite(req.site))
    .flatMap(req=>req.lines.map(line=>({req,line})));
  const officerRank = role => K.chain.indexOf(role);
  const seesCurrentDesk = line => officerRank(role) >= line.case.step;
  const caseLabel = line => line.case?.status==='Reviewing' && !seesCurrentDesk(line)
    ? 'Escalated' : (line.case?.status || (line.escalatedAt && K.outstanding(line)>0 && line.decision==='Approved' ? 'Escalated' : line.decision));
  function inbox() {
    return branchLines().filter(({req,line}) =>
      (K.canReview(role,req,line,state)||K.canOfficer(role,line)||K.canAct(role,line,req)) && K.outstanding(line)>0);
  }
  function pages() {
    if (K.canPurchase(role)) return ['home','intake','stock','history',...(authProfile?.can_manage_accounts?['accounts']:[])];
    if (K.roles[role].kind==='officer') return ['home','insights','approvals','stock','hierarchy','patients','alerts','history',...(authProfile?.can_manage_accounts?['accounts']:[])];
    const result=['home','stock','hierarchy'];
    if (K.canCounter(role) || ['kds','dds'].includes(role) || K.facilities[own()]?.type==='DS' || K.roles[role].kind==='reader') result.push('requests');
    if (K.canReceive(role)) result.push('receive');
    if (K.canCounter(role)) result.push('dispense','dispensingHistory');
    if (K.isFacilitySupervisor(role)) result.push('approvals','transfers');
    if (K.facilities[own()]?.type==='HWC') result.push('supply','transfers');
    result.push('orders');
    if (own()==='cds'&&K.isFacilitySupervisor(role)) result.splice(1,0,'insights');
    result.push('patients');
    if(authProfile?.can_manage_accounts)result.push('accounts');
    return [...result,'alerts','history'];
  }
  function notify(text,error=false) {
    flash.textContent=text;
    flash.classList.toggle('error',error);
    flash.hidden=false;
    clearTimeout(flashTimer);
    flashTimer=setTimeout(()=>flash.hidden=true,4800);
  }
  function transact(action,message,after) {
    const draft=structuredClone(state);
    let followupError='';
    try {
      action(draft);
      state=draft;
      if(after)try{after();}catch{followupError=' The patient profile could not be saved in this browser.';}
      try {
        const persisted=structuredClone(state);
        persisted.dispersals=persisted.dispersals.map(record=>({...record,patient:{name:'Fictional demo patient',aadhaarLast4:'',phone:'',address:''}}));
        localStorage.setItem(storeKey,JSON.stringify(persisted));
      } catch { /* Local demo remains usable in memory. */ }
      render();
      notify(message+followupError,!!followupError);
      return true;
    } catch (error) { notify(error.message,true); return false; }
  }
  function render() {
    if (!pages().includes(tab)) tab='home';
    const person = K.roles[role];
    const counters={approvals:inbox().length,receive:ownReceipts().length,alerts:K.alerts(state,role).filter(alert=>canSeeSite(alert.site)).length};
    document.querySelector('#scope').textContent=person.kind==='officer'?'Officer workspace':person.kind==='supervisor'?'Store supervisor':'Facility workspace';
    nav.innerHTML=pages().map(page=>'<button type="button" data-action="go" data-page="'+page+'" '+(tab===page?'aria-current="page"':'')+
      '>'+esc(headings[page][0])+(counters[page]?'<span class="count">'+counters[page]+'</span>':'')+'</button>').join('');
    main.innerHTML='<div class="page-head"><div><div class="eyebrow">'+esc(K.roleLabel(role))+'</div><h1>'+headings[tab][0]+'</h1><p class="muted">'+headings[tab][1]+'</p></div>'+
      (tab==='home'?'<span class="badge">Sample data · local demo</span>':'')+'</div>'+screens[tab]();
  }
  const itemOptions = () => Object.entries(K.items).sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([key,it])=>'<option value="'+key+'">'+esc(it.name)+' · '+esc(it.category||'Other medicines')+' · '+esc(it.unit)+'</option>').join('');
  const searchableSelect = (name,label,options,empty) => '<label>'+label+'<input class="search-pick" type="search" placeholder="Search items…" list="'+name+'-options" autocomplete="off" aria-label="'+label+'">'+
    '<select name="'+name+'" required><option value="">'+empty+'</option>'+options+'</select></label>';
  const rowForm = (kind) => {
    const dispense = kind==='dispense';
    const lots = state.stock.filter(row=>row.site===own() && K.usable(state,row)>0)
      .sort((a,b)=>K.items[a.item].name.localeCompare(K.items[b.item].name)||a.expiry.localeCompare(b.expiry)||a.batch.localeCompare(b.batch));
    const options = dispense ? lots.map(row=>'<option value="'+esc(row.item+'|'+row.batch)+'">'+esc(K.items[row.item].name+' · '+row.batch+
      ' · Exp '+date(row.expiry)+' · '+K.usable(state,row)+' '+K.items[row.item].unit)+'</option>').join('') : itemOptions();
    return '<div class="form-line '+(dispense?'dispense-line':'')+'">'+(dispense?
      searchableSelect('item','Item · batch · expiry',options,'Select a batch'):
      searchableSelect('item','Item',options,'Select an item'))+
      '<label>Quantity<input name="qty" type="number" min="0.0001" step="any" required></label>'+
      button('Remove','remove-row','','quiet')+'</div>';
  };
  function homeScreen() {
    const canApprove=pages().includes('approvals'), ownTurn=canApprove?inbox().length:ownReceipts().length;
    const alerts = K.alerts(state,role).filter(alert=>canSeeSite(alert.site));
    const hero = '<section class="hero"><div><div class="eyebrow">KDMC facility network</div><h2>'+esc(K.roleLabel(role))+
      (K.roles[role].kind==='counter' && role!=='xentry'?' counter':'')+'</h2><p>'+
      (canApprove ? 'Review shortage requests and see stock across your assigned branch.' : 'Record incoming supplies and free issues at your facility.')+
      '</p></div><div class="actions">'+(canApprove?go('Open approvals','approvals'):K.canCounter(role)?go('Dispense to patient','dispense'):go('View stock','stock'))+'</div></section>';
    const work = section(canApprove?'Waiting on your desk':'Facility work',
      '<div class="metric"><div><b>'+ownTurn+'</b><span>'+(canApprove?'Request lines to review':'Deliveries ready to receive')+'</span></div><div><b>'+
      (canApprove?branchLines().length:ownRequests().length)+'</b><span>'+(canApprove?'Request lines in scope':'Requests from this facility')+
      '</span></div></div><hr class="divider">'+(canApprove?go('Review requests','approvals'):go('View my requests','requests')));
    const watch = section('Stock watch',alerts.length?alerts.slice(0,3).map(x=>'<div class="list-row"><strong>'+esc(K.items[x.item].name)+
      '</strong><div class="small muted">'+esc(K.label(x.site)+' · '+x.title+' · '+x.detail)+'</div></div>').join('')+
      '<div class="actions" style="margin-top:12px">'+go('View alerts','alerts')+'</div>':'<p class="empty">No active low-stock or expiry alerts.</p>');
    return hero+'<div class="split">'+work+watch+'</div>';
  }
  function stockScreen() {
    const sites=Object.keys(K.facilities).filter(canSeeSite);
    const siteValue=site=>state.stock.filter(r=>r.site===site&&Number.isFinite(Number(r.unitCost)))
      .reduce((sum,r)=>sum+r.qty*Number(r.unitCost),0);
    if(!stockSite||!sites.includes(stockSite)){
      stockSite='';
      return section('Stock value by facility','<p class="small muted">Choose a facility to inspect its stock. Values use recorded supply cost and are shown only for facilities in your access scope.</p><div class="table-filters"><label>Find a facility<input type="search" data-facility-search placeholder="Search facility…" autocomplete="off"></label><label>Facility type<select data-facility-type><option value="">All facility types</option>'+[...new Set(sites.map(site=>K.facilities[site].type))].sort().map(type=>'<option>'+esc(type)+'</option>').join('')+'</select></label></div><div class="facility-stock-grid">'+sites.map(site=>{
        const batches=state.stock.filter(r=>r.site===site),products=new Set(batches.map(r=>r.item)).size;
        return '<button type="button" class="facility-stock-card" data-action="stock-facility" data-site="'+esc(site)+'" data-facility-type="'+esc(K.facilities[site].type)+'"><strong>'+esc(K.label(site))+'</strong><span class="muted small">Total stock value</span><b>'+esc(money(siteValue(site)))+'</b><span class="muted small">'+products+' products · '+batches.length+' batches</span></button>';
      }).join('')+'</div>');
    }
    const facilityRows=state.stock.filter(r=>r.site===stockSite).sort((a,b)=>(K.items[a.item].category||'Other medicines').localeCompare(K.items[b.item].category||'Other medicines')||K.items[a.item].name.localeCompare(K.items[b.item].name)||a.expiry.localeCompare(b.expiry));
    const headers=['Item / size','Batch','Expiry','On hand','Available','Cost / unit','Total item value','More details','Expiry action'];
    const rowData=r=>{const itemValue=facilityRows.filter(row=>row.item===r.item).reduce((sum,row)=>sum+row.qty*(Number(row.unitCost)||0),0),writeoff=K.isFacilitySupervisor(role)&&r.expiry<K.today()&&r.qty>0?'<label>Expired quantity<input data-writeoff-qty type="number" min="'+(K.items[r.item].whole?'1':'0.0001')+'" max="'+K.positive(r.qty)+'" step="'+(K.items[r.item].whole?'1':'0.0001')+'" required></label><button type="button" class="button danger" data-action="writeoff" data-item="'+esc(r.item)+'" data-batch="'+esc(r.batch)+'">Confirm write-off</button>':'—';return [esc(K.items[r.item].name),esc(r.batch),esc(date(r.expiry)),quantity(r.qty,r.item),quantity(K.usable(state,r),r.item),
      Number.isFinite(Number(r.unitCost))?esc(money(r.unitCost)):'—','<strong>'+esc(money(itemValue))+'</strong><small class="muted">All batches</small>',
      '<details><summary>Batch details</summary><div class="small muted">Manufacturer: '+esc(r.manufacturer||'—')+' · Supplier: '+esc(r.supplier||'—')+' · Company: '+esc(r.company||'—')+
      '<br>Manufactured: '+(r.manufacturedOn?esc(date(r.manufacturedOn)):'—')+' · Unit cost: '+(Number.isFinite(Number(r.unitCost))?esc(money(r.unitCost)):'—')+
      ' · Batch value: '+esc(money(r.qty*(Number(r.unitCost)||0)))+' · Protected minimum: '+(K.floor(state,r.site,r.item)===null?'—':quantity(K.floor(state,r.site,r.item),r.item))+'</div></details>',writeoff];};
    const expiryStatus=r=>r.expiry<K.today()?'Expired':r.expiry<=K.offset(30)?'Near expiry':'In date';
    const record=r=>({cells:rowData(r),category:K.items[r.item].category||'Other medicines',expiryStatus:expiryStatus(r),searchText:K.items[r.item].name+' '+r.batch+' '+r.manufacturer+' '+r.supplier});
    const expiryFilter={label:'Expiry',options:['In date','Near expiry','Expired'],getValue:r=>r.expiryStatus};
    const allRows=()=>table(['Category',...headers],facilityRows.map(r=>{const entry=record(r);return {cells:[esc(entry.category),...entry.cells],category:entry.category,expiryStatus:entry.expiryStatus,searchText:entry.searchText};}),'No batches are recorded at this facility.',{
      searchLabel:'Search medicine, batch or supplier',selects:[{label:'Category',options:K.categories,getValue:r=>r.category},expiryFilter],
      rowAttributes:r=>'data-search="'+esc(r.searchText)+'"'
    });
    const grouped=[...new Set(facilityRows.map(r=>K.items[r.item].category||'Other medicines'))].map(category=>
      section(category,table(headers,facilityRows.filter(r=>(K.items[r.item].category||'Other medicines')===category).map(record),'No products in this category.',{
        searchLabel:'Search medicine or batch',selects:[expiryFilter],rowAttributes:r=>'data-search="'+esc(r.searchText)+'"'
      }))).join('');
    return section(K.label(stockSite)+' · '+money(siteValue(stockSite)),
      '<div class="actions stock-actions"><button type="button" class="button quiet" data-action="stock-back">← Back to facilities</button><button type="button" class="button '+(stockView==='category'?'primary':'')+'" data-action="stock-view" data-view="category" aria-pressed="'+(stockView==='category')+'">By category</button><button type="button" class="button '+(stockView==='all'?'primary':'')+'" data-action="stock-view" data-view="all" aria-pressed="'+(stockView==='all')+'">All items</button></div><p class="small muted">Product size is part of the item name. Counts use each product’s stock unit; values use recorded supply cost.</p>'+
      (stockView==='all'?allRows():(grouped||'<p class="empty">No batches are recorded at this facility.</p>')));
  }
  function insightsScreen(){
    const sites=Object.keys(K.facilities).filter(canSeeSite);
    const scope=new Set(sites),today=K.today(),cutoff=insightsDays==='all'?null:Date.now()-Number(insightsDays)*86400000;
    const stock=state.stock.filter(row=>scope.has(row.site)),issues=state.dispersals.filter(record=>scope.has(record.site)&&(!cutoff||Date.parse(record.time)>=cutoff));
    const valueOf=rows=>rows.reduce((sum,row)=>sum+row.qty*(Number.isFinite(Number(row.unitCost))?Number(row.unitCost):0),0);
    const expired=stock.filter(row=>row.qty>0&&row.expiry<today),near=stock.filter(row=>row.qty>0&&row.expiry>=today&&row.expiry<=K.offset(30));
    const writeoffs=(state.expiryWriteOffs||[]).filter(row=>scope.has(row.site));
    const bypassed=issues.flatMap(record=>(record.bypassed||[]).map(entry=>({...entry,site:record.site,time:record.time})));
    const issueCountBySite=new Map(sites.map(site=>[site,issues.filter(record=>record.site===site).length]));
    const facilityMetrics=sites.map(site=>{
      const rows=stock.filter(row=>row.site===site),siteExpired=rows.filter(row=>row.qty>0&&row.expiry<today),siteNear=rows.filter(row=>row.qty>0&&row.expiry>=today&&row.expiry<=K.offset(30));
      return {site,value:valueOf(rows),issues:issueCountBySite.get(site)||0,expiredValue:valueOf(siteExpired),expiredQty:siteExpired.reduce((sum,row)=>sum+row.qty,0),nearValue:valueOf(siteNear)};
    });
    const issueTotals=new Map();
    for(const record of issues)for(const row of record.rows){
      const key=record.site+'|'+row.item,prior=issueTotals.get(key)||{site:record.site,item:row.item,qty:0,unit:K.items[row.item].unit};
      prior.qty+=row.qty;issueTotals.set(key,prior);
    }
    const rankedIssues=[...issueTotals.values()].sort((a,b)=>b.qty-a.qty).slice(0,8);
    const noMovement=stock.filter(row=>row.qty>0&&!issues.some(record=>record.site===row.site&&record.rows.some(line=>line.item===row.item)))
      .reduce((map,row)=>{const key=row.site+'|'+row.item;if(!map.has(key))map.set(key,{site:row.site,item:row.item,qty:0,value:0});const entry=map.get(key);entry.qty+=row.qty;entry.value+=row.qty*(Number(row.unitCost)||0);return map;},new Map());
    const issueWindow=insightsDays==='all'?'All recorded activity':'Last '+insightsDays+' days';
    const chart=(title,entries,format)=>section(title,entries.length?'<div class="insight-chart">'+entries.map(entry=>{
      const maximum=Math.max(...entries.map(row=>row.value),1),width=Math.max(entry.value?3:0,Math.round(entry.value/maximum*100));
      return '<div class="chart-row"><span title="'+esc(entry.label)+'">'+esc(entry.label)+'</span><div class="chart-track"><i style="width:'+width+'%"></i></div><strong>'+esc(format(entry))+'</strong></div>';
    }).join('')+'</div>':'<p class="empty">No records in this reporting window.</p>');
    const facilityRows=facilityMetrics.sort((a,b)=>b.issues-a.issues).map(row=>[
      esc(K.label(row.site)),String(row.issues),esc(money(row.value)),esc(money(row.nearValue)),esc(money(row.expiredValue))
    ]);
    const salesRows=rankedIssues.map(row=>[esc(K.items[row.item].name),esc(K.label(row.site)),quantity(row.qty,row.item)]);
    const expiredRows=expired.sort((a,b)=>a.expiry.localeCompare(b.expiry)).map(row=>[
      esc(K.items[row.item].name),esc(K.label(row.site)),esc(row.batch),quantity(row.qty,row.item),esc(date(row.expiry)),esc(money(row.qty*(Number(row.unitCost)||0)))
    ]);
    const slowRows=[...noMovement.values()].sort((a,b)=>b.value-a.value).slice(0,20).map(row=>[
      esc(K.items[row.item].name),esc(K.label(row.site)),quantity(row.qty,row.item),esc(money(row.value))
    ]);
    return '<section class="section"><div class="row between"><div><h2>Reporting window</h2><p class="small muted">Compare free-issue activity with current stock and expiry risk.</p></div><label>Period<select data-insights-period><option value="30" '+(insightsDays==='30'?'selected':'')+'>Last 30 days</option><option value="90" '+(insightsDays==='90'?'selected':'')+'>Last 90 days</option><option value="365" '+(insightsDays==='365'?'selected':'')+'>Last 12 months</option><option value="all" '+(insightsDays==='all'?'selected':'')+'>All recorded activity</option></select></label></div></section>'+
      '<div class="insight-metrics"><article><span>Current stock value</span><strong>'+esc(money(valueOf(stock)))+'</strong><small>All visible facilities</small></article><article><span>Free-issue records</span><strong>'+issues.length.toLocaleString('en-IN')+'</strong><small>'+esc(issueWindow)+'</small></article><article><span>Near-expiry stock value</span><strong>'+esc(money(valueOf(near)))+'</strong><small>Expiry within 30 days</small></article><article><span>Expired stock still on hand</span><strong>'+esc(money(valueOf(expired)))+'</strong><small>'+expired.length+' batches · confirm write-off separately</small></article></div>'+
      chart('Free-issue activity by facility',facilityMetrics.map(row=>({label:K.label(row.site),value:row.issues})),row=>row.value+' records')+
      chart('Most issued medicine and facility',rankedIssues.map(row=>({label:K.items[row.item].name+' · '+K.label(row.site),value:row.qty,unit:row.unit})),row=>Number(row.value).toLocaleString('en-IN')+' '+row.unit)+
      section('Facility stock handling',table(['Facility','Issue records','Current stock value','Near expiry value','Expired on-hand value'],facilityRows,'No facility records.'))+
      section('Medicine and facility issue detail',table(['Medicine','Facility','Quantity issued'],salesRows,'No issues found in '+issueWindow+'.',{searchLabel:'Search medicine or facility'}))+
      section('Expired stock by batch',table(['Medicine','Facility','Batch','On hand','Expiry','Recorded cost'],expiredRows,'No expired on-hand stock in the visible facilities.'))+
      section('Recorded expiry write-offs',table(['Medicine','Facility','Batch','Quantity written off','Date','Staff'],writeoffs.map(row=>[esc(K.items[row.item].name),esc(K.label(row.site)),esc(row.batch),quantity(row.qty,row.item),esc(moment(row.time)),esc(row.staff)]),'No expiry write-offs recorded.'))+
      section('Later-expiry batches issued while earlier batches remained',table(['Medicine','Facility','Issued batch','Issued','Earlier batch still available','Earlier expiry','Available then','Issued at'],bypassed.map(row=>[esc(K.items[row.item].name),esc(K.label(row.site)),esc(row.batch),quantity(row.issued,row.item),esc(row.earlierBatch),esc(date(row.earlierExpiry)),quantity(row.earlierAvailable,row.item),esc(moment(row.time))]),'No batch order exceptions recorded.'))+
      section('Current stock with no recorded issue in this period',table(['Medicine','Facility','On hand','Recorded stock value'],slowRows,'All stocked products have recorded issues in '+issueWindow+'.'))+
      '<p class="small muted">Use these as review cues: low issue counts may reflect demand, recording gaps, or facility workload. “Expired on-hand value” estimates recorded supply cost; actual wastage requires a write-off record. Product quantities use their own stock units and are not directly comparable across different medicines.</p>';
  }
  function hierarchyScreen() {
    const makeNode=site=>{
      const children=Object.keys(K.facilities).filter(child=>K.facilities[child].parent===site&&canSeeSite(child));
      return '<li><span class="tree-node"><strong>'+esc(K.label(site))+'</strong><span class="muted small">'+esc(K.facilities[site].type)+'</span></span>'+
        (children.length?'<ul>'+children.map(makeNode).join('')+'</ul>':'')+'</li>';
    };
    return section('Your facility and children','<p class="small muted">This view starts at your assigned facility and only expands downward. It does not show parent facilities or sibling branches.</p>'+
      '<ul class="facility-tree">'+makeNode(own())+'</ul>');
  }
  function accountsScreen(){
    const sites=Object.keys(K.facilities).filter(canSeeSite);
    const defaultSite=sites[0]||'';
    const form=section('Invite an account','<p class="small muted">Accounts can only be assigned to facilities in your management scope. Public self-registration is disabled.</p><form data-form="account" class="fields" style="margin-top:14px"><label>Full name<input name="name" required maxlength="100"></label><label>Work email<input name="email" type="email" required autocomplete="off"></label><label>Facility<select name="facility" required>'+sites.map((site,index)=>'<option value="'+esc(site)+'" '+(index===0?'selected':'')+'>'+esc(K.label(site))+'</option>').join('')+'</select></label><label>Role<select name="accountRole" required>'+accountRolesForFacility(defaultSite).map(value=>'<option value="'+value+'">'+esc(accountRoleLabels[value])+'</option>').join('')+'</select></label><div><button class="button primary" type="submit">Send invitation</button></div></form>');
    const rows=managedAccounts.map(account=>({cells:[esc(account.display_name||'—'),esc(account.email),esc(K.label(account.facility_id)||account.facility_id),esc(accountRoleLabels[account.role]||account.role),account.active?badge('Active'):badge('Disabled')]}));
    const filters='<form data-form="account-search" class="table-filters"><label>Search name or email<input name="search" type="search" maxlength="80" value="'+esc(accountsSearch)+'" placeholder="Search within your branch"></label><label>Facility<select name="facility"><option value="">All facilities in my scope</option>'+sites.map(site=>'<option value="'+esc(site)+'" '+(site===accountsFacility?'selected':'')+'>'+esc(K.label(site))+'</option>').join('')+'</select></label><label>Role<select name="role"><option value="">All roles</option>'+Object.entries(accountRoleLabels).map(([value,label])=>'<option value="'+value+'" '+(value===accountsRole?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label><button class="button" type="submit">Apply filters</button></form>';
    const first=accountsTotal?accountsPage*100+1:0,last=Math.min((accountsPage+1)*100,accountsTotal);
    const pager='<div class="actions between" style="margin-top:12px"><span class="small muted">'+first+'–'+last+' of '+accountsTotal+' accounts</span><div class="actions">'+button('Previous','accounts-page','data-page="'+Math.max(0,accountsPage-1)+'" '+(accountsPage===0?'disabled':''))+' '+button('Next','accounts-page','data-page="'+(accountsPage+1)+'" '+(last>=accountsTotal?'disabled':''))+'</div></div>';
    return form+section('Accounts in your scope',filters+table(['Name','Email','Assigned facility','Role','Status'],rows,'No accounts found in your scope.',false)+pager);
  }
  function requestsScreen() {
    const writable=K.canCounter(role)||role==='kds'||role==='dds';
    const childOptions=K.isFacilitySupervisor(role)?Object.keys(K.facilities).filter(id=>K.facilities[id].parent===own()&&canSeeSite(id))
      .map(id=>'<option value="'+id+'">'+esc(K.label(id))+'</option>').join(''):'';
    const form=writable?section('New stock request','<form data-form="request">'+(childOptions?'<label>Request for<select name="destination"><option value="">This facility</option>'+childOptions+'</select></label>':'')+'<div class="form-table" id="request-rows">'+rowForm('request')+
      '</div><label>Reason <textarea name="reason" maxlength="250" placeholder="Optional"></textarea></label><div class="actions" style="margin-top:12px">'+
      button('Add item','add-row','data-kind="request"')+'<button class="button primary" type="submit">Submit request</button></div></form>'):'';
    return form+section('Request history',table(['Request','Submitted','Requested items','Decision'],ownRequests().map(req=>[
      esc(req.id)+(req.orderType==='consolidated'?' · Consolidated':'') ,esc(moment(req.time)),req.lines.map(l=>'<div>'+quantity(l.qty,l.item)+' · '+esc(K.items[l.item].name)+' '+badge(l.decision)+'</div>').join(''),
      badge(K.requestStatus(req))
    ]),'No requests submitted.'));
  }
  function receiveScreen() {
    const orders=new Map();
    for(const t of ownReceipts()){
      if(!orders.has(t.req)) orders.set(t.req,[]);
      orders.get(t.req).push(t);
    }
    const forms=[...orders].map(([id,shipments])=>section('Receive order '+id,
      '<form data-form="receive"><p class="small muted">Leave untouched shipments blank. Enter 0 and select “Report remainder missing” if nothing arrived for an item.</p>'+
      table(['Medicine and batch','Dispatched','Previously received','Still due','Receipt'],shipments.map(t=>{
        const due=K.positive(t.qty-t.received-t.loss);
        return [esc(K.items[t.item].name)+'<br><small>'+esc(t.id+' · From '+K.label(t.source)+' · '+t.batch+' · Exp '+date(t.expiry))+'</small>',
          quantity(t.qty,t.item),quantity(t.received,t.item),quantity(due,t.item),
          '<div data-receive-line="'+esc(t.id)+'"><label>Quantity accepted now<input name="qty" type="number" min="0" max="'+due+'" step="'+(K.items[t.item].whole?'1':'0.0001')+
          '"></label><output class="small" aria-live="polite"></output><label><input type="checkbox" name="missing"> Report remainder missing</label></div>'];
      }),'')+'<button class="button primary" type="submit">Confirm receipt</button></form>')).join('');
    return (forms||section('Incoming stock','<p class="empty">No shipments are ready to receive at this facility.</p>'))+
      section('Receipt history',table(['When (IST)','Reference','Recorded by'],state.history.filter(h=>h.site===own()&&h.kind==='Stock received').map(h=>
        [esc(moment(h.time)),esc(h.detail),esc(h.staff)]),'No receipts recorded.'));
  }
  function dispenseScreen() {
    const selected=patients.find(patient=>patient.id===selectedPatientId);
    return section('New free issue','<form data-form="dispense"><input type="hidden" name="patientId" value="'+esc(selected?.id||'')+'"><div class="fields"><label>Find returning patient<input name="patientSearch" type="search" list="patient-options" placeholder="Start typing a patient name…" autocomplete="off"><datalist id="patient-options">'+patients.map(patient=>'<option value="'+esc(patientDisplay(patient))+'"></option>').join('')+'</datalist></label>'+button('Clear / new patient','clear-patient','','quiet')+
      '<label>Patient name<input name="patient" required maxlength="100" autocomplete="off" value="'+esc(selected?.name||'')+'"></label>'+
      '<label>Aadhaar number <small>Demo field · use fictional data</small><input name="aadhaar" inputmode="numeric" maxlength="12" pattern="[0-9]{12}" placeholder="12-digit number"></label>'+
      '<input type="hidden" name="phone" value="'+esc(selected?.phone||'')+'"><input type="hidden" name="address" value="'+esc(selected?.address||'')+'">'+
      '<label>Phone <small>Optional</small><input name="phoneDisplay" type="text" maxlength="30" autocomplete="off" value="'+esc(selected?'XXX':'')+'" '+(selected?'readonly':'')+'></label>'+
      '<label>Address <small>Optional</small><input name="addressDisplay" maxlength="180" autocomplete="off" value="'+esc(selected?'XXX':'')+'" '+(selected?'readonly':'')+'></label></div>'+
      '<div class="form-table" id="dispense-rows">'+rowForm('dispense')+'</div><div class="actions">'+button('Add item or batch','add-row','data-kind="dispense"')+
      '<button class="button primary" type="submit">Confirm free issue</button></div><p class="small muted" style="margin-top:11px">Use fictional details only. Saved patient profiles are shared only within this browser demo and are never shared between devices. Full Aadhaar numbers are never saved; only the last three digits are retained. Patient profile encryption is planned for Phase 2 and is not implemented in this browser demo. The issue time is recorded in IST.</p></form>')+
      '<p class="small muted">Need to add a patient before dispensing? <button type="button" class="text-button" data-action="go" data-page="patients">Open the patient directory</button></p>';
  }
  function patientsScreen(){
    const register=K.canCounter(role)?section('Register a patient','<form data-form="patient" class="fields"><label>Patient name<input name="name" required maxlength="100" autocomplete="off"></label><label>Aadhaar number <small>Optional · last three digits only are retained</small><input name="aadhaar" inputmode="numeric" maxlength="12" pattern="[0-9]{12}" autocomplete="off"></label><label>Phone <small>Optional</small><input name="phone" type="tel" maxlength="30" autocomplete="off"></label><label>Address <small>Optional</small><input name="address" maxlength="180" autocomplete="off"></label><div><button class="button primary" type="submit">Save patient</button></div></form>'):'';
    const rows=patients.map(patient=>[esc(patient.name), 'XXX','XXX',esc(maskedAadhaar(patient)),esc(moment(patient.updatedAt)),
      pages().includes('dispense')?button('Use at counter','use-patient','data-patient="'+esc(patient.id)+'"','quiet'):'<span class="muted">Profile available</span>']);
    return register+section('Shared patient directory',
      '<p class="small muted">Names are shown to help find profiles. Phone and address are masked as XXX; Aadhaar is masked except for its last three digits. This directory is saved in this browser only. Do not enter real patient data. Phase 2: encrypt patient profile data at rest and use authenticated, audited access.</p>'+
      table(['Patient','Phone','Address','Aadhaar','Last updated',''],rows,'No patients registered yet.',{searchLabel:'Search patients by name'}));
  }
  function dispensingHistoryScreen(){
    const records=state.dispersals.filter(d=>d.site===own());
    const rows=records.map(record=>{
      const person=patients.find(patient=>patient.id===record.patientId);
      return [esc(moment(record.time)),esc(person?.name||record.patient.name),record.rows.map(row=>'<div>'+esc(K.items[row.item].name)+' · '+quantity(row.qty,row.item)+' · '+esc(row.batch)+' · Exp '+esc(date(row.expiry))+'</div>').join('')];
    });
    return section('Dispensing history',table(['Time (IST)','Patient','Items issued'],rows,'No free issues recorded.',{searchLabel:'Search patient, medicine or batch'}));
  }
  function lineDetails(req,line) {
    const keys=reqKeys(req,line);
    const needs=K.canReview(role,req,line,state) && K.uncovered(state,line)>0;
    const can=(needs||K.canAct(role,line,req)) && K.uncovered(state,line)>0;
    const officer=K.canOfficer(role,line);
    const sources=K.sources(state,role,req,line).filter(row=>canSeeSite(row.site));
    let controls='';
    if (needs || officer) controls='<div class="actions">'+button('Approve',officer?'officer':'decision',keys+' data-decision="yes"','primary')+
      button('Reject',officer?'officer':'decision',keys+' data-decision="no"','danger')+'</div>';
    if (can&&!needs) {
      if (sources.length) {
        const options=sources.map(row=>{
          const cap=Math.min(K.transferable(state,row),K.uncovered(state,line));
          return '<option value="'+esc(row.site+'|'+row.batch)+'" data-cap="'+cap+'">'+esc(K.label(row.site)+' · '+row.batch+' · Exp '+date(row.expiry)+' · '+cap+' '+K.items[row.item].unit+' transferable')+'</option>';
        }).join('');
        controls='<form data-form="allocate" '+keys+'><div class="fields"><label>Stock source and batch<select name="source">'+options+
          '</select></label><label>Quantity to reserve<input name="qty" type="number" min="0.0001" max="'+Math.min(K.transferable(state,sources[0]),K.uncovered(state,line))+
          '" step="any" required></label><div><button class="button primary" type="submit">Reserve from source</button></div></div></form>'+
          '<p class="rule" style="margin-top:12px">Transferable quantity excludes other reservations and protects an HWC’s minimum.</p>';
      }
      const childRows=K.sortSources(state.stock.filter(row=>row.item===line.item&&row.site!==(req.destination||req.site)&&canSeeSite(row.site)&&K.facilities[row.site]?.parent===own()&&
        K.facilities[row.site]?.type==='HWC'&&K.transferable(state,row)>0),req.destination||req.site);
      if(childRows.length){
        const opts=childRows.map(row=>'<option value="'+esc(row.site+'|'+row.batch)+'" data-cap="'+Math.min(K.transferable(state,row),K.uncovered(state,line))+'">'+
          esc(K.label(row.site)+' · '+row.batch+' · Exp '+date(row.expiry)+' · up to '+Math.min(K.transferable(state,row),K.uncovered(state,line))+' '+K.items[row.item].unit)+'</option>').join('');
        controls+='<form data-form="supply" '+keys+' style="margin-top:12px"><div class="fields"><label>Ask a child HWC to supply<select name="source">'+opts+
          '</select></label><label>Quantity<input name="qty" type="number" min="1" step="1" max="'+Math.min(K.transferable(state,childRows[0]),K.uncovered(state,line))+'" required></label>'+
          '<div><button class="button primary" type="submit">Send supply request</button></div></div><p class="small muted">The supplying HWC approves and dispatches to this UPHC/RPHC. The store receives it here, then dispatches it onward to the requesting HWC.</p></form>';
      }
      controls+='<div class="actions" style="margin-top:10px">'+button(line.queue==='cds'?'Refer to officer approval':'Forward remaining shortage','escalate',keys,'')+'</div>';
      if (!sources.length && line.case?.status==='Approved · Awaiting stock') {
        controls+='<p class="rule">Officer approval is complete. CDS can now create a direct shipment to the requester.</p>';
      }
    }
    if (line.case?.status==='Reviewing' && seesCurrentDesk(line)) controls+='<p class="small muted" style="margin-top:9px">Current approval desk · '+esc(K.label(K.chain[line.case.step]))+'</p>';
    const trail=line.trail.filter(event=>K.chain.findIndex(key=>K.label(key)===event.desk)<=officerRank(role));
    if(trail.length)controls+='<details><summary class="small">Activity ('+trail.length+')</summary>'+trail.map(e=>
      '<div class="small muted">'+esc(e.action)+' · '+esc(e.desk)+' · '+quantity(e.quantity,line.item)+'</div>').join('')+'</details>';
    const destination=req.destination||req.site;
    return [esc(K.items[line.item].name),quantity(line.qty,line.item),quantity(K.available(state,destination,line.item),line.item),quantity(line.received,line.item),
      quantity(K.commitment(state,line),line.item),quantity(K.uncovered(state,line),line.item),badge(caseLabel(line)),controls||'<span class="muted">No action</span>'];
  }
  function approvalsScreen() {
    const available=state.requests.filter(req=>canSeeSite(req.site));
    const active=available.find(req=>req.id===openRequest);
    if(active){
      const detail=section('Order '+active.id,'<div class="stack"><p class="muted small"><strong>Placed:</strong> '+esc(moment(active.time))+'</p>'+
        '<p class="muted small"><strong>Requested by:</strong> '+esc(active.requestedBy||K.label(active.site))+' · Deliver to '+esc(K.label(active.destination||active.site))+'</p></div>'+table(
      ['Item','Requested','Destination usable stock','Received','Reserved / in transit','Remaining','Decision','Approval and sourcing'],active.lines.map(line=>lineDetails(active,line)),'This order has no item lines.'));
      return detail+'<div class="actions" style="margin-bottom:16px">'+button('Back to orders','close-order','','quiet')+'</div>';
    }
    const demand=K.consolidationDemand(state,role);
    const upstreamOrders=state.requests.filter(req=>req.site===own()&&req.orderType==='consolidated');
    const upstreamRegister=upstreamOrders.length?section('My consolidated upstream orders',table(['Order ID','Placed (IST)','Items and accepted quantities','Approval',''],upstreamOrders.map(req=>({cells:[
      esc(req.id),esc(moment(req.time)),req.lines.map(l=>esc(K.items[l.item].name)+' · ordered '+quantity(l.qty,l.item)+' · received '+quantity(l.received,l.item)).join('<br>'),badge(K.requestStatus(req)),
      button('Open upstream order','open-order','data-open-request="'+req.id+'"','quiet')],status:K.requestStatus(req)})),'No consolidated upstream orders yet.',{searchLabel:'Search order or product',selects:[{label:'Approval status',options:['Pending','Approved','Rejected','Mixed decision'],getValue:r=>r.status}]})) : '';
    const consolidate=demand.length?section('Create a consolidated upstream order',
      '<p class="small muted">These totals combine unbatched requests from facilities directly below you. Adjust quantities, remove a line by setting it to zero, or add a catalogue medicine to this order. The shipment is received into '+esc(K.label(own()))+' before you allocate stock to child requests.</p>'+
      '<form data-form="consolidate"><div class="table-wrap"><table><thead><tr><th>Item</th><th>Pending below</th><th>Order quantity ('+esc('item unit')+')</th><th>Included requests</th></tr></thead><tbody>'+demand.map(row=>
        '<tr class="consolidation-line" data-item="'+esc(row.item)+'"><td>'+esc(K.items[row.item].name)+'</td><td>'+quantity(row.qty,row.item)+'</td><td><input aria-label="Order quantity · '+esc(K.items[row.item].name)+'" name="qty" type="number" min="0" step="any" value="'+row.qty+'"></td><td><details><summary>'+row.sourceLines.length+' included requests</summary>'+row.sourceLines.map(source=>'<div class="small muted">'+esc(source.requestId)+' · '+esc(source.requestedBy)+' · '+quantity(source.qty,row.item)+'</div>').join('')+'</details></td></tr>').join('')+
      '</tbody></table></div><div id="consolidate-rows" class="form-table"></div><div class="actions" style="margin-top:12px">'+button('Add medicine','add-row','data-kind="consolidate"')+'<button class="button primary" type="submit">Create upstream order</button></div></form>'):'';
    const rows=available.filter(req=>req.site!==own()).map(req=>({cells:[
      esc(req.id),esc(req.requestedBy||K.label(req.site)),esc(moment(req.time)),badge(K.requestStatus(req)),
      button('Open order','open-order','data-open-request="'+req.id+'"','quiet')],status:K.requestStatus(req)}));
    return upstreamRegister+consolidate+section('Child orders awaiting your review or action',table(['Order ID','Requested by','Placed (IST)','Status',''],rows,'No visible child requests at this desk.',{searchLabel:'Search order or requester',selects:[{label:'Status',options:['Pending','Approved','Rejected','Mixed decision'],getValue:r=>r.status}]}));
  }
  function transfersScreen() {
    const transfers=manageable();
    return section('Transfer register',table(['Transfer','Item and batch','Route','Quantity','State','Action'],transfers.map(t=>{
      const attr='data-transfer="'+t.id+'"';
      let action='';
      if (t.status==='Reserved'||t.status==='Staged') action=button(t.status==='Staged'?'Dispatch next leg':'Confirm dispatch','dispatch',attr,'primary');
      if (t.status==='In transit'&&!K.readyToReceive(t)) action=button('Receive at '+K.label(t.path[t.leg+1]),'stage',attr);
      if (K.readyToReceive(t)) action=t.received>0?button('Resolve as short','loss',attr):'<span class="muted small">Receiving facility acts next</span>';
      return {cells:[esc(t.id),esc(K.items[t.item].name)+'<br><small>'+esc(t.batch)+'</small>',esc(t.path.map(K.label).join(' → ')),
        quantity(t.qty,t.item),badge(t.status),action],status:t.status};
    }),'No transfers in this branch.',{searchLabel:'Search transfer, item, batch or facility',selects:[{label:'Transfer status',options:['Reserved','Staged','In transit','Received','Closed short'],getValue:r=>r.status}]}));
  }
  function ordersScreen() {
    const rows=state.transfers.filter(t=>canSeeSite(t.source)||canSeeSite(t.dest));
    return section('Order and stock update register',table(['Order / transfer','Item','Batch / expiry','Source → destination','Sent','Received','Status'],rows.map(t=>({cells:[
      esc(t.req+' / '+t.id),esc(K.items[t.item].name),esc(t.batch+' · '+date(t.expiry)),esc(K.label(t.source)+' → '+K.label(t.dest)),
      quantity(t.status==='Reserved'?0:t.qty,t.item),quantity(t.received,t.item),badge(t.status)+
      (t.loss?' · '+quantity(t.loss,t.item)+' missing':'')+
      (t.dest===own()&&K.canReceive(role)&&K.readyToReceive(t)?' '+go('Receive shipment','receive','quiet'):'')],status:t.status})),'No shipment updates are available to this role.',{searchLabel:'Search order, product, batch or facility',selects:[{label:'Status',options:['Reserved','Staged','In transit','Received','Closed short'],getValue:r=>r.status}]}));
  }
  function supplyScreen() {
    const pending=(state.supplyRequests||[]).filter(s=>s.source===own());
    return section('Requests to this HWC',table(['Supply request','Original request','Destination','Item / batch','Quantity','Status','Decision'],pending.map(s=>({cells:[
      esc(s.id),esc(s.req),esc(K.label(s.dest)),esc(K.items[s.item].name+' · '+s.batch),quantity(s.qty,s.item),badge(s.status),
      s.status==='Pending'?button('Approve','supply-decision','data-supply="'+s.id+'" data-decision="yes"','primary')+' '+button('Reject','supply-decision','data-supply="'+s.id+'" data-decision="no"','danger'):
        s.transfer?'Open Transfers to dispatch':'—'],status:s.status})),'No supply requests are waiting at this HWC.',{searchLabel:'Search request, item or destination',selects:[{label:'Status',options:['Pending','Approved','Rejected'],getValue:r=>r.status}]}));
  }
  function intakeScreen() {
    return section('Add medicine to CDS catalogue','<p class="small muted">Only CDS can create catalogue products. Enter the product size, category, and unit used for stock counts.</p><form data-form="add-item" class="fields" style="margin-top:12px">'+
      '<label>Medicine / product name<input name="name" required maxlength="80"></label><label>Product size<input name="size" required maxlength="40" placeholder="e.g. 20 mL, 500 mg, 50 tablets/strip"></label>'+
      '<label>Category<select name="category" required>'+K.categories.map(category=>'<option value="'+esc(category)+'">'+esc(category)+'</option>').join('')+'</select></label><label>Count unit<input name="unit" required maxlength="24" placeholder="e.g. units, strips, vials"></label><label>Tablets per strip <small>Optional</small><input name="perPack" type="number" step="1" min="1" placeholder="e.g. 50"></label>'+
      '<div><button class="button primary" type="submit">Add medicine</button></div></form>')+
      section('CDS batch goods receipt','<p class="small muted">Capture the received batch and supplier details. There is no selling price; this records supply cost only.</p><form data-form="intake"><div class="fields">'+
      searchableSelect('item','Catalogue medicine',itemOptions(),'Select medicine')+
      '<label>Batch number<input name="batch" required maxlength="40"></label><label>Manufacturer<input name="manufacturer" required maxlength="100"></label>'+
      '<label>Supplier<input name="supplier" required maxlength="100"></label><label>Company<input name="company" required maxlength="100"></label>'+
      '<label>Manufacturing date<input name="manufacturedOn" type="date" max="'+K.today()+'" required></label><label>Expiry date<input name="expiry" type="date" min="'+K.today()+'" required></label>'+
      '<label>Accepted quantity<input type="number" name="qty" step="any" min="0.0001" required></label><label>Supply cost per unit (₹)<input type="number" name="unitCost" step="0.01" min="0" required></label></div>'+
      '<div class="actions" style="margin-top:12px"><button type="submit" class="button primary">Post goods receipt</button></div></form>')+
      section('Goods receipt history',table(['When (IST)','Batch and receipt details'],state.history.filter(h=>h.kind==='CDS goods receipt').map(h=>[esc(moment(h.time)),esc(h.detail)]),'No external receipts recorded.'));
  }
  function alertsScreen() {
    const active=K.alerts(state,role).filter(alert=>canSeeSite(alert.site));
    const delivery=['supervisor','reader'].includes(K.roles[role].kind);
    return section('Current stock alerts',table(['Alert','Facility','Item','Details','Notification'],active.map(x=>({cells:[
      badge(x.title),esc(K.label(x.site)),esc(K.items[x.item].name),esc(x.detail),(delivery?'Dashboard · Email preview':'Dashboard')
    ],type:x.title})),'No active alerts in your scope.',{searchLabel:'Search facility, medicine or batch',selects:[{label:'Alert type',options:['Low stock','Near expiry','Expired','Missing shipment stock'],getValue:r=>r.type}]}))+(delivery?'<p class="small muted" style="margin-top:12px">Email is previewed in this demo. Messages are not sent.</p>':'');
  }
  function historyScreen() {
    const rows=state.history.filter(h=>canSeeSite(h.site)&&
      (K.roles[role].kind==='supervisor'||K.roles[role].kind==='officer'||['Request submitted','Stock received','Free issue confirmed'].includes(h.kind))&&
      (!Object.values(K.officers).includes(h.staff)||K.chain.findIndex(key=>K.label(key)===h.staff)<=officerRank(role)));
    const reqs=state.requests.filter(req=>canSeeSite(req.site));
    return section('Request details',table(['Order','Requested by','Placed','Items and status','Dispensing history'],reqs.map(req=>({cells:[esc(req.id),esc(req.requestedBy||K.label(req.site)),esc(moment(req.time)),req.lines.map(line=>esc(K.items[line.item].name)+' · '+quantity(line.qty,line.item)+' · '+badge(line.decision)).join('<br>'),state.dispersals.filter(d=>d.site===req.site).flatMap(d=>d.rows.filter(item=>req.lines.some(line=>line.item===item.item)).map(item=>esc(K.items[item.item].name)+' · '+quantity(item.qty,item.item)+' · '+esc(d.patient.name)+' · '+esc(moment(d.time)))).join('<br>')||'—'],searchText:req.id+' '+req.site})),'No requests in scope.',{searchLabel:'Search order or requester'}))+
      section('Activity history',table(['When (IST)','Facility','Action','Reference','Recorded by'],rows.map(h=>({cells:[
      esc(moment(h.time)),esc(K.label(h.site)),esc(h.kind),esc(h.detail),esc(h.staff)],action:h.kind})),'No activity recorded for this role.',{searchLabel:'Search activity, reference or facility',selects:[{label:'Action',options:[...new Set(rows.map(h=>h.kind))].sort(),getValue:r=>r.action}]}));
  }
  const screens={home:homeScreen,stock:stockScreen,insights:insightsScreen,hierarchy:hierarchyScreen,requests:requestsScreen,receive:receiveScreen,
    dispense:dispenseScreen,dispensingHistory:dispensingHistoryScreen,patients:patientsScreen,approvals:approvalsScreen,transfers:transfersScreen,
    supply:supplyScreen,orders:ordersScreen,intake:intakeScreen,alerts:alertsScreen,history:historyScreen,accounts:accountsScreen};

  async function refreshAccounts(){try{const result=await window.KDMCAuth.listAccounts({page:accountsPage,page_size:100,search:accountsSearch,facility_id:accountsFacility,role:accountsRole});managedAccounts=result.accounts;accountsTotal=result.total;if(tab==='accounts')render();}catch(error){notify(error.message,true);}}
  document.addEventListener('kdmc:authenticated',event=>{
    const profile=event.detail;authProfile=profile;
    (profile.scope||[]).forEach(site=>{K.facilities[site.id]={name:site.name,type:site.type,...(site.parent_id?{parent:site.parent_id}:{})};});
    const id=profile.role==='facility_admin'&&profile.facility_id==='cds'?'cds':profile.role==='purchase'?'purchase':
      ['cpo','mo','moh','dc','ac','com'].includes(profile.role)?profile.role:'account_'+profile.user_id;
    const kind=profile.role==='facility_admin'?'supervisor':profile.role==='purchase'?'purchase':
      ['cpo','mo','moh','dc','ac','com'].includes(profile.role)?'officer':profile.role;
    K.roles[id]={site:profile.facility_id,kind,label:profile.role==='facility_admin'?profile.facility.name+' · Administrator':
      profile.role==='supervisor'?profile.facility.name+' · Supervisor':
      profile.role==='counter'?profile.facility.name+' · Counter':profile.role==='reader'?profile.facility.name+' · Read only':undefined};
    role=id;roleSelect.closest('.role-switch').hidden=true;tab='home';openRequest=null;stockSite='';render();
    if(profile.can_manage_accounts)refreshAccounts();
  });

  const optionsFor = (ids) => ids.map(id=>'<option value="'+id+'">'+esc(K.roleLabel(id))+'</option>').join('');
  roleSelect.innerHTML='<optgroup label="HWC counters">'+optionsFor(['a','b','c','d','e','f','aread'])+
    '</optgroup><optgroup label="Health centres">'+optionsFor(['x','xentry','y','kr','dz','dr'])+
    '</optgroup><optgroup label="Distribution">'+optionsFor(['kds','dds','cds','purchase'])+
    '</optgroup><optgroup label="Officer approvals">'+optionsFor(Object.keys(K.officers))+'</optgroup>';
  roleSelect.value=role;
  roleSelect.addEventListener('change',()=>{if(authProfile)return;role=roleSelect.value;openRequest=null;stockSite='';tab='home';render();});
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-action]');
    if(!trigger)return;
    const {action,page,request,line,transfer,decision,kind}=trigger.dataset;
    if(action==='go'){tab=page;render();main.querySelector('h1')?.focus();return;}
    if(action==='accounts-page'){accountsPage=Number(trigger.dataset.page)||0;refreshAccounts();return;}
    if(action==='stock-facility'){stockSite=trigger.dataset.site;stockView='category';render();return;}
    if(action==='stock-back'){stockSite='';render();return;}
    if(action==='stock-view'){stockView=trigger.dataset.view==='all'?'all':'category';render();return;}
    if(action==='clear-list-filters'){
      const scope=trigger.closest('.section');scope.querySelectorAll('[data-table-search]').forEach(input=>input.value='');
      scope.querySelectorAll('[data-table-filter]').forEach(select=>select.value='');applyTableFilters(scope);return;
    }
    if(action==='writeoff'){
      const input=trigger.closest('td').querySelector('[data-writeoff-qty]');
      if(!input.reportValidity())return;
      transact(draft=>K.writeOffExpired(draft,role,trigger.dataset.item,trigger.dataset.batch,input.value),'Expiry write-off recorded.');return;
    }
    if(action==='use-patient'){selectedPatientId=trigger.dataset.patient;tab='dispense';render();return;}
    if(action==='clear-patient'){
      selectedPatientId='';const form=main.querySelector('form[data-form="dispense"]');
      if(form){form.elements.patientId.value='';form.elements.patientSearch.value='';form.elements.patient.value='';form.elements.aadhaar.value='';form.elements.phone.value='';form.elements.address.value='';form.elements.phoneDisplay.value='';form.elements.addressDisplay.value='';form.elements.phoneDisplay.readOnly=false;form.elements.addressDisplay.readOnly=false;form.elements.patient.focus();}
      return;
    }
    if(action==='add-row'){
      const context=document.querySelector('#'+kind+'-rows');
      context.insertAdjacentHTML('beforeend',rowForm(kind));
      context.lastElementChild.querySelector('select').focus();
      return;
    }
    if(action==='remove-row'){
      const row=trigger.closest('.form-line');
      if(row.parentElement.children.length>1)row.remove();
      else notify('Keep one item line.',true);
      return;
    }
    if(action==='open-order'){openRequest=trigger.dataset.openRequest;render();return;}
    if(action==='close-order'){openRequest=null;render();return;}
    if(action==='supply-decision'){
      transact(draft=>K.decideSupplyRequest(draft,role,draft.supplyRequests.find(s=>s.id===trigger.dataset.supply),decision==='yes'),
        decision==='yes'?'Supply approved. Dispatch it from Transfers.':'Supply request rejected.');return;
    }
    if(['dispatch','stage','loss'].includes(action)){
      if(action==='loss'&&!window.confirm('Close the unreceived part of this shipment as short? The request will still show the quantity due.'))return;
      const fn={dispatch:'dispatch',stage:'stage',loss:'resolveLoss'}[action];
      transact(draft=>K[fn](draft,role,K.transfer(draft,transfer)),{dispatch:'Dispatch confirmed.',stage:'Intermediate receipt recorded.',loss:'Short shipment recorded.'}[action]);
      return;
    }
    if(['decision','officer','escalate'].includes(action)){
      transact(draft=>{
        const req=K.request(draft,request);
        const target=K.lineOf(req,line);
        if(action==='officer')K.officerDecision(draft,role,req,target,decision==='yes');
        if(action==='decision')K.decide(draft,role,req,target,decision==='yes');
        if(action==='escalate')K.escalate(draft,role,req,target);
      },action==='escalate'?'Shortage forwarded.':'Decision recorded.');
    }
  });
  document.addEventListener('change',event=>{
    const elem=event.target;
    if(elem.name==='facility'&&elem.form?.dataset.form==='account'){
      const roleField=elem.form.elements.accountRole,current=roleField.value,choices=accountRolesForFacility(elem.value);
      roleField.innerHTML=choices.map(value=>'<option value="'+value+'">'+esc(accountRoleLabels[value])+'</option>').join('');
      if(choices.includes(current))roleField.value=current;
      return;
    }
    if(elem.id==='stock-site'){stockSite=elem.value;render();return;}
    if(elem.matches('[data-table-filter]')){applyTableFilters(elem.closest('.section'));return;}
    if(elem.matches('[data-facility-type]')){applyFacilityFilters();return;}
    if(elem.matches('[data-insights-period]')){insightsDays=elem.value;render();return;}
    if(elem.name==='patientSearch'){
      const matches=patients.filter(patient=>patientDisplay(patient)===elem.value),person=matches.length===1?matches[0]:null,form=elem.form;
      if(matches.length>1){selectedPatientId='';form.elements.patientId.value='';notify('More than one patient has this name. Use the patient directory to select the correct profile.',true);return;}
      selectedPatientId=person?.id||'';form.elements.patientId.value=person?.id||'';
      if(person){form.elements.patient.value=person.name;form.elements.phone.value=person.phone;form.elements.address.value=person.address;form.elements.phoneDisplay.value='XXX';form.elements.addressDisplay.value='XXX';form.elements.phoneDisplay.readOnly=true;form.elements.addressDisplay.readOnly=true;form.elements.aadhaar.value='';}
      else{form.elements.phone.value='';form.elements.address.value='';form.elements.phoneDisplay.value='';form.elements.addressDisplay.value='';form.elements.phoneDisplay.readOnly=false;form.elements.addressDisplay.readOnly=false;}
      return;
    }
    if(elem.name==='source'&&elem.form?.dataset.form==='allocate'){
      elem.form.elements.qty.max=elem.selectedOptions[0].dataset.cap;
    }
    if(elem.name==='source'&&elem.form?.dataset.form==='supply')elem.form.elements.qty.max=elem.selectedOptions[0].dataset.cap;
  });
  main.addEventListener('submit',event=>{
    event.preventDefault();
    const form=event.target;
    const data=new FormData(form);
    const val=key=>String(data.get(key)||'');
    const kind=form.dataset.form;
    if(kind==='account-search'){
      accountsSearch=val('search').trim();accountsFacility=val('facility');accountsRole=val('role');accountsPage=0;refreshAccounts();return;
    }
    if(kind==='account'){
      window.KDMCAuth.createAccount({display_name:val('name'),email:val('email'),facility_id:val('facility'),role:val('accountRole')})
        .then(()=>{notify('Invitation sent and the account assigned.');form.reset();refreshAccounts();})
        .catch(error=>notify(error.message,true));
      return;
    }
    if(kind==='patient'){
      try{const profile=savePatientProfile({id:localId(),name:val('name'),phone:val('phone'),address:val('address'),aadhaar:val('aadhaar')});selectedPatientId=profile.id;render();notify('Patient saved in this browser’s shared demo directory.');}
      catch(error){notify(error.message,true);}return;
    }
    if(kind==='request'||kind==='dispense'){
      const rows=[...form.querySelectorAll('.form-line')].map(row=>{
        const [item,batch]=row.querySelector('select').value.split('|');
        return {item,batch,qty:row.querySelector('input[name="qty"]').value};
      });
      if(kind==='request')transact(draft=>K.createRequest(draft,role,rows,val('reason'),val('destination')||own()),'Stock request submitted.');
      else {
        const profile={id:val('patientId')||localId(),name:val('patient').trim(),phone:val('phone'),address:val('address')};
        transact(draft=>K.dispense(draft,role,{...profile,aadhaar:val('aadhaar')},rows),'Free issue posted and patient profile saved.',()=>{savePatientProfile({...profile,aadhaar:val('aadhaar')});selectedPatientId=profile.id;});
      }
    }
    if(kind==='consolidate')transact(draft=>{
      const entries=[...form.querySelectorAll('.consolidation-line')].map(row=>({item:row.dataset.item,qty:row.querySelector('input[name="qty"]').value}))
        .concat([...form.querySelectorAll('#consolidate-rows .form-line')].map(row=>({item:row.querySelector('select[name="item"]').value,qty:row.querySelector('input[name="qty"]').value})));
      const totals=new Map();for(const row of entries)if(row.item&&Number(row.qty)>0)totals.set(row.item,(totals.get(row.item)||0)+Number(row.qty));
      K.createConsolidatedOrder(draft,role,[...totals].map(([item,qty])=>({item,qty})));
    },'Consolidated upstream order created. It will be delivered to your store.');
    if(kind==='allocate')transact(draft=>{
      const req=K.request(draft,form.dataset.request), line=K.lineOf(req,form.dataset.line);
      const [site,batch]=val('source').split('|');
      K.allocate(draft,role,req,line,K.stockRow(draft,site,line.item,batch),val('qty'));
    },'Stock reserved. Open Transfers to dispatch it.');
    if(kind==='supply')transact(draft=>{
      const req=K.request(draft,form.dataset.request),line=K.lineOf(req,form.dataset.line),[site,batch]=val('source').split('|');
      K.createSupplyRequest(draft,role,req,line,K.stockRow(draft,site,line.item,batch),val('qty'));
    },'Supply request sent to the selected HWC.');
    if(kind==='receive')transact(draft=>{
      const entries=[...form.querySelectorAll('[data-receive-line]')].filter(row=>row.querySelector('[name="qty"]').value!==''||row.querySelector('[name="missing"]').checked);
      K.must(entries.length,'Enter a received quantity for at least one shipment.');
      for(const row of entries)K.receive(draft,role,K.transfer(draft,row.dataset.receiveLine),row.querySelector('[name="qty"]').value,row.querySelector('[name="missing"]').checked);
    },'Receipt posted to your inventory.');
    if(kind==='intake')transact(draft=>K.supplierReceipt(draft,role,{item:val('item'),batch:val('batch'),manufacturer:val('manufacturer'),supplier:val('supplier'),company:val('company'),manufacturedOn:val('manufacturedOn'),expiry:val('expiry'),qty:val('qty'),unitCost:val('unitCost')}),'CDS stock updated with batch and supply-cost details.');
    if(kind==='add-item')transact(draft=>K.addItem(draft,role,{name:val('name'),size:val('size'),unit:val('unit'),category:val('category'),perPack:val('perPack')}),'Medicine added to CDS catalogue.');
  });
  main.addEventListener('input',event=>{
    const target=event.target;
    if(target.matches('[data-receive-line] input[name="qty"]')){
      target.closest('[data-receive-line]').querySelector('output').value=target.value===''?'':K.positive(Number(target.max)-Number(target.value))+' still due';
    }
    if(target.matches('[data-table-search]')){applyTableFilters(target.closest('.section'));return;}
    if(target.matches('[data-facility-search]')){applyFacilityFilters();return;}
    if(target.name==='patientSearch'){
      const matches=patients.filter(patient=>patientDisplay(patient)===target.value),person=matches.length===1?matches[0]:null;
      if(!person){selectedPatientId='';target.form.elements.patientId.value='';target.form.elements.phone.value='';target.form.elements.address.value='';target.form.elements.phoneDisplay.value='';target.form.elements.addressDisplay.value='';target.form.elements.phoneDisplay.readOnly=false;target.form.elements.addressDisplay.readOnly=false;}
      return;
    }
    if(target.name==='patient'&&selectedPatientId){selectedPatientId='';target.form.elements.patientId.value='';target.form.elements.phone.value='';target.form.elements.address.value='';target.form.elements.phoneDisplay.value='';target.form.elements.addressDisplay.value='';target.form.elements.phoneDisplay.readOnly=false;target.form.elements.addressDisplay.readOnly=false;}
    if(target.name==='phoneDisplay'){target.form.elements.phone.value=target.value;return;}
    if(target.name==='addressDisplay'){target.form.elements.address.value=target.value;return;}
    const input=target.closest('.search-pick');
    if(!input)return;
    const select=input.parentElement.querySelector('select');
    const needle=input.value.trim().toLocaleLowerCase();
    for(const option of select.options){
      if(!option.value){option.hidden=false;continue;}
      option.hidden=!!needle&&!option.textContent.toLocaleLowerCase().includes(needle);
    }
    if(needle){
      const match=[...select.options].find(option=>option.value&&option.textContent.toLocaleLowerCase().includes(needle));
      if(match)select.value=match.value;
    }
  });
  render();
})();
