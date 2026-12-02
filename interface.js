(() => {
  'use strict';
  const K = KDMC, storeKey = 'kdmc-store-demo-v7';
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
    requests:['My requests','Submit a request and view decisions for your facility.'],
    receive:['Receive stock','Confirm what actually arrived at your facility.'],
    dispense:['Dispense to patient','Record exactly what was handed out for free.'],
    approvals:['Approvals and sourcing','Consolidate child requests, then approve and fulfil each request line.'],
    transfers:['Transfers','Coordinate dispatch, intermediate stops, and short shipments.'],
    intake:['CDS goods receipt','Add accepted external deliveries to central stock.'],
    alerts:['Alerts','Review low stock and batch expiry within your scope.'],
    history:['History','Stock activity recorded within your scope.']
    ,supply:['Supply requests','Approve and dispatch requests for stock from this HWC.'],
    orders:['Order / stock updates','Follow each requested quantity through shipment and receipt.'],
    hierarchy:['Facility hierarchy','View your facility and the facilities below it.']
  };
  let state;
  try { const saved = JSON.parse(localStorage.getItem(storeKey)); if(saved?.catalog)Object.assign(K.items,saved.catalog); state = saved?.version === 1 ? saved : K.init(); }
  catch { state = K.init(); }
  let role = 'a', tab = 'home', openRequest = null, flashTimer, stockSite = '', stockView = 'category';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const own = () => K.roles[role].site;
  const date = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'}).format(new Date(value));
  const moment = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value));
  const quantity = (n,item) => '<span class="number">'+esc(K.fmt(n).toLocaleString('en-IN'))+'</span> '+esc(K.items[item].unit);
  const money = value => '₹'+Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const button = (text,action,extra='',style='') => '<button type="button" class="button '+style+'" data-action="'+action+'" '+extra+'>'+esc(text)+'</button>';
  const go = (text,page,style='') => button(text,'go','data-page="'+page+'"',style);
  const badge = text => {
    const tone = ['Approved','Received','Confirmed'].includes(text) ? 'good' : /Rejected|Expired|short/i.test(text) ? 'bad' : /Pending|waiting|stock|expiry|transit|Reserved/i.test(text) ? 'wait' : '';
    return '<span class="badge '+tone+'">'+esc(text)+'</span>';
  };
  const section = (title,body) => '<section class="section"><h2>'+esc(title)+'</h2>'+body+'</section>';
  const table = (headers,rows,empty='No records yet.') => rows.length ?
    '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>' :
    '<p class="empty">'+esc(empty)+'</p>';
  const reqKeys = (req,line) => 'data-request="'+req.id+'" data-line="'+line.id+'"';
  const ownRequests = () => state.requests.filter(req=>req.site===own());
  const ownReceipts = () => state.transfers.filter(t=>t.dest===own()&&K.readyToReceive(t));
  const manageable = () => state.transfers.filter(t=>K.canManageTransfer(role,t));
  const branchLines = () => state.requests.filter(req=>K.canSeeSite(role,req.site))
    .flatMap(req=>req.lines.map(line=>({req,line})));
  const officerRank = role => K.chain.indexOf(role);
  const seesCurrentDesk = line => officerRank(role) >= line.case.step;
  const caseLabel = line => line.case?.status==='Reviewing' && !seesCurrentDesk(line)
    ? 'Escalated' : (line.case?.status || line.decision);
  function inbox() {
    return branchLines().filter(({req,line}) =>
      (K.canReview(role,req,line,state)||K.canOfficer(role,line)||K.canAct(role,line,req)) && K.outstanding(line)>0);
  }
  function pages() {
    if (K.roles[role].kind==='officer') return ['home','approvals','stock','hierarchy','alerts','history'];
    const result=['home','stock','hierarchy'];
    if (K.canCounter(role) || role==='kds' || role==='dds' || K.roles[role].kind==='reader') result.push('requests');
    if (K.canCounter(role)) result.push('receive','dispense');
    if (K.isFacilitySupervisor(role)) result.push('approvals','transfers');
    if (K.facilities[own()]?.type==='HWC') result.push('supply','transfers');
    result.push('orders');
    if (role==='cds') result.push('intake');
    return [...result,'alerts','history'];
  }
  function notify(text,error=false) {
    flash.textContent=text;
    flash.classList.toggle('error',error);
    flash.hidden=false;
    clearTimeout(flashTimer);
    flashTimer=setTimeout(()=>flash.hidden=true,4800);
  }
  function transact(action,message) {
    const draft=structuredClone(state);
    try {
      action(draft);
      state=draft;
      try {
        const persisted=structuredClone(state);
        persisted.dispersals=persisted.dispersals.map(record=>({...record,patient:{name:'Fictional demo patient',aadhaarLast4:'',phone:'',address:''}}));
        localStorage.setItem(storeKey,JSON.stringify(persisted));
      } catch { /* Local demo remains usable in memory. */ }
      render();
      notify(message);
      return true;
    } catch (error) { notify(error.message,true); return false; }
  }
  function render() {
    if (!pages().includes(tab)) tab='home';
    const person = K.roles[role];
    const counters={approvals:inbox().length,receive:ownReceipts().length,alerts:K.alerts(state,role).length};
    document.querySelector('#scope').textContent=person.kind==='officer'?'Officer workspace':person.kind==='supervisor'?'Store supervisor':'Facility workspace';
    nav.innerHTML=pages().map(page=>'<button type="button" data-action="go" data-page="'+page+'" '+(tab===page?'aria-current="page"':'')+
      '>'+esc(headings[page][0])+(counters[page]?'<span class="count">'+counters[page]+'</span>':'')+'</button>').join('');
    main.innerHTML='<div class="page-head"><div><div class="eyebrow">'+esc(K.roleLabel(role))+'</div><h1>'+headings[tab][0]+'</h1><p class="muted">'+headings[tab][1]+'</p></div>'+
      (tab==='home'?'<span class="badge">Sample data · local demo</span>':'')+'</div>'+screens[tab]();
  }
  const itemOptions = () => Object.entries(K.items).map(([key,it])=>'<option value="'+key+'">'+esc(it.name)+' · '+esc(it.category||'Other medicines')+' · '+esc(it.unit)+'</option>').join('');
  const searchableSelect = (name,label,options,empty) => '<label>'+label+'<input class="search-pick" type="search" placeholder="Search items…" list="'+name+'-options" autocomplete="off" aria-label="'+label+'">'+
    '<select name="'+name+'" required><option value="">'+empty+'</option>'+options+'</select></label>';
  const rowForm = (kind) => {
    const dispense = kind==='dispense';
    const lots = state.stock.filter(row=>row.site===own() && K.usable(state,row)>0);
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
    const alerts = K.alerts(state,role);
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
    const sites=Object.keys(K.facilities).filter(site=>K.canSeeSite(role,site));
    const siteValue=site=>state.stock.filter(r=>r.site===site&&Number.isFinite(Number(r.unitCost)))
      .reduce((sum,r)=>sum+r.qty*Number(r.unitCost),0);
    if(!stockSite||!sites.includes(stockSite)){
      stockSite='';
      return section('Stock value by facility','<p class="small muted">Choose a facility to inspect its stock. Values use recorded supply cost and are shown only for facilities in your access scope.</p><div class="facility-stock-grid">'+sites.map(site=>{
        const batches=state.stock.filter(r=>r.site===site),products=new Set(batches.map(r=>r.item)).size;
        return '<button type="button" class="facility-stock-card" data-action="stock-facility" data-site="'+esc(site)+'"><strong>'+esc(K.label(site))+'</strong><span class="muted small">Total stock value</span><b>'+esc(money(siteValue(site)))+'</b><span class="muted small">'+products+' products · '+batches.length+' batches</span></button>';
      }).join('')+'</div>');
    }
    const facilityRows=state.stock.filter(r=>r.site===stockSite).sort((a,b)=>(K.items[a.item].category||'Other medicines').localeCompare(K.items[b.item].category||'Other medicines')||K.items[a.item].name.localeCompare(K.items[b.item].name)||a.expiry.localeCompare(b.expiry));
    const headers=['Item / size','Batch','Expiry','On hand','Available','Stock value','More details'];
    const rowData=r=>[esc(K.items[r.item].name),esc(r.batch),esc(date(r.expiry)),quantity(r.qty,r.item),quantity(K.usable(state,r),r.item),
      Number.isFinite(Number(r.unitCost))?esc(money(r.qty*Number(r.unitCost))):'—',
      '<details><summary>Batch details</summary><div class="small muted">Manufacturer: '+esc(r.manufacturer||'—')+' · Supplier: '+esc(r.supplier||'—')+' · Company: '+esc(r.company||'—')+
      '<br>Manufactured: '+(r.manufacturedOn?esc(date(r.manufacturedOn)):'—')+' · Unit cost: '+(Number.isFinite(Number(r.unitCost))?esc(money(r.unitCost)):'—')+
      ' · Protected minimum: '+(K.floor(state,r.site,r.item)===null?'—':quantity(K.floor(state,r.site,r.item),r.item))+'</div></details>'];
    const allRows=()=>table(['Category',...headers],facilityRows.map(r=>[esc(K.items[r.item].category||'Other medicines'),...rowData(r)]),'No batches are recorded at this facility.');
    const grouped=[...new Set(facilityRows.map(r=>K.items[r.item].category||'Other medicines'))].map(category=>
      section(category,table(headers,facilityRows.filter(r=>(K.items[r.item].category||'Other medicines')===category).map(rowData),'No products in this category.'))).join('');
    return section(K.label(stockSite)+' · '+money(siteValue(stockSite)),
      '<div class="actions stock-actions"><button type="button" class="button quiet" data-action="stock-back">← Back to facilities</button><button type="button" class="button '+(stockView==='category'?'primary':'')+'" data-action="stock-view" data-view="category" aria-pressed="'+(stockView==='category')+'">By category</button><button type="button" class="button '+(stockView==='all'?'primary':'')+'" data-action="stock-view" data-view="all" aria-pressed="'+(stockView==='all')+'">All items</button></div><p class="small muted">Product size is part of the item name. Counts use each product’s stock unit; values use recorded supply cost.</p>'+ 
      (stockView==='all'?allRows():(grouped||'<p class="empty">No batches are recorded at this facility.</p>')));
  }
  function hierarchyScreen() {
    const makeNode=site=>{
      const children=Object.keys(K.facilities).filter(child=>K.facilities[child].parent===site&&K.inBranch(own(),child));
      return '<li><span class="tree-node"><strong>'+esc(K.label(site))+'</strong><span class="muted small">'+esc(K.facilities[site].type)+'</span></span>'+
        (children.length?'<ul>'+children.map(makeNode).join('')+'</ul>':'')+'</li>';
    };
    return section('Your facility and children','<p class="small muted">This view starts at your assigned facility and only expands downward. It does not show parent facilities or sibling branches.</p>'+ 
      '<ul class="facility-tree">'+makeNode(own())+'</ul>');
  }
  function requestsScreen() {
    const writable=K.canCounter(role)||role==='kds'||role==='dds';
    const childOptions=K.isFacilitySupervisor(role)?Object.keys(K.facilities).filter(id=>K.facilities[id].parent===own())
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
    const pending=ownReceipts();
    const forms=pending.map(t=>section(K.items[t.item].name,'<div class="row between"><p class="muted small">'+esc(t.req+' · From '+K.label(t.source)+' · Batch '+t.batch+
      ' · Expiry '+date(t.expiry))+'</p>'+badge(t.received>0?'Partly received':'Ready to receive')+'</div><hr class="divider">'+
      '<div class="metric"><div><b>'+quantity(t.qty,t.item)+'</b><span>Dispatched</span></div><div><b>'+quantity(t.received,t.item)+
      '</b><span>Previously received</span></div><div><b>'+quantity(K.positive(t.qty-t.received-t.loss),t.item)+'</b><span>Still on this shipment</span></div></div>'+
      '<form data-form="receive" data-transfer="'+t.id+'" style="margin-top:14px"><div class="fields"><label>Quantity accepted now<input name="qty" required type="number" step="any" min="0.0001" max="'+K.positive(t.qty-t.received-t.loss)+
      '"></label><div><button class="button primary" type="submit">Confirm receipt</button></div></div></form>')).join('');
    return (forms||section('Incoming stock','<p class="empty">No shipments are ready to receive at this facility.</p>'))+
      section('Receipt history',table(['When (IST)','Reference','Recorded by'],state.history.filter(h=>h.site===own()&&h.kind==='Stock received').map(h=>
        [esc(moment(h.time)),esc(h.detail),esc(h.staff)]),'No receipts recorded.'));
  }
  function dispenseScreen() {
    return section('New free issue','<form data-form="dispense"><div class="fields"><label>Patient name<input name="patient" required maxlength="100" autocomplete="off"></label>'+
      '<label>Aadhaar number <small>Demo field · use fictional data</small><input name="aadhaar" inputmode="numeric" maxlength="12" pattern="[0-9]{12}" placeholder="12-digit number"></label>'+
      '<label>Phone <small>Optional</small><input name="phone" type="tel" maxlength="30" autocomplete="off"></label>'+
      '<label>Address <small>Optional</small><input name="address" maxlength="180" autocomplete="off"></label></div>'+
      '<div class="form-table" id="dispense-rows">'+rowForm('dispense')+'</div><div class="actions">'+button('Add item or batch','add-row','data-kind="dispense"')+
      '<button class="button primary" type="submit">Confirm free issue</button></div><p class="small muted" style="margin-top:11px">Use sample details only. The time of issue is recorded in IST.</p></form>')+
      section('Dispensing history',table(['Time (IST)','Patient','Items issued'],state.dispersals.filter(d=>d.site===own()).map(d=>[
        esc(moment(d.time)),esc(d.patient.name),d.rows.map(r=>'<div>'+esc(K.items[r.item].name)+' · '+quantity(r.qty,r.item)+' · '+esc(r.batch)+' · Exp '+esc(date(r.expiry))+'</div>').join('')
      ]),'No free issues recorded.'));
  }
  function lineDetails(req,line) {
    const keys=reqKeys(req,line);
    const needs=K.canReview(role,req,line,state) && K.uncovered(state,line)>0;
    const can=(needs||K.canAct(role,line,req)) && K.uncovered(state,line)>0;
    const officer=K.canOfficer(role,line);
    const sources=K.sources(state,role,req,line);
    let controls='';
    if (needs || officer) controls='<div class="actions">'+button('Approve',officer?'officer':'decision',keys+' data-decision="yes"','primary')+
      button('Reject',officer?'officer':'decision',keys+' data-decision="no"','danger')+'</div>';
    if (can&&!needs) {
      if (sources.length) {
        const options=sources.map(row=>{
          const cap=Math.min(K.transferable(state,row),K.uncovered(state,line));
          return '<option value="'+esc(row.site+'|'+row.batch)+'" data-cap="'+cap+'">'+esc(K.label(row.site)+' · '+row.batch+' · '+cap+' '+K.items[row.item].unit+' transferable')+'</option>';
        }).join('');
        controls='<form data-form="allocate" '+keys+'><div class="fields"><label>Stock source and batch<select name="source">'+options+
          '</select></label><label>Quantity to reserve<input name="qty" type="number" min="0.0001" max="'+Math.min(K.transferable(state,sources[0]),K.uncovered(state,line))+
          '" step="any" required></label><div><button class="button primary" type="submit">Reserve from source</button></div></div></form>'+
          '<p class="rule" style="margin-top:12px">Transferable quantity excludes other reservations and protects an HWC’s minimum.</p>';
      }
      const childRows=state.stock.filter(row=>row.item===line.item&&row.site!==(req.destination||req.site)&&K.facilities[row.site]?.parent===own()&&
        K.facilities[row.site]?.type==='HWC'&&K.transferable(state,row)>0);
      if(childRows.length){
        const opts=childRows.map(row=>'<option value="'+esc(row.site+'|'+row.batch)+'" data-cap="'+Math.min(K.transferable(state,row),K.uncovered(state,line))+'">'+
          esc(K.label(row.site)+' · '+row.batch+' · up to '+Math.min(K.transferable(state,row),K.uncovered(state,line))+' '+K.items[row.item].unit)+'</option>').join('');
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
    return [esc(K.items[line.item].name),quantity(line.qty,line.item),quantity(line.received,line.item),
      quantity(K.commitment(state,line),line.item),quantity(K.uncovered(state,line),line.item),badge(caseLabel(line)),controls||'<span class="muted">No action</span>'];
  }
  function approvalsScreen() {
    const available=state.requests.filter(req=>K.canSeeSite(role,req.site));
    const active=available.find(req=>req.id===openRequest);
    if(active){
      const detail=section('Order '+active.id,'<div class="stack"><p class="muted small"><strong>Placed:</strong> '+esc(moment(active.time))+'</p>'+ 
        '<p class="muted small"><strong>Requested by:</strong> '+esc(active.requestedBy||K.label(active.site))+' · Deliver to '+esc(K.label(active.destination||active.site))+'</p></div>'+table(
      ['Item','Requested','Received','Reserved / in transit','Remaining','Decision','Approval and sourcing'],active.lines.map(line=>lineDetails(active,line)),'This order has no item lines.'));
      return detail+'<div class="actions" style="margin-bottom:16px">'+button('Back to orders','close-order','','quiet')+'</div>';
    }
    const demand=K.consolidationDemand(state,role);
    const upstreamOrders=state.requests.filter(req=>req.site===own()&&req.orderType==='consolidated');
    const upstreamRegister=upstreamOrders.length?section('My consolidated upstream orders',table(['Order ID','Placed (IST)','Items and accepted quantities','Approval',''],upstreamOrders.map(req=>[
      esc(req.id),esc(moment(req.time)),req.lines.map(l=>esc(K.items[l.item].name)+' · ordered '+quantity(l.qty,l.item)+' · received '+quantity(l.received,l.item)).join('<br>'),badge(K.requestStatus(req)),
      button('Open upstream order','open-order','data-open-request="'+req.id+'"','quiet')
    ]),'No consolidated upstream orders yet.')):'';
    const consolidate=demand.length?section('Create a consolidated upstream order',
      '<p class="small muted">These totals combine unbatched requests from facilities directly below you. Adjust quantities, remove a line by setting it to zero, or add a catalogue medicine to this order. The shipment is received into '+esc(K.label(own()))+' before you allocate stock to child requests.</p>'+ 
      '<form data-form="consolidate"><div class="table-wrap"><table><thead><tr><th>Item</th><th>Pending below</th><th>Order quantity ('+esc('item unit')+')</th><th>Included requests</th></tr></thead><tbody>'+demand.map(row=>
        '<tr class="consolidation-line" data-item="'+esc(row.item)+'"><td>'+esc(K.items[row.item].name)+'</td><td>'+quantity(row.qty,row.item)+'</td><td><input aria-label="Order quantity · '+esc(K.items[row.item].name)+'" name="qty" type="number" min="0" step="any" value="'+row.qty+'"></td><td><details><summary>'+row.sourceLines.length+' included requests</summary>'+row.sourceLines.map(source=>'<div class="small muted">'+esc(source.requestId)+' · '+esc(source.requestedBy)+' · '+quantity(source.qty,row.item)+'</div>').join('')+'</details></td></tr>').join('')+
      '</tbody></table></div><div id="consolidate-rows" class="form-table"></div><div class="actions" style="margin-top:12px">'+button('Add medicine','add-row','data-kind="consolidate"')+'<button class="button primary" type="submit">Create upstream order</button></div></form>'):'';
    const rows=available.filter(req=>req.site!==own()).map(req=>[
      esc(req.id),esc(req.requestedBy||K.label(req.site)),esc(moment(req.time)),
      button('Open order','open-order','data-open-request="'+req.id+'"','quiet')
    ]);
    return upstreamRegister+consolidate+section('Child orders awaiting your review or action',table(['Order ID','Requested by','Placed (IST)',''],rows,'No visible child requests at this desk.'));
  }
  function transfersScreen() {
    const transfers=manageable();
    return section('Transfer register',table(['Transfer','Item and batch','Route','Quantity','State','Action'],transfers.map(t=>{
      const attr='data-transfer="'+t.id+'"';
      let action='';
      if (t.status==='Reserved'||t.status==='Staged') action=button(t.status==='Staged'?'Dispatch next leg':'Confirm dispatch','dispatch',attr,'primary');
      if (t.status==='In transit'&&!K.readyToReceive(t)) action=button('Receive at '+K.label(t.path[t.leg+1]),'stage',attr);
      if (K.readyToReceive(t)) action=t.received>0?button('Resolve as short','loss',attr):'<span class="muted small">Receiving facility acts next</span>';
      return [esc(t.id),esc(K.items[t.item].name)+'<br><small>'+esc(t.batch)+'</small>',esc(t.path.map(K.label).join(' → ')),
        quantity(t.qty,t.item),badge(t.status),action];
    }),'No transfers in this branch.'));
  }
  function ordersScreen() {
    const rows=state.transfers.filter(t=>K.canSeeSite(role,t.source)||K.canSeeSite(role,t.dest));
    return section('Order and stock update register',table(['Order / transfer','Item','Batch / expiry','Source → destination','Sent','Received','Status'],rows.map(t=>[
      esc(t.req+' / '+t.id),esc(K.items[t.item].name),esc(t.batch+' · '+date(t.expiry)),esc(K.label(t.source)+' → '+K.label(t.dest)),
      quantity(t.qty,t.item),quantity(t.received,t.item),badge(t.status)
    ]),'No shipment updates are available to this role.'));
  }
  function supplyScreen() {
    const pending=(state.supplyRequests||[]).filter(s=>s.source===own());
    return section('Requests to this HWC',table(['Supply request','Original request','Destination','Item / batch','Quantity','Status','Decision'],pending.map(s=>[
      esc(s.id),esc(s.req),esc(K.label(s.dest)),esc(K.items[s.item].name+' · '+s.batch),quantity(s.qty,s.item),badge(s.status),
      s.status==='Pending'?button('Approve','supply-decision','data-supply="'+s.id+'" data-decision="yes"','primary')+' '+button('Reject','supply-decision','data-supply="'+s.id+'" data-decision="no"','danger'):
        s.transfer?'Open Transfers to dispatch':'—'
    ]),'No supply requests are waiting at this HWC.'));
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
    const active=K.alerts(state,role);
    const delivery=['supervisor','reader'].includes(K.roles[role].kind);
    return section('Current stock alerts',table(['Alert','Facility','Item','Details','Notification'],active.map(x=>[
      badge(x.title),esc(K.label(x.site)),esc(K.items[x.item].name),esc(x.detail),(delivery?'Dashboard · Email preview':'Dashboard')
    ]),'No active alerts in your scope.')+(delivery?'<p class="small muted" style="margin-top:12px">Email is previewed in this demo. Messages are not sent.</p>':''));
  }
  function historyScreen() {
    const rows=state.history.filter(h=>K.canSeeSite(role,h.site)&&
      (K.roles[role].kind==='supervisor'||K.roles[role].kind==='officer'||['Request submitted','Stock received','Free issue confirmed'].includes(h.kind))&&
      (!Object.values(K.officers).includes(h.staff)||K.chain.findIndex(key=>K.label(key)===h.staff)<=officerRank(role)));
    return section('Activity history',table(['When (IST)','Facility','Action','Reference','Recorded by'],rows.map(h=>[
      esc(moment(h.time)),esc(K.label(h.site)),esc(h.kind),esc(h.detail),esc(h.staff)
    ]),'No activity recorded for this role.'));
  }
  const screens={home:homeScreen,stock:stockScreen,hierarchy:hierarchyScreen,requests:requestsScreen,receive:receiveScreen,dispense:dispenseScreen,
    approvals:approvalsScreen,transfers:transfersScreen,supply:supplyScreen,orders:ordersScreen,intake:intakeScreen,alerts:alertsScreen,history:historyScreen};

  const optionsFor = (ids) => ids.map(id=>'<option value="'+id+'">'+esc(K.roleLabel(id))+'</option>').join('');
  roleSelect.innerHTML='<optgroup label="HWC counters">'+optionsFor(['a','b','c','d','e','f','aread'])+
    '</optgroup><optgroup label="Health centres">'+optionsFor(['x','xentry','y','kr','dz','dr'])+
    '</optgroup><optgroup label="Distribution">'+optionsFor(['kds','dds','cds'])+
    '</optgroup><optgroup label="Officer approvals">'+optionsFor(Object.keys(K.officers))+'</optgroup>';
  roleSelect.value=role;
  roleSelect.addEventListener('change',()=>{role=roleSelect.value;openRequest=null;stockSite='';tab='home';render();});
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-action]');
    if(!trigger)return;
    const {action,page,request,line,transfer,decision,kind}=trigger.dataset;
    if(action==='go'){tab=page;render();main.querySelector('h1')?.focus();return;}
    if(action==='stock-facility'){stockSite=trigger.dataset.site;stockView='category';render();return;}
    if(action==='stock-back'){stockSite='';render();return;}
    if(action==='stock-view'){stockView=trigger.dataset.view==='all'?'all':'category';render();return;}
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
    if(elem.id==='stock-site'){stockSite=elem.value;render();return;}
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
    if(kind==='request'||kind==='dispense'){
      const rows=[...form.querySelectorAll('.form-line')].map(row=>{
        const [item,batch]=row.querySelector('select').value.split('|');
        return {item,batch,qty:row.querySelector('input[name="qty"]').value};
      });
      if(kind==='request')transact(draft=>K.createRequest(draft,role,rows,val('reason'),val('destination')||own()),'Stock request submitted.');
      else transact(draft=>K.dispense(draft,role,{name:val('patient').trim(),aadhaar:val('aadhaar'),phone:val('phone'),address:val('address')},rows),'Free issue posted to the stock register.');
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
    if(kind==='receive')transact(draft=>K.receive(draft,role,K.transfer(draft,form.dataset.transfer),val('qty')),'Receipt posted to your inventory.');
    if(kind==='intake')transact(draft=>K.supplierReceipt(draft,role,{item:val('item'),batch:val('batch'),manufacturer:val('manufacturer'),supplier:val('supplier'),company:val('company'),manufacturedOn:val('manufacturedOn'),expiry:val('expiry'),qty:val('qty'),unitCost:val('unitCost')}),'CDS stock updated with batch and supply-cost details.');
    if(kind==='add-item')transact(draft=>K.addItem(draft,role,{name:val('name'),size:val('size'),unit:val('unit'),category:val('category'),perPack:val('perPack')}),'Medicine added to CDS catalogue.');
  });
  main.addEventListener('input',event=>{
    const input=event.target.closest('.search-pick');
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
