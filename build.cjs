const fs=require('node:fs');
const path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const html=read('shell.html').replace('/* CORE */',()=>read('core.js')).replace('/* INTERFACE */',()=>read('interface.js'));
if(!process.env.VERCEL){
  const output=path.resolve(process.env.DEMO_OUTPUT_DIR||path.join(__dirname,'dist'),'KDMC_Store_Management_Demo.html');
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,html,'utf8');
}
const publicDir=path.join(__dirname,'public');
fs.mkdirSync(publicDir,{recursive:true});
fs.writeFileSync(path.join(publicDir,'index.html'),html,'utf8');
console.log(path.join(publicDir,'index.html'));
