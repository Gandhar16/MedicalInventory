const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv, validateRoster, renderSql } = require('../scripts/prepare-facility-roster');

const validRows=[
  {id:'b',name:'HWC B',type:'HWC',parent_id:'x',active:'true'},
  {id:'x',name:'UPHC X',type:'UPHC',parent_id:'kds',active:'true'},
  {id:'kds',name:'Kalyan DS',type:'DS',parent_id:'cds',active:'true'},
  {id:'cds',name:'Central Drug Store',type:'CDS',parent_id:'',active:'true'},
  {id:'a',name:'HWC A',type:'HWC',parent_id:'x',active:'true'}
];

describe('KDMC facility roster preparation',()=>{
  it('parses quoted CSV, escaped quotes, commas, BOM, and CRLF rows',()=>{
    const rows=parseCsv('\uFEFFid,name,type,parent_id,active\r\ncds,"Central, ""Main"" Store",CDS,,true\r\n');
    assert.equal(rows[0].name,'Central, "Main" Store');
  });

  it('orders facilities parent-first even when the source CSV is shuffled',()=>{
    const rows=validateRoster(validRows);
    assert.deepEqual(rows.map(row=>row.id),['cds','kds','x','a','b']);
  });

  it('generates an upsert that escapes names and does not delete facility history',()=>{
    const sql=renderSql([...validRows,{id:'clinic-1',name:"Children's, North",type:'RPHC',parent_id:'kds',active:'true'}]);
    assert.match(sql,/Children''s, North/);
    assert.match(sql,/ON CONFLICT \(id\) DO UPDATE/);
    assert.doesNotMatch(sql,/DELETE FROM public\.facilities/i);
    assert.ok(sql.indexOf("'kds'")<sql.indexOf("'clinic-1'"));
  });

  it('rejects missing CDS root, duplicate IDs, invalid IDs, and malformed rows',()=>{
    assert.throws(()=>validateRoster([{id:'a',name:'A',type:'HWC',parent_id:'x',active:'true'}]),/exactly one root/i);
    assert.throws(()=>validateRoster([...validRows,{...validRows[0]}]),/duplicate facility ID/i);
    assert.throws(()=>validateRoster([...validRows,{id:'Bad ID',name:'Other',type:'HWC',parent_id:'x',active:'true'}]),/stable lowercase/i);
    assert.throws(()=>parseCsv('id,name,type,parent_id,active\na,"unfinished,CDS,,true'),/inside a quoted field/i);
    assert.throws(()=>parseCsv('id,name,type,parent_id,active\na,A,HWC,x'),/has 4 cells; expected 5/i);
  });

  it('rejects missing parents, wrong parent types, inactive parents, and invalid active flags',()=>{
    assert.throws(()=>validateRoster(validRows.map(row=>row.id==='b'?{...row,parent_id:'unknown'}:row)),/does not exist/i);
    assert.throws(()=>validateRoster(validRows.map(row=>row.id==='x'?{...row,parent_id:'a'}:row)),/UPHC must be under DS/i);
    assert.throws(()=>validateRoster(validRows.map(row=>row.id==='x'?{...row,active:'false'}:row)),/active facility "[ab]" cannot be under inactive parent/i);
    assert.throws(()=>validateRoster(validRows.map(row=>row.id==='a'?{...row,active:'yes'}:row)),/active must be true or false/i);
  });

  it('requires CDS to be the unique root with the canonical id',()=>{
    assert.throws(()=>validateRoster(validRows.map(row=>row.id==='cds'?{...row,id:'central'}:row)),/CDS must use ID "cds"/i);
    assert.throws(()=>validateRoster([...validRows,{id:'other-cds',name:'Other CDS',type:'CDS',parent_id:'',active:'true'}]),/CDS must use ID "cds"/i);
  });
});
