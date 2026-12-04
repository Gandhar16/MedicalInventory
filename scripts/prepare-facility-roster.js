const fs = require('node:fs');
const path = require('node:path');

const requiredColumns = ['id','name','type','parent_id','active'];
const facilityTypes = new Set(['CDS','DS','UPHC','RPHC','HWC']);
const parentTypes = {DS:new Set(['CDS']),UPHC:new Set(['DS']),RPHC:new Set(['DS']),HWC:new Set(['UPHC','RPHC'])};

function parseCsv(source) {
  const rows=[];
  let row=[],cell='',quoted=false,atCellStart=true;
  for(let index=0;index<source.length;index++){
    const char=source[index];
    if(quoted){
      if(char==='"'&&source[index+1]==='"'){cell+='"';index++;}
      else if(char==='"')quoted=false;
      else cell+=char;
      continue;
    }
    if(char==='"'){
      if(!atCellStart)throw new Error(`Unexpected quote at character ${index+1}.`);
      quoted=true;atCellStart=false;
    }else if(char===','){
      row.push(cell.trim());cell='';atCellStart=true;
    }else if(char==='\n'||char==='\r'){
      row.push(cell.trim());cell='';atCellStart=true;
      if(row.some(value=>value!==''))rows.push(row);
      row=[];
      if(char==='\r'&&source[index+1]==='\n')index++;
    }else{
      cell+=char;
      if(!/\s/.test(char))atCellStart=false;
    }
  }
  if(quoted)throw new Error('The CSV ends inside a quoted field.');
  row.push(cell.trim());
  if(row.some(value=>value!==''))rows.push(row);
  if(!rows.length)throw new Error('The CSV is empty.');
  const headers=rows.shift().map(value=>value.toLowerCase());
  const missing=requiredColumns.filter(column=>!headers.includes(column));
  if(missing.length)throw new Error(`Missing required columns: ${missing.join(', ')}.`);
  if(new Set(headers).size!==headers.length)throw new Error('CSV column names must be unique.');
  return rows.map((values,rowIndex)=>{
    if(values.length!==headers.length)throw new Error(`Row ${rowIndex+2} has ${values.length} cells; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((header,index)=>[header,values[index]]));
  });
}

function validateRoster(rows) {
  if(!Array.isArray(rows)||!rows.length)throw new Error('Add at least the CDS root facility.');
  const byId=new Map();
  for(const [index,row] of rows.entries()){
    const line=index+2;
    const id=String(row.id||'').trim();
    const name=String(row.name||'').trim();
    const type=String(row.type||'').trim().toUpperCase();
    const parent_id=String(row.parent_id||'').trim()||null;
    const activeText=String(row.active??'').trim().toLowerCase();
    if(!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(id))throw new Error(`Row ${line}: use a stable lowercase facility ID containing letters, numbers, _ or -.`);
    if(!name||name.length>160)throw new Error(`Row ${line}: enter a facility name up to 160 characters.`);
    if(!facilityTypes.has(type))throw new Error(`Row ${line}: unknown facility type "${row.type}".`);
    if(!['true','false'].includes(activeText))throw new Error(`Row ${line}: active must be true or false.`);
    if(byId.has(id))throw new Error(`Row ${line}: duplicate facility ID "${id}".`);
    if(type==='CDS'&&(id!=='cds'||parent_id))throw new Error(`Row ${line}: CDS must use ID "cds" and have no parent.`);
    if(type!=='CDS'&&!parent_id)throw new Error(`Row ${line}: ${type} facility "${id}" must have a parent.`);
    byId.set(id,{id,name,type,parent_id,active:activeText==='true',line});
  }
  const roots=[...byId.values()].filter(site=>site.type==='CDS');
  if(roots.length!==1||roots[0].id!=='cds')throw new Error('Include exactly one root facility: CDS with ID "cds".');
  for(const site of byId.values()){
    if(site.id==='cds')continue;
    const parent=byId.get(site.parent_id);
    if(!parent)throw new Error(`Row ${site.line}: parent "${site.parent_id}" does not exist in the roster.`);
    if(!parentTypes[site.type].has(parent.type))throw new Error(`Row ${site.line}: ${site.type} must be under ${[...parentTypes[site.type]].join(' or ')}, not ${parent.type}.`);
    if(site.active&&!parent.active)throw new Error(`Row ${site.line}: active facility "${site.id}" cannot be under inactive parent "${parent.id}".`);
  }
  const depthOf=(site,trail=new Set())=>{
    if(site.id==='cds')return 0;
    if(trail.has(site.id))throw new Error(`Facility hierarchy contains a cycle through "${site.id}".`);
    trail.add(site.id);
    const parent=byId.get(site.parent_id);
    if(!parent)throw new Error(`Facility "${site.id}" is not connected to CDS.`);
    return depthOf(parent,trail)+1;
  };
  const ordered=[...byId.values()].map(site=>({...site,depth:depthOf(site)}))
    .sort((left,right)=>left.depth-right.depth||left.name.localeCompare(right.name)||left.id.localeCompare(right.id));
  return ordered;
}

function sqlLiteral(value){return value===null?'NULL':`'${String(value).replace(/'/g,"''")}'`;}
function renderSql(roster){
  const rows=validateRoster(roster);
  const values=rows.map(site=>`  (${sqlLiteral(site.id)}, ${sqlLiteral(site.name)}, ${sqlLiteral(site.type)}, ${sqlLiteral(site.parent_id)}, ${site.active})`).join(',\n');
  return `-- Validated KDMC facility roster. No facility rows are deleted.\nBEGIN;\nINSERT INTO public.facilities (id, name, type, parent_id, active) VALUES\n${values}\nON CONFLICT (id) DO UPDATE SET\n  name=EXCLUDED.name,\n  type=EXCLUDED.type,\n  parent_id=EXCLUDED.parent_id,\n  active=EXCLUDED.active;\nCOMMIT;\n`;
}

function prepareFromFile(inputPath){
  const text=fs.readFileSync(inputPath,'utf8').replace(/^\uFEFF/,'');
  return renderSql(parseCsv(text));
}

function cli(args){
  const inputIndex=args.indexOf('--input');
  const outputIndex=args.indexOf('--output');
  if(inputIndex<0||!args[inputIndex+1])throw new Error('Usage: node scripts/prepare-facility-roster.js --input <roster.csv> [--output <seed.sql>]');
  const input=path.resolve(args[inputIndex+1]);
  const sql=prepareFromFile(input);
  if(outputIndex>=0){
    if(!args[outputIndex+1])throw new Error('Provide a path after --output.');
    const output=path.resolve(args[outputIndex+1]);
    if(output===input)throw new Error('Output must not overwrite the source roster.');
    fs.writeFileSync(output,sql,{encoding:'utf8',flag:'wx'});
    process.stderr.write(`Validated ${parseCsv(fs.readFileSync(input,'utf8').replace(/^\uFEFF/,'' )).length} facilities; wrote ${output}.\n`);
  }else process.stdout.write(sql);
}

if(require.main===module){
  try{cli(process.argv.slice(2));}
  catch(error){process.stderr.write(`${error.message}\n`);process.exitCode=1;}
}

module.exports={parseCsv,validateRoster,renderSql,prepareFromFile};
