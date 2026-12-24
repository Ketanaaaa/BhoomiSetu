const {stopTestServer}=require('./support/cleanup.cjs');
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bhoomi-otp-'));
const PORT=5200+Math.floor(Math.random()*500);
let child, output='';
const payload={name:'Test Citizen',email:'citizen@example.test',phone:'9876543210',username:'otp_citizen',password:'Secret123! ',confirmPassword:'Secret123! ',lang:'hi'};
async function post(url,body){let r=await fetch('http://127.0.0.1:'+PORT+'/api/auth/'+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')};}
before(async()=>{
 child=spawn(process.execPath,[path.join(__dirname,'../backend/server.js')],{env:{...process.env,NODE_ENV:'development',DATA_DIR:dir,PORT,OTP_DEV_CONSOLE:'true',RESEND_API_KEY:'',EMAIL_FROM:'',SMTP_HOST:''}});
 child.stdout.on('data',x=>output+=x);
 child.stderr.on("data",x=>process.stderr.write(x));
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+PORT+'/api/health')).ok)return;}catch{} await new Promise(r=>setTimeout(r,100));}
 throw new Error('Server startup failed');
});
after(async()=>{await stopTestServer(child,dir);});
test('OTP registration: pending only, no secret in response, wrong code rejected, correct code consumed, login works',async()=>{
 const p=await post('register',payload); assert.equal(p.status,201);assert.ok(p.data.challenge);assert.equal(p.data.verificationLink,undefined);assert.equal(p.data.code,undefined);
 assert.equal((await post('login',{username:payload.username,password:payload.password})).status,401);
 const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));try{assert.equal(db.prepare('SELECT COUNT(*) c FROM users WHERE username=?').get(payload.username).c,0);}finally{db.close();}
 for(let i=0;i<30&&!output.includes('[LOCAL OTP]');i++) await new Promise(r=>setTimeout(r,50));
 const code=output.match(/\[LOCAL OTP\] citizen@example\.test (\d{6})/)[1];
 assert.equal((await post('verify',{challenge:p.data.challenge,code:code==='000000'?'000001':'000000'})).status,400);
 assert.equal((await post('resend-verification',{challenge:p.data.challenge})).status,429);
 assert.equal((await post('verify',{challenge:p.data.challenge,code})).status,201);
 assert.equal((await post('verify',{challenge:p.data.challenge,code})).status,400);
 const login=await post('login',{username:payload.username,password:payload.password});assert.equal(login.status,200);assert.equal(login.data.role,'citizen');assert.ok(login.cookie);
 assert.equal((await post('register',payload)).status,409);
});
test('expired code cannot create account',async()=>{
 const r=await post('register',{...payload,email:'expired@example.test',username:'expired_user'});assert.equal(r.status,201);
 const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));try{db.prepare('UPDATE pending_registrations SET expires=0 WHERE challenge=?').run(r.data.challenge);}finally{db.close();}
 assert.equal((await post('verify',{challenge:r.data.challenge,code:'123456'})).status,400);
});

test('production never uses console OTP or public demo passwords',async()=>{
 const prodDir=fs.mkdtempSync(path.join(os.tmpdir(),'bhoomi-prod-'));
 const port=6300+Math.floor(Math.random()*300);
 const child=spawn(process.execPath,[path.join(__dirname,'../backend/server.js')],{env:{...process.env,NODE_ENV:'production',PORT:port,DATA_DIR:prodDir,OTP_DEV_CONSOLE:'true',RESEND_API_KEY:'',EMAIL_FROM:'',SMTP_HOST:'',DEMO_DISTRICT_PASSWORD:'PrivateDemo123!',DEMO_MINISTRY_PASSWORD:''}});
 const call=async(url,body)=>fetch('http://127.0.0.1:'+port+'/api/auth/'+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 try{
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:'+port+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.equal((await call('register',payload)).status,503);
  assert.equal((await call('login',{username:'district_officer',password:'ChangeMe123!'})).status,401);
  assert.equal((await call('login',{username:'ministry_viewer',password:'ChangeMe123!'})).status,401);
  const r=await call('login',{username:'district_officer',password:'PrivateDemo123!'});assert.equal(r.status,200);
  assert.match(r.headers.get('set-cookie'),/; Secure/);
 }finally{await stopTestServer(child,prodDir);}
});
