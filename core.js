const KDMC = (() => {
  const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata', year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const timestamp = () => new Date().toISOString();
  const validDate = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
  const offset = days => {
    const now = new Date();
    now.setUTCDate(now.getUTCDate() + days);
    return now.toISOString().slice(0,10);
  };
  const facilities = {
    cds:{name:'Central Drug Store',type:'CDS'}, kds:{name:'Kalyan Divisional Store',type:'DS',parent:'cds'},
    dds:{name:'Dombivli Divisional Store',type:'DS',parent:'cds'},
    x:{name:'UPHC X',type:'UPHC',parent:'kds'},y:{name:'UPHC Y',type:'UPHC',parent:'kds'},
    kr:{name:'Kalyan RPHC',type:'RPHC',parent:'kds'}, dz:{name:'Dombivli UPHC',type:'UPHC',parent:'dds'},
    dr:{name:'Dombivli RPHC',type:'RPHC',parent:'dds'},
    a:{name:'HWC A',type:'HWC',parent:'x'}, b:{name:'HWC B',type:'HWC',parent:'x'},
    c:{name:'HWC C',type:'HWC',parent:'y'}, d:{name:'HWC D',type:'HWC',parent:'y'},
    e:{name:'HWC E',type:'HWC',parent:'kr'}, f:{name:'HWC F',type:'HWC',parent:'dr'}
  };
  const officers = {
    cpo:'Chief Pharmacy Officer', mo:'Medical Officer', moh:'Medical Officer of Health',
    dc:'Deputy Commissioner', ac:'Adjunct Commissioner', com:'Commissioner'
  };
  const chain = ['cds',...Object.keys(officers)];
  const roles = {};
  Object.keys(facilities).forEach(site => {
    roles[site] = {site,kind:facilities[site].type === 'HWC' ? 'counter' : 'supervisor'};
  });
  roles.xentry = {site:'x',kind:'counter'};
  roles.aread = {site:'a',kind:'reader'};
  roles.purchase = {site:'cds',kind:'purchase'};
  Object.keys(officers).forEach(role => { roles[role] = {site:'cds',kind:'officer'}; });
  const categories=['Tablets','Syrups','Salines','Solutions','Vials','Syringes','Cotton','Surgical equipment','Other medicines'];
  const items = {
    syringe5:{name:'Sterile syringe · 5 mL',size:'5 mL',unit:'units',whole:true,category:'Syringes'},
    syringe10:{name:'Sterile syringe · 10 mL',size:'10 mL',unit:'units',whole:true,category:'Syringes'},
    syringe20:{name:'Sterile syringe · 20 mL',size:'20 mL',unit:'units',whole:true,category:'Syringes'},
    tablet:{name:'Paracetamol · 500 mg · 50 tablets/strip',size:'50 tablets/strip',unit:'strips',whole:true,packUnit:'strips',perPack:50,category:'Tablets'},
    saline100:{name:'Normal saline · 100 mL',size:'100 mL',unit:'units',whole:true,category:'Salines'},
    saline500:{name:'Normal saline · 500 mL',size:'500 mL',unit:'units',whole:true,category:'Salines'},
    saline1000:{name:'Normal saline · 1,000 mL',size:'1,000 mL',unit:'units',whole:true,category:'Salines'},
    syrup:{name:'Paracetamol syrup · 100 mL',size:'100 mL',unit:'bottles',whole:true,category:'Syrups'},
    solution:{name:'Antiseptic solution',size:'1 L',unit:'L',category:'Solutions'},
    cotton:{name:'Absorbent cotton',size:'500 g',unit:'packs',whole:true,category:'Cotton'},
    vial5:{name:'Injection vial · 5 mL',size:'5 mL',unit:'vials',whole:true,category:'Vials'},
    vial10:{name:'Injection vial · 10 mL',size:'10 mL',unit:'vials',whole:true,category:'Vials'},
    vial30:{name:'Injection vial · 30 mL',size:'30 mL',unit:'vials',whole:true,category:'Vials'}
  };
  const roleLabel = id => officers[id] || (id === 'cds' ? 'CDS · Head' : id === 'purchase' ? 'CDS · Purchase Department' : id === 'aread' ? 'HWC A · Read only' :
    id === 'xentry' ? 'UPHC X · Counter' : roles[id]?.label || facilities[id]?.name);
  const label = id => facilities[id]?.name || officers[id] || id;
  function inBranch(root,site) {
    for (let current = site; current; current = facilities[current]?.parent) if (current === root) return true;
    return false;
  }
  const canSeeSite = (role,site) => roles[role].kind === 'supervisor' || roles[role].kind === 'officer'
    ? inBranch(roles[role].site,site) : roles[role].site === site;
  const isFacilitySupervisor = role => roles[role].kind === 'supervisor';
  const canPurchase = role => roles[role]?.kind === 'purchase';
  const canReceive = role => canCounter(role) || ['kds','dds','cds'].includes(role) ||
    (isFacilitySupervisor(role) && facilities[roles[role].site]?.type === 'DS');
  const canCounter = role => ['counter','supervisor'].includes(roles[role].kind)
    && ['HWC','UPHC','RPHC'].includes(facilities[roles[role].site].type);
  const fmt = value => Number(Number(value).toFixed(4));
  function must(condition,message) { if (!condition) throw new Error(message); }
  function qty(value,item,zero = false) {
    const n = Number(value);
    must(String(value ?? '').trim() !== '' && Number.isFinite(n) && (zero ? n >= 0 : n > 0) &&
      (!items[item].whole || Number.isInteger(n)) && n === fmt(n), 'Enter a valid quantity in the item’s unit.');
    return n;
  }
  const positive = n => fmt(Math.max(n,0));
  const makeId = (state,prefix) => prefix + '-' + (++state.sequence);
  function history(state,kind,site,role,detail) {
    state.history.unshift({kind,site,staff:roleLabel(role),detail,time:timestamp()});
  }
  function stockRow(state,site,item,batch) {
    return state.stock.find(row => row.site === site && row.item === item && row.batch === batch);
  }
  function addStock(state, row) {
    const old = stockRow(state,row.site,row.item,row.batch);
    if (old) {
      must(old.expiry === row.expiry,'This batch already has a different expiry at this facility.');
      for(const key of ['manufacturedOn','manufacturer','supplier','company','unitCost'])
        if(old[key]!==undefined&&row[key]!==undefined)must(old[key]===row[key],'This batch already has different '+key+' details.');
      old.qty = fmt(old.qty + row.qty);
      for(const key of ['manufacturedOn','manufacturer','supplier','company','unitCost'])if(old[key]===undefined&&row[key]!==undefined)old[key]=row[key];
    } else state.stock.push({...row});
  }
  function reserved(state,row,exclude) {
    return state.transfers.filter(t => t.id !== exclude && t.status === 'Reserved' && t.source === row.site &&
      t.item === row.item && t.batch === row.batch).reduce((sum,t) => sum + t.qty,0);
  }
  function usable(state,row,exclude) {
    if (row.expiry < today()) return 0;
    return positive(row.qty - reserved(state,row,exclude));
  }
  const floor = (state,site,item) => state.floors[site]?.[item] ?? null;
  const available = (state,site,item,exclude) => fmt(state.stock.filter(row => row.site === site && row.item === item)
    .reduce((sum,row) => sum + usable(state,row,exclude),0));
  function transferable(state,row,exclude) {
    const localFloor = floor(state,row.site,row.item);
    if (facilities[row.site].type === 'HWC' && localFloor === null) return 0;
    return Math.min(usable(state,row,exclude),positive(available(state,row.site,row.item,exclude) - (localFloor || 0)));
  }
  function destinationDivision(site) {
    let cursor = site;
    while (cursor && facilities[cursor].type !== 'DS') cursor = facilities[cursor].parent;
    return cursor;
  }
  function route(source,dest) {
    const from = destinationDivision(source);
    const to = destinationDivision(dest);
    return [...new Set(from && to && from !== to ? [source,from,to,dest] : [source,dest])];
  }
  function request(state,id) { const result = state.requests.find(entry => entry.id === id); must(result,'Request unavailable.'); return result; }
  function lineOf(req,id) { const result = req.lines.find(line => line.id === id); must(result,'Request line unavailable.'); return result; }
  function transfer(state,id) { const result = state.transfers.find(entry => entry.id === id); must(result,'Transfer unavailable.'); return result; }
  const outstanding = line => positive(line.qty - line.received - line.cancelled);
  const commitment = (state,line) => fmt(state.transfers.filter(t => t.line === line.id)
    .reduce((sum,t) => sum + positive(t.qty - t.received - t.loss),0) +
    (state.supplyRequests||[]).filter(s=>s.line===line.id&&s.status==='Pending').reduce((sum,s)=>sum+s.qty,0));
  const uncovered = (state,line) => positive(outstanding(line) - commitment(state,line));
  function consolidatedReady(state,req,line) {
    if (!line.consolidationOrderId) return true;
    const order=state?.requests.find(r=>r.id===line.consolidationOrderId);
    return !!order?.lines.some(l=>l.item===line.item&&l.received>0);
  }
  const canReview = (role,req,line,state) => ['supervisor','officer'].includes(roles[role]?.kind) &&
    line.decision==='Pending' && (!line.case || line.case.status !== 'Reviewing') &&
    roles[role].site!==(req.destination||req.site) && inBranch(roles[role].site,req.destination||req.site) &&
    (facilities[req.site]?.type!=='HWC' || facilities[req.site].parent===roles[role].site) && consolidatedReady(state,req,line) &&
    (facilities[req.site]?.type!=='HWC' || !!line.consolidationOrderId);
  const canAct = (role,line,req) => isFacilitySupervisor(role) && line.queue === roles[role].site &&
    line.decision==='Approved' && (!line.case || line.case.status !== 'Reviewing') && !!req;
  const canOfficer = (role,line) => line.case?.status === 'Reviewing' && chain[line.case.step] === role;
  const canManageTransfer = (role,t) => (t.supplyRequestId ? canCounter(role) && roles[role].site===t.source : isFacilitySupervisor(role) && inBranch(roles[role].site,t.authority));
  const readyToReceive = t => t.status === 'In transit' && t.leg === t.path.length - 2;
  const requestStatus = req => req.lines.some(l => l.decision === 'Pending') ? 'Pending'
    : req.lines.every(l => l.decision === 'Approved') ? 'Approved'
    : req.lines.every(l => l.decision === 'Rejected') ? 'Rejected' : 'Mixed decision';
  function init() {
    const state = {version:1,sequence:1034,stock:[],floors:{},requests:[],transfers:[],supplyRequests:[],history:[],dispersals:[],notices:[]};
    ['a','b','c','d','e','f'].forEach(site => {
      state.floors[site] = Object.fromEntries(Object.keys(items).map(item => [item,item==='tablet'?20:30]));
    });
    state.floors.c.syringe5 = 15;
    [
      ['a','syringe10','SY-A24',12,180], ['a','tablet','PT-A07',96,25], ['a','tablet','PT-A12',48,320],
      ['a','saline500','NS-A05',20,97], ['a','syrup','PS-A02',2,72], ['a','cotton','CT-A42',6,330],
      ['a','vial10','VL-A12',15,16], ['b','syringe10','SY-B18',40,170], ['b','tablet','PT-B08',120,320],
      ['c','syringe10','SY-C01',25,250], ['d','cotton','CT-D03',9,300], ['e','saline1000','NS-E30',9,150],
      ['f','syringe20','SY-F12',100,240], ['f','tablet','PT-F06',150,120], ['dr','tablet','PT-DR20',180,280],
      ['x','tablet','PT-X15',60,294], ['y','solution','AS-Y17',12,240], ['cds','tablet','PT-CD01',800,410]
    ].forEach(([site,item,batch,q,days]) => addStock(state,{site,item,batch,qty:q,expiry:offset(days)}));
    const sampleLevels={cds:1200,kds:500,dds:470,x:210,y:190,kr:160,dz:175,dr:155,a:35,b:40,c:55,d:28,e:60,f:65};
    Object.keys(facilities).forEach((site,siteIndex)=>Object.keys(items).forEach((item,itemIndex)=>{
      if(stockRow(state,site,item,'SAMPLE-'+site.toUpperCase()+'-'+item.toUpperCase()))return;
      if(state.stock.some(row=>row.site===site&&row.item===item))return;
      const qty=sampleLevels[site]+((siteIndex*5+itemIndex*7)%19);
      const expiryDays=site==='a'&&item==='saline100'?24:150+((siteIndex*11+itemIndex*13)%240);
      addStock(state,{site,item,batch:'SAMPLE-'+site.toUpperCase()+'-'+item.toUpperCase(),qty,expiry:offset(expiryDays)});
    }));
    state.stock.forEach(row=>{
      const siteIndex=Object.keys(facilities).indexOf(row.site),itemIndex=Object.keys(items).indexOf(row.item);
      row.manufacturedOn ||= offset(-240-itemIndex);
      row.manufacturer ||= 'Demo Manufacturer';
      row.supplier ||= 'KDMC Demo Supplier';
      row.company ||= 'Demo Pharma Co.';
      row.unitCost ??= Number((8+itemIndex*3.75+(siteIndex%5)*1.4).toFixed(2));
    });
    addStock(state,{site:'x',item:'syrup',batch:'DEMO-EXPIRED-X-SYRUP',expiry:offset(-12),qty:6,manufacturedOn:offset(-420),
      manufacturer:'Synthetic Demo Manufacturer',supplier:'Synthetic Demo Supplier',company:'Synthetic Demo Pharma',unitCost:19.5});
    const demoIssues=[
      ['a','syringe5','SAMPLE-A-SYRINGE5',3,4],['b','tablet','PT-B08',16,5],['c','syringe20','SAMPLE-C-SYRINGE20',9,7],
      ['x','tablet','PT-X15',28,8],['y','syrup','SAMPLE-Y-SYRUP',7,10],['kr','vial5','SAMPLE-KR-VIAL5',12,12],
      ['dz','saline500','SAMPLE-DZ-SALINE500',24,14],['dr','cotton','SAMPLE-DR-COTTON',5,17],
      ['f','syringe5','SAMPLE-F-SYRINGE5',10,19],['x','vial5','SAMPLE-X-VIAL5',16,21],['kr','tablet','SAMPLE-KR-TABLET',24,25]
    ];
    for(const [site,item,batch,requested,daysAgo] of demoIssues){
      const row=stockRow(state,site,item,batch);if(!row)continue;
      const protectedFloor=facilities[site].type==='HWC'?(state.floors[site]?.[item]||0):0;
      const amount=Math.min(requested,positive(row.qty-protectedFloor));if(amount<=0)continue;
      const record=dispense(state,site,{name:'Fictional demo patient'},[{item,batch,qty:amount}]);
      record.time=new Date(Date.now()-daysAgo*86400000).toISOString();
      const log=state.history.find(entry=>entry.kind==='Free issue confirmed'&&entry.detail.startsWith(record.id+' ·'));
      if(log)log.time=record.time;
    }
    createRequest(state,'a',[{item:'syringe10',qty:40}],'Routine replenishment');
    return state;
  }
  function createRequest(state,role,rows,reason='',destination=roles[role].site) {
    const site = roles[role].site;
    must((canCounter(role) || isFacilitySupervisor(role)) && facilities[site].parent,'This role cannot submit a stock request.');
    must(destination===site || (isFacilitySupervisor(role)&&facilities[destination]?.parent===site),
      'A supervisor can request stock for its own facility or an immediate child facility.');
    must(rows.length > 0 && rows.every(r => items[r.item]),'Add at least one item.');
    must(new Set(rows.map(r => r.item)).size === rows.length,'Combine repeated products on one line.');
    const req = {id:makeId(state,'REQ'),site,destination,requestedBy:roleLabel(role),requestedByRole:role,time:timestamp(),reason,
      lines:rows.map(r => ({id:makeId(state,'LINE'),item:r.item,qty:qty(r.qty,r.item),received:0,cancelled:0,
        queue:destination===site?facilities[site].parent:destination,decision:'Pending',approvals:[],trail:[]}))};
    state.requests.unshift(req);
    history(state,'Request submitted',site,role,req.id);
    return req;
  }
  function decide(state,role,req,line,approved) {
    must(canReview(role,req,line,state) && uncovered(state,line) > 0,'This request is not awaiting a decision within your authority.');
    const node = roles[role].site;
    const amount = uncovered(state,line);
    if (line.decision === 'Pending') line.decision = approved ? 'Approved' : 'Rejected';
    if (approved) { line.approvals.push(role); line.queue=node; }
    else { line.cancelled = fmt(line.cancelled + amount); line.queue = null; releaseConsolidatedSources(state,req,line); }
    line.trail.unshift({desk:label(node),action:approved ? 'Approved' : 'Rejected',quantity:amount,time:timestamp()});
    history(state,approved ? 'Request approved' : 'Quantity rejected',node,role,req.id + ' · ' + amount);
  }
  function consolidationDemand(state,role) {
    const site=roles[role]?.site;
    if(!isFacilitySupervisor(role)||!['UPHC','RPHC','DS'].includes(facilities[site]?.type))return [];
    const grouped=new Map();
    for(const req of state.requests){
      if(req.site===site||facilities[req.site]?.parent!==site)continue;
      for(const line of req.lines){
        const previous=line.consolidationOrderId&&state.requests.find(r=>r.id===line.consolidationOrderId);
        const rebatched=line.decision==='Approved'&&previous&&consolidationComplete(state,previous,line.item);
        if((line.decision!=='Pending'&&!rebatched)||(line.consolidationOrderId&&!rebatched)||uncovered(state,line)<=0)continue;
        const row=grouped.get(line.item)||{item:line.item,qty:0,sourceLines:[]};
        const amount=uncovered(state,line);row.qty=fmt(row.qty+amount);
        row.sourceLines.push({requestId:req.id,lineId:line.id,requestedBy:req.requestedBy||label(req.site),qty:amount});grouped.set(line.item,row);
      }
    }
    return [...grouped.values()].sort((a,b)=>items[a.item].name.localeCompare(items[b.item].name));
  }
  function consolidationComplete(state,order,item) {
    const line=order.lines.find(row=>row.item===item);
    if(!line||line.received<line.qty)return false;
    const inbound=state.transfers.filter(t=>t.req===order.id&&t.line===line.id);
    return inbound.length>0&&inbound.every(t=>['Received','Closed short'].includes(t.status));
  }
  function createConsolidatedOrder(state,role,rows) {
    const demand=consolidationDemand(state,role),byItem=new Map(demand.map(r=>[r.item,r]));
    must(demand.length>0,'There are no unbatched child requests to consolidate.');
    must(rows.length>0&&rows.every(r=>items[r.item]),'Choose at least one catalogue medicine.');
    must(new Set(rows.map(r=>r.item)).size===rows.length,'Use one row per item in the consolidated order.');
    const normalized=rows.map(r=>({item:r.item,qty:qty(r.qty,r.item)}));
    const order=createRequest(state,role,normalized,'Consolidated replenishment',roles[role].site);
    order.orderType='consolidated';
    order.consolidates=normalized.map(r=>({item:r.item,requestedQty:r.qty,childDemand:byItem.get(r.item)?.qty||0,
      sourceLines:(byItem.get(r.item)?.sourceLines||[]).map(source=>({...source}))}));
    for(const row of order.consolidates)for(const source of row.sourceLines){
      const child=request(state,source.requestId),line=lineOf(child,source.lineId);line.consolidationOrderId=order.id;
    }
    history(state,'Consolidated order created',roles[role].site,role,order.id+' · '+normalized.length+' items');
    return order;
  }
  function releaseConsolidatedSources(state,order,line) {
    if(order.orderType!=='consolidated'||line.received>0)return;
    const group=order.consolidates?.find(row=>row.item===line.item);
    for(const source of group?.sourceLines||[]){
      const child=state.requests.find(r=>r.id===source.requestId),childLine=child?.lines.find(l=>l.id===source.lineId);
      if(childLine?.consolidationOrderId===order.id)delete childLine.consolidationOrderId;
    }
  }
  function sortSources(rows,destination) {
    const path = site => {
      const result=[];
      for(let node=site;node;node=facilities[node]?.parent) result.push(node);
      return result;
    };
    const target=path(destination);
    const distance=site=>path(site).findIndex(node=>target.includes(node))+
      target.findIndex(node=>inBranch(node,site));
    return [...rows].sort((a,b)=>distance(a.site)-distance(b.site) ||
      a.expiry.localeCompare(b.expiry) || a.batch.localeCompare(b.batch));
  }
  function sources(state,role,req,line) {
    if (!canAct(role,line,req)) return [];
    return sortSources(state.stock.filter(r => r.item === line.item && r.site !== (req.destination||req.site) &&
      !(facilities[r.site]?.type==='HWC' && facilities[r.site]?.parent===roles[role].site) &&
      canSeeSite(role,r.site) && transferable(state,r) > 0),req.destination||req.site);
  }
  function allocate(state,role,req,line,row,amount) {
    const n = qty(amount,line.item);
    must(sources(state,role,req,line).includes(row),'This stock source is outside your scope or unavailable.');
    must(n <= uncovered(state,line),'The allocation exceeds the remaining uncovered quantity.');
    must(n <= transferable(state,row),'This would exceed available stock or cross the source minimum.');
    const t = {id:makeId(state,'TRF'),req:req.id,line:line.id,item:line.item,source:row.site,dest:req.destination||req.site,
      authority:line.queue,batch:row.batch,expiry:row.expiry,qty:n,received:0,loss:0,status:'Reserved',
      manufacturedOn:row.manufacturedOn,manufacturer:row.manufacturer,supplier:row.supplier,company:row.company,unitCost:row.unitCost,
      path:route(row.site,req.destination||req.site),leg:0,time:timestamp()};
    state.transfers.unshift(t);
    line.trail.unshift({desk:label(line.queue),action:'Reserved at '+label(row.site),quantity:n,time:timestamp()});
    history(state,'Stock reserved',row.site,role,t.id + ' · ' + n);
    return t;
  }
  function createSupplyRequest(state,role,req,line,row,amount) {
    const n=qty(amount,line.item), source=row.site, parent=facilities[source]?.parent;
    must(canAct(role,line,req),'An authorized level above the requester must approve the request first.');
    must(source!==(req.destination||req.site),'A facility cannot supply its own request.');
    must(facilities[source]?.type==='HWC'&&parent===roles[role].site,'Choose an HWC directly managed by this UPHC or RPHC.');
    must(row.item===line.item&&n<=uncovered(state,line),'The requested amount exceeds the outstanding request.');
    must(n<=transferable(state,row),'The HWC must keep its protected minimum stock.');
    const sub={id:makeId(state,'SUP'),req:req.id,line:line.id,requestedBy:roles[role].site,source,dest:roles[role].site,
      finalDest:req.destination||req.site,
      item:line.item,batch:row.batch,expiry:row.expiry,qty:n,status:'Pending',time:timestamp()};
    state.supplyRequests.unshift(sub);
    line.trail.unshift({desk:label(line.queue),action:'Requested '+n+' from '+label(source),quantity:n,time:timestamp()});
    history(state,'Internal supply requested',source,role,sub.id+' · '+n+' '+items[line.item].unit);
    return sub;
  }
  function decideSupplyRequest(state,role,sub,approved) {
    must(sub?.status==='Pending'&&canCounter(role)&&roles[role].site===sub.source,'This supply request is not assigned to this facility.');
    if(!approved){sub.status='Rejected';history(state,'Internal supply rejected',sub.source,role,sub.id);return;}
    const row=stockRow(state,sub.source,sub.item,sub.batch);
    must(row&&sub.qty<=transferable(state,row),'The protected stock limit no longer allows this transfer.');
    const t={id:makeId(state,'TRF'),req:sub.req,line:sub.line,item:sub.item,source:sub.source,dest:sub.dest,finalDest:sub.finalDest,
      authority:sub.requestedBy,supplyRequestId:sub.id,batch:sub.batch,expiry:sub.expiry,qty:sub.qty,received:0,loss:0,
      manufacturedOn:row.manufacturedOn,manufacturer:row.manufacturer,supplier:row.supplier,company:row.company,unitCost:row.unitCost,
      status:'Reserved',path:route(sub.source,sub.dest),leg:0,time:timestamp()};
    sub.status='Approved · Ready to dispatch';sub.transfer=t.id;state.transfers.unshift(t);
    const req=request(state,sub.req),line=lineOf(req,sub.line);
    line.trail.unshift({desk:label(sub.source),action:'Approved supply request · '+sub.id,quantity:sub.qty,time:timestamp()});
    history(state,'Internal supply approved',sub.source,role,sub.id+' · '+sub.qty+' '+items[sub.item].unit);
  }
  function escalate(state,role,req,line) {
    must(canAct(role,line,req) && uncovered(state,line)>0,'No approved shortage to forward.');
    const amount = uncovered(state,line);
    line.escalatedAt=timestamp();
    if (line.queue === 'cds') {
      must(!line.case,'This shortage already has an officer decision.');
      line.case = {step:1,status:'Reviewing',amount};
      line.trail.unshift({desk:label('cds'),action:'Referred to Chief Pharmacy Officer',quantity:amount,time:timestamp()});
    } else {
      const next = facilities[line.queue].parent;
      must(next,'No further review level.');
      line.trail.unshift({desk:label(line.queue),action:'Forwarded to '+label(next),quantity:amount,time:timestamp()});
      line.queue = next;
    }
  }
  function officerDecision(state,role,req,line,approved) {
    must(canOfficer(role,line),'This decision belongs to another approval desk.');
    line.trail.unshift({desk:label(role),action:approved?'Approved officer step':'Rejected officer step',
      quantity:line.case.amount,time:timestamp()});
    if (!approved) {
      releaseConsolidatedSources(state,req,line);
      line.case.status = 'Rejected';
      const remainder = uncovered(state,line);
      if (line.received === 0 && commitment(state,line) === 0) line.decision = 'Rejected';
      line.cancelled = fmt(line.cancelled + remainder);
      line.queue = null;
    } else if (line.case.step === chain.length-1) {
      line.case.status = 'Approved · Awaiting stock';
      line.queue = 'cds';
    } else line.case.step++;
    history(state,'Officer decision','cds',role,req.id);
  }
  function dispatch(state,role,t) {
    must(canManageTransfer(role,t),'Only the supervising branch can dispatch this transfer.');
    if (t.status === 'Staged') {
      t.leg++;
    } else {
      must(t.status === 'Reserved','This transfer cannot be dispatched again.');
      const row = stockRow(state,t.source,t.item,t.batch);
      must(row && t.qty <= transferable(state,row,t.id),'Stock availability changed. The protected quantity still applies.');
      row.qty = fmt(row.qty - t.qty);
    }
    t.status = 'In transit';
    history(state,'Stock dispatched',t.path[t.leg],role,t.id + ' · ' + t.qty+' '+items[t.item].unit);
  }
  function stage(state,role,t) {
    must(canManageTransfer(role,t) && t.status === 'In transit' && !readyToReceive(t),'No intermediate receipt is due.');
    t.status = 'Staged';
    history(state,'Stock staged',t.path[t.leg+1],role,t.id + ' · ' + t.qty);
  }
  function receive(state,role,t,amount,reportMissing=false) {
    must(canReceive(role) && roles[role].site === t.dest && readyToReceive(t),'This receipt must be confirmed at its destination.');
    const n = qty(amount,t.item,reportMissing);
    must(n <= positive(t.qty-t.received-t.loss),'Quantity exceeds the remaining shipment.');
    const req=request(state,t.req),line = lineOf(req,t.line);
    if(n>0) addStock(state,{site:t.dest,item:t.item,batch:t.batch,expiry:t.expiry,qty:n,manufacturedOn:t.manufacturedOn,
      manufacturer:t.manufacturer,supplier:t.supplier,company:t.company,unitCost:t.unitCost});
    t.received = fmt(t.received + n);
    (t.receipts ||= []).push({qty:n,time:timestamp(),role});
    if(t.dest===(req.destination||req.site))line.received = fmt(line.received + n);
    if (t.received + t.loss >= t.qty) t.status = 'Received';
    if(n>0) history(state,'Stock received',t.dest,role,t.req + ' · ' + items[t.item].name+' · '+t.batch+' · '+n+' '+items[t.item].unit);
    if(reportMissing && positive(t.qty-t.received-t.loss)>0) closeShort(state,role,t,line);
  }
  function resolveLoss(state,role,t) {
    must(canManageTransfer(role,t) && t.status==='In transit' && t.leg===t.path.length-2,'No final-leg shortage is available to resolve.');
    const amount = positive(t.qty-t.received-t.loss);
    must(t.received > 0 && amount > 0,'Record a partial receipt before closing the short shipment.');
    closeShort(state,role,t,lineOf(request(state,t.req),t.line));
  }
  function closeShort(state,role,t,line) {
    const amount=positive(t.qty-t.received-t.loss);
    t.loss = fmt(t.loss + amount);
    t.status = 'Closed short';
    t.shortage={qty:amount,time:timestamp(),by:roleLabel(role)};
    if (!line.queue) line.queue = t.authority;
    history(state,'Short shipment resolved',t.dest,role,t.req+' · '+t.id+' · '+items[t.item].name+' · '+t.batch+' · '+amount+' missing');
  }
  function dispense(state,role,patient,rows) {
    must(canCounter(role),'This role cannot dispense.');
    must(patient.name.trim(),'Enter the patient name.');
    must(!patient.aadhaar || /^\d{12}$/.test(patient.aadhaar),'Enter a 12-digit Aadhaar number or leave it blank.');
    must(rows.length>0,'Add at least one batch.');
    const site = roles[role].site;
    const combined = new Map();
    for (const input of rows) {
      const batch = stockRow(state,site,input.item,input.batch);
      must(batch,'Select an available batch.');
      const n = qty(input.qty,input.item);
      combined.set(batch,fmt((combined.get(batch)||0)+n));
    }
    for (const [batch,n] of combined) must(n <= usable(state,batch),'Quantity exceeds the usable, unreserved stock in a selected batch.');
    const bypassed = [];
    for (const [batch,n] of combined) {
      for (const earlier of state.stock) {
        if (earlier.site!==site || earlier.item!==batch.item || earlier.expiry>=batch.expiry) continue;
        const remaining=positive(usable(state,earlier)-(combined.get(earlier)||0));
        if(remaining>0) bypassed.push({item:batch.item,batch:batch.batch,expiry:batch.expiry,issued:n,
          earlierBatch:earlier.batch,earlierExpiry:earlier.expiry,earlierAvailable:remaining});
      }
    }
    const record = {id:makeId(state,'DSP'),patientId:patient.id||null,site,staff:roleLabel(role),time:timestamp(),bypassed,patient:{
      name:patient.name.trim(),aadhaarLast4:patient.aadhaar?patient.aadhaar.slice(-4):'',phone:patient.phone||'',address:patient.address||''},
      rows:[...combined].map(([batch,n]) => ({item:batch.item,batch:batch.batch,expiry:batch.expiry,qty:n}))};
    for (const [batch,n] of combined) batch.qty = fmt(batch.qty - n);
    state.dispersals.unshift(record);
    history(state,'Free issue confirmed',site,role,record.id+' · '+record.rows.length+' batch entries');
    return record;
  }
  function supplierReceipt(state,role,row) {
    must(canPurchase(role),'Only the CDS Purchase Department can post external supply.');
    const batch=String(row.batch||'').trim(),manufacturedOn=String(row.manufacturedOn||'');
    const manufacturer=String(row.manufacturer||'').trim(),supplier=String(row.supplier||'').trim(),company=String(row.company||'').trim();
    const unitCost=Number(row.unitCost);
    must(items[row.item]&&batch&&validDate(row.expiry)&&row.expiry>=today(),'Select a catalogue item and enter a batch with a valid future expiry.');
    must(validDate(manufacturedOn)&&manufacturedOn<=today()&&manufacturedOn<=row.expiry,
      'Enter a valid manufacturing date that is not in the future or after expiry.');
    must(manufacturer&&supplier&&company,'Enter manufacturer, supplier, and company.');
    must(Number.isFinite(unitCost)&&unitCost>=0,'Enter a valid non-negative supply cost per unit.');
    const accepted=qty(row.qty,row.item);
    addStock(state,{site:'cds',item:row.item,batch,expiry:row.expiry,qty:accepted,manufacturedOn,manufacturer,supplier,company,unitCost:fmt(unitCost)});
    (state.intakes ||= []).push({site:'cds',item:row.item,batch,qty:accepted,time:timestamp()});
    history(state,'CDS goods receipt','cds',role,batch+' · '+accepted+' '+items[row.item].unit+
      ' · Mfg '+manufacturedOn+' · Exp '+row.expiry+' · '+manufacturer+' · '+supplier+' · '+company+' · ₹'+unitCost.toFixed(2)+'/unit');
  }
  function writeOffExpired(state,role,item,batch,amount) {
    must(isFacilitySupervisor(role),'A facility supervisor must record expiry write-offs.');
    const site=roles[role].site;
    const row=stockRow(state,site,item,batch);
    must(row && row.expiry<today(),'Choose an expired batch at your own store.');
    const n=qty(amount,item);
    must(n<=positive(row.qty-reserved(state,row)),'Write-off exceeds unreserved stock in this batch.');
    row.qty=fmt(row.qty-n);
    const entry={site,item,batch,expiry:row.expiry,qty:n,unitCost:row.unitCost,time:timestamp(),staff:roleLabel(role)};
    (state.expiryWriteOffs ||= []).unshift(entry);
    history(state,'Expiry write-off',site,role,items[item].name+' · '+batch+' · '+n+' '+items[item].unit);
    return entry;
  }
  function addItem(state,role,input) {
    must(canPurchase(role),'Only the CDS Purchase Department can add catalogue items.');
    const name=String(input.name||'').trim(),size=String(input.size||'').trim(),unit=String(input.unit||'').trim(),category=String(input.category||'Other medicines').trim();
    must(name&&size&&unit,'Enter a medicine name, size, and counting unit.');
    must(categories.includes(category),'Choose a valid product category.');
    const perPack=String(input.perPack||'').trim()?Number(input.perPack):null;
    must(perPack===null||(Number.isInteger(perPack)&&perPack>0),'Tablets per strip must be a positive whole number.');
    must(unit.toLowerCase()!=='strips'||perPack!==null,'Enter tablets per strip when stock is counted as strips.');
    const base=(name+'-'+size).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    let id=base,n=2;while(items[id])id=base+'-'+n++;
    items[id]={name:name+' · '+size,size,unit,whole:true,category,...(perPack?{perPack,packUnit:unit}:{})};
    state.catalog={...(state.catalog||{}),[id]:items[id]};
    Object.keys(state.floors).forEach(site=>state.floors[site][id]=0);
    history(state,'Catalogue item added',roles[role].site,role,items[id].name);
    return id;
  }
  function alerts(state,role) {
    const alerts = [];
    const home=roles[role].site;
    for (const [site,byItem] of Object.entries(state.floors)) {
      if (site!==home && facilities[site]?.parent!==home) continue;
      for (const [item,minimum] of Object.entries(byItem)) {
        const a = available(state,site,item);
        const threshold = items[item].whole ? Math.ceil(minimum * 1.25) : fmt(minimum * 1.25);
        if (a < threshold && state.stock.some(r=>r.site===site && r.item===item)) {
          alerts.push({site,item,title:'Low stock',detail:a+' '+items[item].unit+' available · alert below '+threshold});
        }
      }
    }
    for (const row of state.stock) {
      if ((row.site!==home&&facilities[row.site]?.parent!==home) || row.qty <= 0 || row.expiry > offset(30)) continue;
      alerts.push({site:row.site,item:row.item,title:row.expiry < today() ? 'Expired' : 'Near expiry',
        detail:row.batch+' · '+row.expiry});
    }
    if(isFacilitySupervisor(role) || roles[role].kind==='counter' || roles[role].kind==='officer') {
      for(const t of state.transfers.filter(t=>t.shortage &&
        (role==='cds' ? inBranch('cds',t.dest) : officers[role] ? inBranch('cds',t.dest) :
          (home===t.dest || inBranch(home,t.dest))))) {
        alerts.unshift({site:t.dest,item:t.item,title:'Missing shipment stock',
          detail:t.req+' · '+t.id+' · Batch '+t.batch+' · '+t.shortage.qty+' '+items[t.item].unit+' missing'});
      }
    }
    return alerts;
  }
  return {today,timestamp,offset,facilities,officers,chain,roles,items,categories,roleLabel,label,inBranch,canSeeSite,
    canCounter,canReceive,canPurchase,isFacilitySupervisor,must,qty,fmt,positive,stockRow,usable,floor,available,transferable,sortSources,
    request,lineOf,transfer,outstanding,commitment,uncovered,canAct,canReview,canOfficer,canManageTransfer,
    readyToReceive,requestStatus,init,createRequest,consolidationDemand,createConsolidatedOrder,decide,sources,allocate,createSupplyRequest,decideSupplyRequest,escalate,officerDecision,
    dispatch,stage,receive,resolveLoss,dispense,supplierReceipt,addItem,writeOffExpired,alerts};
})();
if (typeof module !== 'undefined') module.exports = KDMC;
