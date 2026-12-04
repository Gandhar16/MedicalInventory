const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const html=fs.readFileSync(path.resolve(__dirname,'../public/index.html'));
const user={id:'auth-hwc-a',aud:'authenticated',role:'authenticated',email:'hwca@example.gov',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email',providers:['email']},user_metadata:{}};
const profile={user_id:user.id,email:user.email,display_name:'HWC A Counter',role:'counter',facility_id:'a',active:true,
  facility:{id:'a',name:'HWC A',type:'HWC',parent_id:'x'},scope:[{id:'a',name:'HWC A',type:'HWC',parent_id:'x'}],can_manage_accounts:false};
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'apikey,authorization,content-type,x-client-info','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};

describe('authenticated sign-in integration',()=>{
  it('rejects a bad password, loads the assigned profile after sign-in, scopes the workspace, and signs out',async()=>{
    const server=http.createServer((req,res)=>{
      res.setHeader('Cache-Control','no-store');
      if(req.url==='/api/me'){
        if(req.headers.authorization!=='Bearer access-test-token'){res.writeHead(401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Sign in'}));}
        res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(profile));
      }
      if(req.url==='/api/accounts'){res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Not allowed'}));}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin=`http://127.0.0.1:${server.address().port}`;
    const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
    try{
      const context=await browser.newContext();
      await context.addInitScript(()=>{window.KDMC_AUTH_CONFIG={url:'https://auth-test.supabase.co',anonKey:'public-test-key',required:true};});
      const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.route('https://auth-test.supabase.co/**',async route=>{
        const request=route.request(),url=new URL(request.url());
        if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors,body:''});
        if(url.pathname.endsWith('/token')){
          const body=request.postDataJSON();
          if(body.email!==user.email||body.password!=='correct-horse-battery-staple')return route.fulfill({status:400,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({code:'invalid_credentials',msg:'Invalid login credentials'})});
          const session={access_token:'access-test-token',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,refresh_token:'refresh-test-token',user};
          return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(session)});
        }
        if(url.pathname.endsWith('/user'))return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(user)});
        return route.fulfill({status:404,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({message:'not found'})});
      });
      await page.goto(origin);
      assert.equal(await page.locator('.auth-brand strong').innerText(),'KDMC Store Management');
      assert.equal(await page.locator('.auth-brand small').evaluate(element=>getComputedStyle(element).display),'block');
      await page.getByLabel('Work email').fill(user.email);
      await page.getByLabel('Password',{exact:true}).fill('wrong-password');
      await page.getByRole('button',{name:'Sign in'}).click();
      await page.getByText('Email or password was not accepted.').waitFor();
      assert.equal(await page.locator('#auth-gate').isVisible(),true);

      await page.getByLabel('Password',{exact:true}).fill('correct-horse-battery-staple');
      await page.getByRole('button',{name:'Sign in'}).click();
      await page.getByText('HWC A Counter · HWC A').waitFor();
      assert.equal(await page.locator('#auth-gate').isVisible(),false);
      assert.equal(await page.locator('.role-switch').isVisible(),false);
      await page.locator('#nav button[data-page="hierarchy"]').click();
      const tree=await page.locator('.facility-tree').innerText();
      assert.match(tree,/HWC A/);assert.doesNotMatch(tree,/UPHC X|HWC B/);
      assert.deepEqual(errors,[]);
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.getByRole('heading',{name:'Sign in to your workspace'}).waitFor();
    }finally{
      await browser.close();
      await new Promise(resolve=>server.close(resolve));
    }
  });

  it('activates an invited account only after a matching 12-character password is set',async()=>{
    let savedPassword='';
    const server=http.createServer((req,res)=>{
      res.setHeader('Cache-Control','no-store');
      if(req.url==='/api/me'){
        if(req.headers.authorization!=='Bearer invitation-access-token'){res.writeHead(401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Sign in'}));}
        res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(profile));
      }
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin=`http://127.0.0.1:${server.address().port}`;
    const browser=await chromium.launch({headless:true,args:['--disable-background-networking']});
    try{
      const context=await browser.newContext();
      await context.addInitScript(()=>{window.KDMC_AUTH_CONFIG={url:'https://auth-test.supabase.co',anonKey:'public-test-key',required:true};});
      const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.route('https://auth-test.supabase.co/**',async route=>{
        const request=route.request(),url=new URL(request.url());
        if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:cors,body:''});
        if(url.pathname.endsWith('/user')&&request.method()==='PUT'){
          savedPassword=request.postDataJSON().password;
          return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(user)});
        }
        if(url.pathname.endsWith('/user'))return route.fulfill({status:200,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(user)});
        return route.fulfill({status:404,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify({message:'not found'})});
      });
      const invitation=`${origin}/#access_token=invitation-access-token&refresh_token=invitation-refresh-token&type=invite&expires_in=3600&token_type=bearer`;
      await page.goto(invitation);
      await page.locator('#password-update-form').waitFor({state:'visible'});
      assert.equal(await page.locator('#auth-form').isVisible(),false);
      const password=page.getByLabel('New password',{exact:true}),confirm=page.getByLabel('Confirm new password',{exact:true});
      await password.fill('TooShort1');await confirm.fill('TooShort1');
      assert.equal(await password.evaluate(element=>element.validity.tooShort),true);
      await password.fill('FirstPassword12');await confirm.fill('DifferentPass12');
      await page.getByRole('button',{name:'Set password'}).click();
      await page.getByText('The passwords do not match.').waitFor();
      assert.equal(savedPassword,'');
      await password.fill('SecurePassword123!');await confirm.fill('SecurePassword123!');
      await page.getByRole('button',{name:'Set password'}).click();
      await page.getByText('HWC A Counter · HWC A').waitFor();
      assert.equal(savedPassword,'SecurePassword123!');
      assert.equal(await page.locator('#auth-gate').isVisible(),false);
      assert.deepEqual(errors,[]);
    }finally{
      await browser.close();
      await new Promise(resolve=>server.close(resolve));
    }
  });
});
