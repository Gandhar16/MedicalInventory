const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../core.js');

const fresh = () => K.init();
const seedRequest = (s=fresh()) => {
  const req=s.requests[0],line=req.lines[0];
  const order=K.createConsolidatedOrder(s,'x',[{item:line.item,qty:line.qty}]),orderLine=order.lines[0];
  K.decide(s,'kds',order,orderLine,true);
  const batch=s.stock.find(row=>row.site==='kds'&&row.item===line.item);
  const inbound=K.allocate(s,'kds',order,orderLine,batch,line.qty);K.dispatch(s,'kds',inbound);K.receive(s,'x',inbound,line.qty);
  return {s,req,line,order,orderLine};
};
const approve = (s,role,req,line) => K.decide(s,role,req,line,true);

describe('request quantity and creation boundaries', () => {
  it('seeds audit-consistent fictional dispensing examples and an expired demo batch for analytics',()=>{
    const s=fresh();assert.equal(s.dispersals.length,11);
    for(const record of s.dispersals){
      assert.equal(record.patient.name,'Fictional demo patient');
      for(const issued of record.rows){const row=K.stockRow(s,record.site,issued.item,issued.batch);assert.ok(row);assert.ok(row.qty>=0);}
      assert.ok(Date.now()-Date.parse(record.time)<30*86400000);
    }
    const expired=K.stockRow(s,'x','syrup','DEMO-EXPIRED-X-SYRUP');
    assert.ok(expired.qty>0);assert.equal(K.usable(s,expired),0);
  });
  it('seeds every facility with a batch for every catalogue item so demo transfers can be explored',()=>{
    const s=fresh();
    for(const site of Object.keys(K.facilities))for(const item of Object.keys(K.items)){
      const row=s.stock.find(entry=>entry.site===site&&entry.item===item);
      assert.ok(row,`${site} is missing ${item}`);
      assert.ok(row.qty>0,`${site} has no ${item} quantity`);
    }
  });
  it('accepts large whole-number requests and rejects invalid quantities', () => {
    assert.equal(K.qty('2000','syringe10'),2000);
    assert.equal(K.qty('222','syringe10'),222);
    for (const bad of ['', '0', '-1', '1.5', 'NaN', 'Infinity']) assert.throws(()=>K.qty(bad,'syringe10'));
    assert.throws(()=>K.qty('1.00001','solution'));
    assert.equal(K.qty('0.125','solution'),0.125);
  });
  it('rejects unknown items, empty lines, duplicate line items, and requests from read-only users', () => {
    const s=fresh();
    assert.throws(()=>K.createRequest(s,'a',[]));
    assert.throws(()=>K.createRequest(s,'a',[{item:'missing',qty:1}]));
    assert.throws(()=>K.createRequest(s,'a',[{item:'tablet',qty:1},{item:'tablet',qty:2}]));
    assert.throws(()=>K.createRequest(s,'aread',[{item:'tablet',qty:1}]));
  });
  it('allows supervisors to request for themselves or a direct child only', () => {
    const s=fresh();
    assert.equal(K.createRequest(s,'x',[{item:'tablet',qty:2}]).destination,'x');
    assert.equal(K.createRequest(s,'x',[{item:'tablet',qty:2}],'','a').destination,'a');
    assert.throws(()=>K.createRequest(s,'x',[{item:'tablet',qty:2}],'','c'));
  });
});

describe('hierarchy approvals and access boundaries', () => {
  for (const role of ['kds','cds','cpo','mo','moh','dc','ac','com']) {
    it(`${role} can independently approve an upstream consolidated order`, () => {
      const s=fresh(),req=K.createConsolidatedOrder(s,'x',[{item:'syringe10',qty:40}]),line=req.lines[0];
      assert.equal(K.canReview(role,req,line,s),true);
      approve(s,role,req,line);
      assert.equal(line.decision,'Approved');
      assert.equal(line.queue,K.roles[role].site);
    });
  }
  it('blocks requesters, sibling HWCs, and unrelated Dombivli supervisors', () => {
    const {s,req,line}=seedRequest();
    for (const role of ['a','b','dds','dz','f','aread']) assert.equal(K.canReview(role,req,line),false);
    assert.equal(K.canReview('kds',req,line,s),false);
    assert.equal(K.canReview('x',req,line,s),true);
  });
  it('makes rejection terminal and prevents a later approval', () => {
    const {s,req,line}=seedRequest();
    K.decide(s,'x',req,line,false);
    assert.equal(line.decision,'Rejected');
    assert.throws(()=>K.decide(s,'kds',req,line,true));
    assert.equal(K.uncovered(s,line),0);
  });
  it('allows only one decision; the approved level becomes the sourcing desk', () => {
    const {s,req,line}=seedRequest();
    approve(s,'x',req,line);
    assert.throws(()=>K.decide(s,'kds',req,line,true));
    assert.equal(K.canAct('x',line,req),true);
    assert.equal(K.canAct('kds',line,req),false);
  });
  it('enforces branch read visibility independently of role selection', () => {
    assert.equal(K.canSeeSite('x','a'),true);
    assert.equal(K.canSeeSite('x','c'),false);
    assert.equal(K.canSeeSite('a','b'),false);
    assert.equal(K.canSeeSite('kds','c'),true);
    assert.equal(K.canSeeSite('kds','f'),false);
    assert.equal(K.canSeeSite('cds','f'),true);
  });
});

describe('daily consolidation and UPHC relay workflow',()=>{
  it('groups pending requests from direct children by item and excludes other branches',()=>{
    const s=fresh();
    K.createRequest(s,'b',[{item:'syringe10',qty:12},{item:'tablet',qty:3}]);
    K.createRequest(s,'c',[{item:'syringe10',qty:90}]);
    const rows=K.consolidationDemand(s,'x');
    assert.deepEqual(rows.find(r=>r.item==='syringe10').qty,52);
    assert.equal(rows.find(r=>r.item==='syringe10').sourceLines.length,2);
    assert.equal(rows.find(r=>r.item==='tablet').qty,3);
    assert.equal(K.consolidationDemand(s,'y').find(r=>r.item==='syringe10').qty,90);
    assert.deepEqual(K.consolidationDemand(s,'kds'),[]);
  });
  it('allows the UPHC to adjust totals, links child rows, and prevents double batching',()=>{
    const s=fresh(),demand=K.consolidationDemand(s,'x')[0];
    const order=K.createConsolidatedOrder(s,'x',[{item:demand.item,qty:25}]);
    assert.equal(order.orderType,'consolidated');
    assert.equal(order.lines[0].qty,25);
    assert.equal(order.consolidates[0].childDemand,40);
    assert.equal(order.consolidates[0].sourceLines.length,1);
    assert.equal(s.requests.find(r=>r.id===order.consolidates[0].sourceLines[0].requestId).lines[0].consolidationOrderId,order.id);
    assert.deepEqual(K.consolidationDemand(s,'x'),[]);
    assert.throws(()=>K.createConsolidatedOrder(s,'x',[{item:demand.item,qty:5}]));
    assert.throws(()=>K.createConsolidatedOrder(s,'a',[{item:demand.item,qty:5}]));
  });
  it('lets a divisional store batch its UPHC child orders, edit quantities, and add an unrequested catalogue item',()=>{
    const s=fresh();
    const uphc=K.createConsolidatedOrder(s,'x',[{item:'syringe10',qty:40},{item:'saline500',qty:5}]);
    const demand=K.consolidationDemand(s,'kds');
    assert.equal(demand.find(r=>r.item==='syringe10').qty,40);
    assert.equal(demand.find(r=>r.item==='saline500').qty,5);
    assert.deepEqual(K.consolidationDemand(s,'dds'),[]);
    const division=K.createConsolidatedOrder(s,'kds',[{item:'syringe10',qty:52},{item:'saline500',qty:3},{item:'tablet',qty:8}]);
    assert.equal(division.consolidates.find(r=>r.item==='syringe10').childDemand,40);
    assert.equal(division.consolidates.find(r=>r.item==='syringe10').sourceLines[0].requestId,uphc.id);
    assert.equal(division.consolidates.find(r=>r.item==='tablet').childDemand,0);
    assert.equal(division.consolidates.find(r=>r.item==='tablet').sourceLines.length,0);
    assert.equal(K.canReview('cds',division,division.lines.find(l=>l.item==='tablet'),s),true);
  });
  it('validates consolidated rows and restores child demand if the upstream order is rejected before receipt',()=>{
    const s=fresh(),item='syringe10';
    assert.throws(()=>K.createConsolidatedOrder(s,'x',[]));
    assert.throws(()=>K.createConsolidatedOrder(s,'x',[{item,qty:1.5}]));
    assert.throws(()=>K.createConsolidatedOrder(s,'x',[{item,qty:1},{item,qty:2}]));
    const order=K.createConsolidatedOrder(s,'x',[{item,qty:40}]);
    K.decide(s,'kds',order,order.lines[0],false);
    assert.equal(s.requests.find(r=>r.id===order.consolidates[0].sourceLines[0].requestId).lines[0].consolidationOrderId,undefined);
    assert.equal(K.consolidationDemand(s,'x').find(row=>row.item===item).qty,40);
  });
  it('does not expose child approval before upstream stock reaches UPHC; partial upstream receipt enables local processing only',()=>{
    const s=fresh(),child=s.requests[0],line=child.lines[0];
    const order=K.createConsolidatedOrder(s,'x',[{item:line.item,qty:10}]),ol=order.lines[0];
    assert.equal(K.canReview('x',child,line,s),false);
    K.decide(s,'kds',order,ol,true);
    const inbound=K.allocate(s,'kds',order,ol,K.stockRow(s,'kds',line.item,'SAMPLE-KDS-SYRINGE10'),10);
    K.dispatch(s,'kds',inbound);K.receive(s,'x',inbound,5);
    assert.equal(K.canReview('x',child,line,s),true);
    assert.equal(K.canReview('kds',child,line,s),false);
    assert.equal(line.received,0);
    assert.equal(K.stockRow(s,'x',line.item,inbound.batch).qty,5);
    assert.equal(ol.received,5);
    assert.equal(K.uncovered(s,ol),0);
  });
  it('routes peer HWC supply into UPHC stock first and counts fulfillment only after final HWC receipt',()=>{
    const {s,req,line}=seedRequest();K.decide(s,'x',req,line,true);
    const b=K.stockRow(s,'b','syringe10','SY-B18'),a=K.stockRow(s,'a','syringe10','SY-A24');
    const sub=K.createSupplyRequest(s,'x',req,line,b,10);
    assert.equal(sub.dest,'x');assert.equal(sub.finalDest,'a');
    K.decideSupplyRequest(s,'b',sub,true);
    const relay=K.transfer(s,sub.transfer);K.dispatch(s,'b',relay);
    assert.deepEqual(relay.path,['b','x']);assert.equal(b.qty,30);
    K.receive(s,'x',relay,10);
    assert.equal(K.stockRow(s,'x','syringe10','SY-B18').qty,10);
    assert.equal(a.qty,12);assert.equal(line.received,0);
    const final=K.allocate(s,'x',req,line,K.stockRow(s,'x','syringe10','SY-B18'),10);
    K.dispatch(s,'x',final);K.receive(s,'a',final,10);
    assert.equal(a.qty,12);assert.equal(K.stockRow(s,'a','syringe10','SY-B18').qty,10);assert.equal(line.received,10);
    assert.equal(final.dest,'a');assert.deepEqual(final.path,['x','a']);
  });
  it('makes an approved child request remainder eligible for a later daily batch after the prior batch is fully received',()=>{
    const s=fresh(),child=s.requests[0],childLine=child.lines[0];
    const first=K.createConsolidatedOrder(s,'x',[{item:childLine.item,qty:10}]),firstLine=first.lines[0];
    K.decide(s,'kds',first,firstLine,true);
    const inbound=K.allocate(s,'kds',first,firstLine,K.stockRow(s,'kds',childLine.item,'SAMPLE-KDS-SYRINGE10'),10);
    K.dispatch(s,'kds',inbound);K.receive(s,'x',inbound,10);
    K.decide(s,'x',child,childLine,true);
    const outgoing=K.allocate(s,'x',child,childLine,K.stockRow(s,'x',childLine.item,inbound.batch),10);
    K.dispatch(s,'x',outgoing);K.receive(s,'a',outgoing,10);
    assert.equal(childLine.received,10);assert.equal(K.outstanding(childLine),30);
    assert.equal(K.consolidationDemand(s,'x').find(row=>row.item===childLine.item).qty,30);
    const second=K.createConsolidatedOrder(s,'x',[{item:childLine.item,qty:30}]);
    assert.equal(second.consolidates[0].sourceLines[0].qty,30);
    assert.equal(childLine.consolidationOrderId,second.id);
  });
});

describe('sourcing, escalation, and reserved minimum stock', () => {
  it('protects the HWC minimum and requires the HWC to approve its child supply request', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    const b=K.stockRow(s,'b','syringe10','SY-B18');
    assert.equal(K.transferable(s,b),10);
    assert.equal(K.sources(s,'x',req,line).some(row=>row.site==='b'),false);
    assert.throws(()=>K.createSupplyRequest(s,'x',req,line,b,11));
    const sub=K.createSupplyRequest(s,'x',req,line,b,10);
    assert.equal(sub.status,'Pending');
    assert.throws(()=>K.decideSupplyRequest(s,'a',sub,true));
    K.decideSupplyRequest(s,'b',sub,true);
    assert.equal(b.qty,40);
    assert.equal(K.transfer(s,sub.transfer).status,'Reserved');
  });
  it('keeps multiple pending child supply requests within the original outstanding quantity', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    const b=K.stockRow(s,'b','syringe10','SY-B18');
    K.createSupplyRequest(s,'x',req,line,b,10);
    assert.equal(K.uncovered(s,line),30);
    assert.throws(()=>K.createSupplyRequest(s,'x',req,line,b,31));
  });
  it('never lets a supervisor source a request from the requesting facility itself', () => {
    const {s,req,line}=seedRequest();approve(s,'x',req,line);
    const a=K.stockRow(s,'a','syringe10','SY-A24');a.qty=50;
    assert.throws(()=>K.createSupplyRequest(s,'x',req,line,a,5),/cannot supply its own request/);
    assert.equal(s.supplyRequests.length,0);
  });
  it('rejecting a child supply request creates no shipment or source deduction', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    const b=K.stockRow(s,'b','syringe10','SY-B18'), sub=K.createSupplyRequest(s,'x',req,line,b,10);
    K.decideSupplyRequest(s,'b',sub,false);
    assert.equal(sub.status,'Rejected'); assert.equal(b.qty,40); assert.equal(s.transfers.filter(t=>t.supplyRequestId===sub.id).length,0);
  });
  it('supports local sourcing and escalation as independent choices', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    s.stock.push({site:'x',item:'syringe10',batch:'X-LOCAL',expiry:K.offset(100),qty:25});
    assert.ok(K.sources(s,'x',req,line).some(r=>r.batch==='X-LOCAL'));
    K.escalate(s,'x',req,line);
    assert.equal(line.queue,'kds');
  });
  it('reserves only available stock, prevents over-reservation, and excludes expired lots', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    s.stock.push({site:'x',item:'syringe10',batch:'LOCAL',expiry:K.offset(100),qty:12});
    s.stock.push({site:'x',item:'syringe10',batch:'OLD',expiry:K.offset(-1),qty:50});
    const local=K.stockRow(s,'x','syringe10','LOCAL');
    assert.equal(K.transferable(s,local),12);
    const t=K.allocate(s,'x',req,line,local,12);
    assert.equal(K.usable(s,local),0);
    assert.throws(()=>K.allocate(s,'x',req,line,local,1));
    assert.equal(K.usable(s,K.stockRow(s,'x','syringe10','OLD')),0);
    assert.equal(K.dispatch(s,'x',t),undefined);
    assert.equal(local.qty,0);
    assert.throws(()=>K.dispatch(s,'x',t));
  });
  it('permits CDS to approve a consolidated request and sends stock to the UPHC first', () => {
    const s=fresh();K.createRequest(s,'b',[{item:'tablet',qty:10}]);
    const req=K.createConsolidatedOrder(s,'x',[{item:'tablet',qty:10}]),line=req.lines[0];
    approve(s,'cds',req,line);
    const t=K.allocate(s,'cds',req,line,K.stockRow(s,'cds','tablet','PT-CD01'),10);
    assert.equal(t.source,'cds'); assert.equal(t.dest,'x');
  });
});

describe('dispatch, receipt, and cross-division movement', () => {
  it('records zero and partial receipts per shipment and alerts each parent through CDS',()=>{
    const {s,req,line}=seedRequest();approve(s,'x',req,line);
    s.stock.push({site:'x',item:'syringe10',batch:'SHORT',expiry:K.offset(100),qty:12});
    const t=K.allocate(s,'x',req,line,K.stockRow(s,'x','syringe10','SHORT'),12);K.dispatch(s,'x',t);
    assert.throws(()=>K.receive(s,'aread',t,0,true));
    K.receive(s,'a',t,0,true);
    assert.equal(t.status,'Closed short');assert.equal(t.received,0);assert.equal(t.shortage.qty,12);
    for(const role of ['a','x','kds','cds','cpo']) assert.ok(K.alerts(s,role).some(a=>a.title==='Missing shipment stock'));
    assert.equal(K.alerts(s,'dds').some(a=>a.title==='Missing shipment stock'),false);
  });
  it('rejects blank, negative, fractional whole-unit and excess receipts without changing stock',()=>{
    const {s,req,line}=seedRequest();approve(s,'x',req,line);s.stock.push({site:'x',item:'syringe10',batch:'EDGE',expiry:K.offset(100),qty:5});
    const t=K.allocate(s,'x',req,line,K.stockRow(s,'x','syringe10','EDGE'),5);K.dispatch(s,'x',t);const before=s.stock.filter(r=>r.site==='a'&&r.batch==='EDGE').length;
    for(const bad of ['',-1,1.5,6])assert.throws(()=>K.receive(s,'a',t,bad));
    assert.equal(t.received,0);assert.equal(s.stock.filter(r=>r.site==='a'&&r.batch==='EDGE').length,before);
  });
  it('requires an HWC supplier to preserve its minimum when reserving stock', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    const b=K.stockRow(s,'b','syringe10','SY-B18'),sub=K.createSupplyRequest(s,'x',req,line,b,10);
    K.decideSupplyRequest(s,'b',sub,true);const t=K.transfer(s,sub.transfer);
    K.dispatch(s,'b',t);
    assert.deepEqual(t.path,['b','x']); assert.equal(K.readyToReceive(t),true); assert.equal(b.qty,30);
    K.receive(s,'x',t,10); assert.equal(K.stockRow(s,'x','syringe10','SY-B18').qty,10);
    assert.equal(K.stockRow(s,'x','syringe10','SY-B18').manufacturer,b.manufacturer);
    assert.equal(K.stockRow(s,'x','syringe10','SY-B18').unitCost,b.unitCost);
    assert.equal(line.received,0); assert.equal(t.status,'Received');
  });
  it('supports partial receipts but blocks wrong destinations, over-receipts, and repeated receipt', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    s.stock.push({site:'x',item:'syringe10',batch:'LOCAL',expiry:K.offset(100),qty:12});
    const t=K.allocate(s,'x',req,line,K.stockRow(s,'x','syringe10','LOCAL'),12);K.dispatch(s,'x',t);
    assert.throws(()=>K.receive(s,'b',t,1));
    assert.throws(()=>K.receive(s,'a',t,13));
    K.receive(s,'a',t,8); assert.equal(t.status,'In transit'); assert.equal(line.received,8);
    K.receive(s,'a',t,4); assert.equal(t.status,'Received'); assert.equal(line.received,12);
    assert.throws(()=>K.receive(s,'a',t,1));
  });
  it('can close a partially received shipment as short while leaving the request outstanding', () => {
    const {s,req,line}=seedRequest(); approve(s,'x',req,line);
    s.stock.push({site:'x',item:'syringe10',batch:'LOCAL',expiry:K.offset(100),qty:12});
    const t=K.allocate(s,'x',req,line,K.stockRow(s,'x','syringe10','LOCAL'),12);K.dispatch(s,'x',t);K.receive(s,'a',t,8);
    K.resolveLoss(s,'x',t);
    assert.equal(t.status,'Closed short'); assert.equal(K.outstanding(line),32);
    assert.throws(()=>K.resolveLoss(s,'x',t));
  });
  it('handles cross-division routes through both divisional stores', () => {
    const s=fresh();K.createRequest(s,'a',[{item:'syringe20',qty:20}]);
    const req=K.createConsolidatedOrder(s,'x',[{item:'syringe20',qty:20}]),line=req.lines[0];
    approve(s,'cds',req,line);
    const t=K.allocate(s,'cds',req,line,K.stockRow(s,'f','syringe20','SY-F12'),20);
    assert.deepEqual(t.path,['f','dds','kds','x']);
    K.dispatch(s,'cds',t);K.stage(s,'cds',t);K.dispatch(s,'cds',t);
    K.stage(s,'cds',t);K.dispatch(s,'cds',t);
    assert.equal(K.readyToReceive(t),true);K.receive(s,'x',t,20);assert.equal(line.received,20);
  });
});

describe('dispensing, patient fields, batches, alerts, and catalogue', () => {
  it('records when a later-expiring batch is issued while an earlier batch was usable',()=>{
    const s=fresh();s.stock=s.stock.filter(row=>row.site!=='a'||row.item!=='tablet');
    const early={site:'a',item:'tablet',batch:'EARLIER',expiry:K.offset(10),qty:10},later={site:'a',item:'tablet',batch:'LATER',expiry:K.offset(90),qty:10};s.stock.push(early,later);
    const record=K.dispense(s,'a',{name:'Fictional'},[{item:'tablet',batch:'LATER',qty:2}]);
    assert.equal(record.bypassed.length,1);assert.equal(record.bypassed[0].earlierBatch,'EARLIER');
    K.dispense(s,'a',{name:'Fictional'},[{item:'tablet',batch:'EARLIER',qty:1}]);
    assert.equal(s.dispersals[0].bypassed.length,0);
  });
  it('writes off only expired unreserved stock and rejects non-supervisors and excess quantities',()=>{
    const s=fresh();s.stock.push({site:'x',item:'syringe10',batch:'WRITE-OFF',expiry:K.offset(-1),qty:4,unitCost:2});
    assert.throws(()=>K.writeOffExpired(s,'a','syringe10','WRITE-OFF',1));
    assert.throws(()=>K.writeOffExpired(s,'x','syringe10','SY-B18',1));
    assert.throws(()=>K.writeOffExpired(s,'x','syringe10','WRITE-OFF',5));
    const entry=K.writeOffExpired(s,'x','syringe10','WRITE-OFF',4);assert.equal(entry.qty,4);assert.equal(K.stockRow(s,'x','syringe10','WRITE-OFF').qty,0);
    assert.throws(()=>K.writeOffExpired(s,'x','syringe10','WRITE-OFF',1));
  });
  it('deducts only issued quantities from the selected batches and records timestamp', () => {
    const s=fresh();
    const rec=K.dispense(s,'a',{name:'Demo Patient',aadhaar:'123456789012',phone:'',address:''},[
      {item:'tablet',batch:'PT-A07',qty:2},{item:'tablet',batch:'PT-A12',qty:1}
    ]);
    assert.equal(rec.rows.length,2);assert.equal(rec.time.length>0,true);
    assert.equal(rec.patient.aadhaar,undefined);assert.equal(rec.patient.aadhaarLast4,'9012');
    assert.equal(K.stockRow(s,'a','tablet','PT-A07').qty,94);
    assert.equal(K.stockRow(s,'a','tablet','PT-A12').qty,47);
  });
  it('accepts optional Aadhaar, rejects invalid Aadhaar, and requires a patient name', () => {
    const s=fresh(),row={item:'tablet',batch:'PT-A07',qty:1};
    assert.doesNotThrow(()=>K.dispense(s,'a',{name:'No Aadhaar'},[row]));
    assert.throws(()=>K.dispense(s,'a',{name:'Bad Aadhaar',aadhaar:'1234'},[row]));
    assert.throws(()=>K.dispense(s,'a',{name:'   '},[row]));
  });
  it('blocks dispensing beyond usable stock, from another site, or from an expired batch', () => {
    const s=fresh();
    assert.throws(()=>K.dispense(s,'a',{name:'Demo'},[{item:'tablet',batch:'PT-A07',qty:1000}]));
    assert.throws(()=>K.dispense(s,'a',{name:'Demo'},[{item:'tablet',batch:'PT-B08',qty:1}]));
    s.stock.push({site:'a',item:'tablet',batch:'EXPIRED',expiry:K.offset(-1),qty:5});
    assert.throws(()=>K.dispense(s,'a',{name:'Demo'},[{item:'tablet',batch:'EXPIRED',qty:1}]));
  });
  it('receives duplicate batch stock only when batch metadata matches', () => {
    const s=fresh(),row=K.stockRow(s,'cds','tablet','PT-CD01'),qtyBefore=row.qty;
    const receipt={item:'tablet',batch:row.batch,expiry:row.expiry,manufacturedOn:row.manufacturedOn,
      manufacturer:row.manufacturer,supplier:row.supplier,company:row.company,unitCost:row.unitCost,qty:2};
    K.supplierReceipt(s,'purchase',receipt);
    assert.equal(K.stockRow(s,'cds','tablet','PT-CD01').qty,qtyBefore+2);
    assert.throws(()=>K.supplierReceipt(s,'purchase',{...receipt,manufacturer:'Different Manufacturer'}));
    assert.throws(()=>K.supplierReceipt(s,'purchase',{...receipt,expiry:K.offset(-1)}));
    assert.throws(()=>K.supplierReceipt(s,'purchase',{...receipt,manufacturedOn:K.offset(1)}));
    assert.throws(()=>K.supplierReceipt(s,'purchase',{...receipt,unitCost:'not-a-cost'}));
    assert.throws(()=>K.supplierReceipt(s,'purchase',{...receipt,batch:'NEW',supplier:''}));
    assert.throws(()=>K.supplierReceipt(s,'cds',{...receipt,batch:'HEAD-TRY'}));
    assert.throws(()=>K.supplierReceipt(s,'x',{...receipt,batch:'NEW'}));
  });
  it('alerts the facility and immediate parent, but not higher or unrelated levels', () => {
    const s=fresh(),row=K.stockRow(s,'b','syringe10','SY-B18');row.qty=1;
    const has=(role,site)=>K.alerts(s,role).some(a=>a.site===site&&a.item==='syringe10');
    assert.equal(has('b','b'),true);assert.equal(has('x','b'),true);
    assert.equal(has('kds','b'),false);assert.equal(has('y','b'),false);
  });
  it('allows only CDS to add catalogue items and validates strip pack size', () => {
    const s=fresh(),id=K.addItem(s,'purchase',{name:'Demo medicine',size:'25 mg',unit:'strips',perPack:50,category:'Tablets'});
    assert.equal(K.items[id].name,'Demo medicine · 25 mg');assert.equal(K.items[id].perPack,50);assert.equal(K.items[id].category,'Tablets');assert.equal(s.floors.a[id],0);
    assert.throws(()=>K.addItem(s,'x',{name:'No',size:'1',unit:'units'}));
    assert.throws(()=>K.addItem(s,'aread',{name:'No',size:'1',unit:'units'}));
    assert.throws(()=>K.addItem(s,'purchase',{name:'',size:'1',unit:'units'}));
    assert.throws(()=>K.addItem(s,'purchase',{name:'No pack size',size:'50 tablets/strip',unit:'strips'}));
    assert.throws(()=>K.addItem(s,'purchase',{name:'Bad pack',size:'1',unit:'strips',perPack:1.5}));
    assert.throws(()=>K.addItem(s,'purchase',{name:'Bad category',size:'1',unit:'units',category:'Food'}));
    assert.throws(()=>K.addItem(s,'cds',{name:'Head only',size:'1',unit:'units'}));
  });
});
