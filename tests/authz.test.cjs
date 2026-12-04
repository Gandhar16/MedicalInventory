const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { isDescendantOrSelf, canAssignAccount, profileScope } = require('../server/authorization');
const meHandler=require('../api/me');
const accountsHandler=require('../api/accounts');

const facilities = new Map([
  ['cds',{id:'cds',type:'CDS',parent_id:null,active:true}],
  ['kds',{id:'kds',type:'DS',parent_id:'cds',active:true}],
  ['dds',{id:'dds',type:'DS',parent_id:'cds',active:true}],
  ['x',{id:'x',type:'UPHC',parent_id:'kds',active:true}],
  ['y',{id:'y',type:'UPHC',parent_id:'kds',active:true}],
  ['z',{id:'z',type:'UPHC',parent_id:'dds',active:true}],
  ['a',{id:'a',type:'HWC',parent_id:'x',active:true}],
  ['b',{id:'b',type:'HWC',parent_id:'x',active:true}],
  ['c',{id:'c',type:'HWC',parent_id:'y',active:true}],
  ['d',{id:'d',type:'HWC',parent_id:'z',active:true}]
]);
const manager=(role,facility_id,active=true)=>({role,facility_id,active});
function response(){return {statusCode:200,headers:{},body:null,setHeader(name,value){this.headers[name]=value;},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}

describe('account hierarchy authorization',()=>{
  it('returns a parent facility branch for parent roles and an exact facility for HWC and purchase accounts',()=>{
    assert.deepEqual(profileScope({role:'counter',facility_id:'a',active:true},facilities).map(f=>f.id),['a']);
    assert.deepEqual(profileScope({role:'counter',facility_id:'x',active:true},facilities).map(f=>f.id).sort(),['a','b','x']);
    assert.deepEqual(profileScope({role:'supervisor',facility_id:'x',active:true},facilities).map(f=>f.id).sort(),['a','b','x']);
    assert.deepEqual(profileScope({role:'purchase',facility_id:'cds',active:true},facilities).map(f=>f.id),['cds']);
    assert.deepEqual(profileScope({role:'cpo',facility_id:'cds',active:true},facilities).map(f=>f.id).sort(),[...facilities.keys()].sort());
    assert.deepEqual(profileScope({role:'counter',facility_id:'x',active:false},facilities),[]);
  });
  it('treats a facility as in scope only when it is itself or a descendant',()=>{
    assert.equal(isDescendantOrSelf(facilities,'a','a'),true);
    assert.equal(isDescendantOrSelf(facilities,'x','b'),true);
    assert.equal(isDescendantOrSelf(facilities,'x','c'),false);
    assert.equal(isDescendantOrSelf(facilities,'kds','d'),false);
    assert.equal(isDescendantOrSelf(facilities,'cds','d'),true);
  });
  it('lets an UPHC administrator manage only accounts in its own subtree',()=>{
    const x=manager('facility_admin','x');
    assert.equal(canAssignAccount(x,'a','counter',facilities),true);
    assert.equal(canAssignAccount(x,'b','reader',facilities),true);
    assert.equal(canAssignAccount(x,'c','counter',facilities),false);
    assert.equal(canAssignAccount(x,'kds','facility_admin',facilities),false);
    assert.equal(canAssignAccount(x,'d','counter',facilities),false);
  });
  it('lets a divisional administrator manage its descendants but not its sibling division',()=>{
    const kalyan=manager('facility_admin','kds');
    assert.equal(canAssignAccount(kalyan,'x','facility_admin',facilities),true);
    assert.equal(canAssignAccount(kalyan,'a','counter',facilities),true);
    assert.equal(canAssignAccount(kalyan,'dds','facility_admin',facilities),false);
    assert.equal(canAssignAccount(kalyan,'d','reader',facilities),false);
  });
  it('lets CDS manage both divisions while keeping purchase and officer roles at CDS',()=>{
    const cds=manager('facility_admin','cds');
    assert.equal(canAssignAccount(cds,'d','counter',facilities),true);
    assert.equal(canAssignAccount(cds,'kds','facility_admin',facilities),true);
    assert.equal(canAssignAccount(cds,'cds','purchase',facilities),true);
    assert.equal(canAssignAccount(cds,'cds','cpo',facilities),true);
    assert.equal(canAssignAccount(cds,'cds','supervisor',facilities),true);
    assert.equal(canAssignAccount(cds,'cds','reader',facilities),true);
    assert.equal(canAssignAccount(cds,'a','purchase',facilities),false);
    assert.equal(canAssignAccount(cds,'cds','counter',facilities),false);
    assert.equal(canAssignAccount(cds,'kds','counter',facilities),false);
  });
  it('does not allow readers, counters, purchase users, or disabled accounts to invite users',()=>{
    assert.equal(canAssignAccount(manager('reader','x'),'a','counter',facilities),false);
    assert.equal(canAssignAccount(manager('counter','x'),'a','reader',facilities),false);
    assert.equal(canAssignAccount(manager('purchase','cds'),'cds','reader',facilities),false);
    assert.equal(canAssignAccount(manager('facility_admin','x',false),'a','counter',facilities),false);
  });
  it('fails closed for unknown roles, unknown facilities, and a malformed cyclic tree',()=>{
    assert.equal(canAssignAccount(manager('facility_admin','x'),'ghost','reader',facilities),false);
    assert.equal(canAssignAccount(manager('facility_admin','x'),'a','super_admin',facilities),false);
    const cycle=new Map([['one',{id:'one',parent_id:'two'}],['two',{id:'two',parent_id:'one'}]]);
    assert.equal(isDescendantOrSelf(cycle,'missing','one'),false);
  });
});

describe('account API authentication boundaries',()=>{
  it('does not return a profile without a bearer session',async()=>{
    const res=response();await meHandler({method:'GET',headers:{}},res);
    assert.equal(res.statusCode,401);assert.match(res.body.error,/sign in/i);
    assert.equal(res.headers['Cache-Control'],'no-store');
  });
  it('does not list or invite accounts without a bearer session',async()=>{
    const get=response();await accountsHandler({method:'GET',headers:{}},get);
    const post=response();await accountsHandler({method:'POST',headers:{},body:{email:'attacker@example.org',role:'facility_admin',facility_id:'cds'}},post);
    assert.equal(get.statusCode,401);assert.equal(post.statusCode,401);
  });
  it('rejects unsupported account methods',async()=>{
    const res=response();await accountsHandler({method:'DELETE',headers:{}},res);
    assert.equal(res.statusCode,405);
  });
});
