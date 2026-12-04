const fs=require('node:fs');
const path=require('node:path');
const esbuild=require('esbuild');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const authBundle=esbuild.buildSync({entryPoints:[path.join(__dirname,'auth.js')],bundle:true,format:'iife',platform:'browser',minify:true,legalComments:'none',write:false}).outputFiles[0].text.trim().replace(/[ \t]+$/gm,'');
const authConfig=JSON.stringify({url:process.env.KDMC_SUPABASE_URL||'',anonKey:process.env.KDMC_SUPABASE_ANON_KEY||'',required:Boolean(process.env.VERCEL)||process.env.KDMC_AUTH_REQUIRED==='true'}).replace(/</g,'\\u003c');
const html=read('shell.html').replace('/* AUTH CONFIG */',()=>`window.KDMC_AUTH_CONFIG=window.KDMC_AUTH_CONFIG||${authConfig};`).replace('/* AUTH CLIENT */',()=>authBundle).replace('/* CORE */',()=>read('core.js')).replace('/* INTERFACE */',()=>read('interface.js'));
if(!process.env.VERCEL){
  const output=path.resolve(process.env.DEMO_OUTPUT_DIR||path.join(__dirname,'dist'),'KDMC_Store_Management_Demo.html');
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,html,'utf8');
}
const publicDir=path.join(__dirname,'public');
fs.mkdirSync(publicDir,{recursive:true});
fs.writeFileSync(path.join(publicDir,'index.html'),html,'utf8');
console.log(path.join(publicDir,'index.html'));
