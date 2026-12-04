const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const facilities = [
  {id:'cds',name:'CDS',type:'CDS',parent_id:null,active:true},
  {id:'kds',name:'Kalyan DS',type:'DS',parent_id:'cds',active:true},
  {id:'dds',name:'Dombivli DS',type:'DS',parent_id:'cds',active:true},
  {id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds',active:true},
  {id:'a',name:'HWC A',type:'HWC',parent_id:'x',active:true},
  {id:'b',name:'HWC B',type:'HWC',parent_id:'x',active:true},
  {id:'z',name:'UPHC Z',type:'UPHC',parent_id:'dds',active:true}
];
const profiles = {
  division:{user_id:'division-user',email:'division@example.gov',display_name:'Kalyan Admin',role:'facility_admin',facility_id:'kds',active:true},
  hwc:{user_id:'hwc-user',email:'hwc@example.gov',display_name:'HWC A',role:'counter',facility_id:'a',active:true},
  purchase:{user_id:'purchase-user',email:'purchase@example.gov',display_name:'CDS Purchase',role:'purchase',facility_id:'cds',active:true}
};
const allAccounts = [
  {user_id:'u1',email:'x@example.gov',display_name:'UPHC X',role:'supervisor',facility_id:'x',active:true},
  {user_id:'u2',email:'a@example.gov',display_name:'HWC A',role:'counter',facility_id:'a',active:true},
  {user_id:'u3',email:'b@example.gov',display_name:'HWC B',role:'counter',facility_id:'b',active:true},
  {user_id:'u4',email:'z@example.gov',display_name:'UPHC Z',role:'supervisor',facility_id:'z',active:true}
];
let actorKey='division', requests=[], invitations=[], inserted=[];
const savedFetch=global.fetch;
const savedEnv={...process.env};

function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});}
function branchFor(profile){
  const children={cds:['kds','dds'],kds:['x'],dds:['z'],x:['a','b']};
  const result=[profile.facility_id];
  for(let i=0;i<result.length;i++)result.push(...(children[result[i]]||[]));
  return facilities.filter(f=>result.includes(f.id));
}

before(()=>{
  process.env.KDMC_SUPABASE_URL='https://kdmc-auth-test.supabase.co';
  process.env.KDMC_SUPABASE_ANON_KEY='test-public-key';
  process.env.KDMC_SUPABASE_SERVER_KEY='test-server-key';
  process.env.KDMC_APP_URL='https://kdmc-demo.example';
  global.fetch=async(input,init={})=>{
    const url=new URL(typeof input==='string'?input:input.url);
    const method=init.method||'GET';
    requests.push({url,method,body:init.body?JSON.parse(init.body):null,headers:init.headers||{}});
    if(url.pathname==='/auth/v1/user')return json({id:profiles[actorKey].user_id,email:profiles[actorKey].email});
    if(url.pathname==='/rest/v1/user_profiles'&&method==='GET'&&url.searchParams.has('user_id'))return json(profiles[actorKey]);
    if(url.pathname==='/rest/v1/facilities')return json(facilities);
    if(url.pathname==='/rest/v1/rpc/account_scope_sites')return json(branchFor(profiles[actorKey]));
    if(url.pathname==='/rest/v1/rpc/can_assign_account')return json(true);
    if(url.pathname==='/rest/v1/user_profiles'&&method==='GET'){
      const filter=url.searchParams.get('facility_id')||'';
      const ids=filter.match(/in\.\((.*?)\)/)?.[1]?.split(',')||[];
      const rows=allAccounts.filter(account=>ids.includes(account.facility_id));
      return new Response(JSON.stringify(rows),{status:200,headers:{'Content-Type':'application/json','Content-Range':`0-${Math.max(0,rows.length-1)}/${rows.length}`}});
    }
    if(url.pathname==='/auth/v1/invite'){
      invitations.push({body:JSON.parse(init.body),url});
      return json({user:{id:'invited-user',email:JSON.parse(init.body).email}},200);
    }
    if(url.pathname==='/rest/v1/user_profiles'&&method==='POST'){
      inserted.push(JSON.parse(init.body));return new Response(null,{status:201});
    }
    throw new Error(`Unexpected Supabase request: ${method} ${url.pathname}${url.search}`);
  };
});

after(()=>{
  global.fetch=savedFetch;
  for(const key of ['KDMC_SUPABASE_URL','KDMC_SUPABASE_ANON_KEY','KDMC_SUPABASE_SERVER_KEY','KDMC_APP_URL']){
    if(savedEnv[key]===undefined)delete process.env[key];else process.env[key]=savedEnv[key];
  }
});

function response(){return {statusCode:200,headers:{},body:null,setHeader(name,value){this.headers[name]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}
const request=(method,path='/api/accounts',body)=>({method,url:path,headers:{authorization:'Bearer valid-test-session'},query:Object.fromEntries(new URL(path,'http://local').searchParams),body});

describe('account API branch authorization',()=>{
  before(()=>{requests=[];invitations=[];inserted=[];actorKey='division';});

  it('lists only accounts in the manager branch and applies search/filter paging server-side',async()=>{
    const handler=require('../api/accounts');
    const res=response();
    await handler(request('GET','/api/accounts?page=0&page_size=20&search=HWC'),res);
    assert.equal(res.statusCode,200);
    assert.deepEqual(res.body.accounts.map(a=>a.facility_id).sort(),['a','b','x']);
    const query=requests.find(r=>r.url.pathname==='/rest/v1/user_profiles'&&r.method==='GET'&&!r.url.searchParams.has('user_id'));
    assert.ok(query);
    assert.equal(query.url.searchParams.get('facility_id'),'in.(kds,x,a,b)');
    assert.match(query.url.searchParams.get('or'),/display_name\.ilike\.%HWC%/);
    assert.match(query.url.searchParams.get('or'),/email\.ilike\.%HWC%/);
  });

  it('rejects account lookup in a sibling division before querying its accounts',async()=>{
    const handler=require('../api/accounts');
    requests=[];
    const res=response();
    await handler(request('GET','/api/accounts?facility_id=z'),res);
    assert.equal(res.statusCode,403);
    assert.match(res.body.error,/outside your account-management scope/i);
    assert.equal(requests.some(r=>r.url.pathname==='/rest/v1/user_profiles'&&r.method==='GET'&&!r.url.searchParams.has('user_id')),false);
  });

  it('lets a branch administrator invite a descendant account and stores the exact assignment',async()=>{
    const handler=require('../api/accounts');
    const res=response();
    await handler(request('POST','/api/accounts',{email:'new.counter@example.gov',display_name:'HWC A Counter',facility_id:'a',role:'counter'}),res);
    assert.equal(res.statusCode,201);
    assert.equal(invitations.length,1);
    assert.equal(inserted.length,1);
    assert.deepEqual({email:inserted[0].email,role:inserted[0].role,facility_id:inserted[0].facility_id,invited_by:inserted[0].invited_by},
      {email:'new.counter@example.gov',role:'counter',facility_id:'a',invited_by:'division-user'});
    assert.equal(inserted[0].active,true);
  });

  it('blocks a divisional administrator from assigning CDS or another division before invitation',async()=>{
    const handler=require('../api/accounts');
    for(const assignment of [{facility_id:'cds',role:'facility_admin'},{facility_id:'dds',role:'counter'}]){
      requests=[];
      const res=response();
      await handler(request('POST','/api/accounts',{email:'out-of-branch@example.gov',display_name:'Outside',...assignment}),res);
      assert.equal(res.statusCode,403);
      assert.equal(invitations.some(invite=>invite.body.email==='out-of-branch@example.gov'),false);
      assert.equal(requests.some(r=>r.url.pathname==='/auth/v1/invite'),false);
    }
  });

  it('rejects account management by a HWC counter even when the requested account is in its own facility',async()=>{
    actorKey='hwc';
    const handler=require('../api/accounts');
    for(const method of ['GET','POST']){
      const res=response();
      await handler(request(method,'/api/accounts',{email:'new@example.gov',display_name:'New',facility_id:'a',role:'reader'}),res);
      assert.equal(res.statusCode,403);
    }
    actorKey='division';
  });

  it('keeps CDS Purchase limited to its work area and out of account administration',async()=>{
    actorKey='purchase';
    const handler=require('../api/accounts');
    for(const method of ['GET','POST']){
      const res=response();
      await handler(request(method,'/api/accounts',{email:'new@example.gov',display_name:'New',facility_id:'cds',role:'reader'}),res);
      assert.equal(res.statusCode,403);
    }
    actorKey='division';
  });
});
