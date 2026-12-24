const {stopTestServer}=require('./support/cleanup.cjs');
// DOM integration smoke test: runs the shipped HTML and all classic JS scripts
// against the real local backend. Leaflet/CDN, layout and PWA are browser tests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.join(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<80;i++){if(await fn())return;await sleep(50)}throw new Error('Timed out waiting for UI');}
test('Hindi and English navigation, real OTP form, district dashboard and proposal detail',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bhoomi-dom-')),port=5800+Math.floor(Math.random()*300),base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,[path.join(root,'backend/server.js')],{env:{...process.env,DATA_DIR:dir,PORT:port,NODE_ENV:'development',OTP_DEV_CONSOLE:'true',RESEND_API_KEY:'',EMAIL_FROM:'',SMTP_HOST:''}});
 let output='';child.stdout.on('data',x=>output+=x);
 let dom;
 try{
  await until(async()=>{try{return (await fetch(base+'/api/health')).ok}catch{return false}});
  dom=new JSDOM(fs.readFileSync(path.join(root,'frontend/index.html'),'utf8'),{url:base,runScripts:'outside-only'});
  const w=dom.window,d=w.document;w.scrollTo=()=>{};let cookie='';
  w.fetch=async(url,opts={})=>{const r=await fetch(new URL(url,base),{...opts,headers:{...opts.headers,...(cookie?{cookie}:{})}});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r};
  const scripts=[...d.querySelectorAll('script[src]')].filter(s=>s.getAttribute('src').startsWith('/')&&s.type!=='module'&&!s.getAttribute('src').startsWith('/vendor/'));
  w.eval(scripts.map(s=>fs.readFileSync(path.join(root,'frontend',s.getAttribute('src')),'utf8')).join('\n;\n')+'\nwindow.testApi={setLang,setView,boot,apiPost,goToProposal,checkAuth};');
  await until(()=>d.getElementById('loginScreen').style.display==='flex');
  w.testApi.setLang('hi');assert.equal(d.documentElement.lang,'hi');assert.match(d.querySelector('#loginForm button[type=submit]').textContent,/साइन|प्रवेश/);
  d.getElementById('showRegisterBtn').click();
  for(const [id,value] of Object.entries({regName:'Test User',regEmail:'ui@example.test',regPhone:'9876543210',regUser:'ui_user',regPass:'Password123!',regConfirmPass:'Password123!'}))d.getElementById(id).value=value;
  d.getElementById('registerForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>d.getElementById('otpForm').style.display!=='none'&&output.includes('[LOCAL OTP]'));
  const code=output.match(/\[LOCAL OTP\] ui@example\.test (\d{6})/)[1];
  d.getElementById('otpCode').value=code;d.getElementById('otpForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>d.getElementById('loginSuccess').textContent.includes('सत्यापित'));
  await w.testApi.apiPost('/auth/login',{username:'district_officer',password:'ChangeMe123!'});await w.testApi.checkAuth();await w.testApi.boot();
  for(const [v,needle] of [['dashboard','राष्ट्रीय'],['map','मानचित्र'],['calculator','मुआवज़ा'],['proposals','प्रस्ताव'],['audit','ऑडिट'],['reports','रिपोर्ट'],['precedents','पूर्व'],['new','प्रस्ताव']]){
   w.testApi.setView(v);await sleep(100);assert.ok(d.querySelector('#main').textContent.includes(needle),v);
  }
  w.testApi.goToProposal('p12');await sleep(200);
  assert.match(d.querySelector('#main').textContent,/मामले का विवरण/);assert.match(d.querySelector('#main').textContent,/सार्वजनिक-निजी/);
  w.testApi.setLang('en');assert.match(d.querySelector('#main').textContent,/Case details/);
 }finally{dom?.window.close();await stopTestServer(child,dir);}
});
