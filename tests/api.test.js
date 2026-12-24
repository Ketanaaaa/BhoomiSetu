const {stopTestServer}=require('./support/cleanup.cjs');
// Smoke + authorization tests. Run with: npm test
// Boots the real server on a temp data dir and checks the role matrix.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 4100 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bhoomisetu-test-'));
let proc;

async function call(method, url, { cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body) headers['content-type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json, headers: r.headers };
}
async function login(username) {
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: 'ChangeMe123!' }) });
  return r.headers.get('set-cookie').split(';')[0];
}

before(async () => {
  proc = spawn(process.execPath, [path.join(__dirname, '..', 'backend', 'server.js')], { env: { ...process.env, NODE_ENV:'development', PORT, DATA_DIR: dataDir, ADMIN_USERNAME:'demo_admin', ADMIN_PASSWORD:'AdminTest123!', GEMINI_API_KEY:'', DEMO_DISTRICT_PASSWORD:'', DEMO_MINISTRY_PASSWORD:'' }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch { /* not up yet */ } await new Promise(r => setTimeout(r, 150)); }
  throw new Error('server did not start');
});
after(async () => { await stopTestServer(proc, dataDir); });

test('health and public proposal list work without login', async () => {
  assert.strictEqual((await call('GET', '/api/health')).json.status, 'ok');
  const list = await call('GET', '/api/proposals');
  assert.strictEqual(list.status, 200);
  assert.ok(list.json.length > 0);
});

test('/api/proposals/export is not captured by /:id', async () => {
  const r = await call('GET', '/api/proposals/export');
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('content-type'), /csv/);
});

test('protected endpoints reject anonymous users with 401', async () => {
  for (const [m, u] of [['GET', '/api/audit'], ['GET', '/api/reports/summary'], ['GET', '/api/notifications'], ['POST', '/api/proposals'], ['POST', '/api/reset']]) {
    assert.strictEqual((await call(m, u, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${u}`);
  }
});

test('role checks: ministry is read-only, district can write', async () => {
  const ministry = await login('ministry_viewer');
  const district = await login('district_officer');
  assert.strictEqual((await call('POST', '/api/proposals/p4/advance', { cookie: ministry, body: {} })).status, 403);
  assert.strictEqual((await call('GET', '/api/audit', { cookie: ministry })).status, 200);
  assert.strictEqual((await call('POST', '/api/admin/import', { cookie: district, body: { format: 'csv', content: 'x' } })).status, 403);
  assert.strictEqual((await call('POST', '/api/proposals/p4/advance', { cookie: district, body: {} })).status, 200);
});

test('complete district proposal, validation and idempotent submission, compliance gating', async()=>{
  const cookie=await login('district_officer');
  const payload={title:'Demo test proposal',purpose:'Highway',state:'Haryana',district:'Faridabad',area:0.4,families:12,comp:1.2,lat:28.4,lng:77.3,clientRef:'test-create-123'};
  const bad=await call('POST','/api/proposals',{cookie,body:{...payload,comp:-5}});assert.equal(bad.status,400);
  const r=await call('POST','/api/proposals',{cookie,body:payload});assert.equal(r.status,201);
  assert.equal(r.json.stage,0);assert.ok(Number.isFinite(r.json.risk_score));assert.equal(r.json.sia_status,'Not Started');
  assert.equal((await call('POST','/api/proposals',{cookie,body:payload})).json.id,r.json.id);
  assert.equal((await call('POST','/api/proposals/p12/advance',{cookie,body:{}})).status,400);
  assert.equal((await call('PATCH','/api/proposals/p12/compliance',{cookie,body:{consentPercentage:75,siaStatus:'Completed'}})).status,200);
  assert.equal((await call('POST','/api/proposals/p12/advance',{cookie,body:{}})).status,200);
});
test('document versions, report, similar proposals, notifications and AI unconfigured failure', async()=>{
  const cookie=await login('district_officer');
  async function upload(ref){
    const form=new FormData();
    form.append('documents',new Blob(['%PDF-1.4\n%%EOF'],{type:'application/pdf'}),'test.pdf');
    const r=await fetch(BASE+'/api/proposals/p1/documents',{method:'POST',headers:{cookie,'X-Client-Ref':ref},body:form});
    assert.ok([200,201].includes(r.status));return r.json();
  }
  const a=await upload('test-doc-1');assert.equal(a[0].version,1);
  const retry=await upload('test-doc-1');assert.equal(retry[0].id,a[0].id);
  const b=await upload('test-doc-2');assert.equal(b[0].version,2);
  assert.equal((await call('GET','/api/proposals/p1/documents?all=1',{cookie})).json.length,2);
  assert.equal((await fetch(BASE+'/api/documents/'+a[0].id+'/download',{headers:{cookie}})).status,200);
  for(const url of ['/api/reports/summary','/api/proposals/p1/similar','/api/notifications','/api/precedents','/api/ai/overview'])assert.equal((await call('GET',url,{cookie})).status,200,url);
  assert.equal((await call('POST','/api/proposals/p1/ai-assessment',{cookie,body:{lang:'hi'}})).status,503);
});
test('admin import preview makes no changes; explicit import can then insert a valid sample',async()=>{
  const r=await call('POST','/api/auth/login',{body:{username:'demo_admin',password:'AdminTest123!'}});
  assert.equal(r.status,200);
  const cookie=r.headers.get('set-cookie').split(';')[0];
  const content='title,purpose,state,district,area,lat,lng,parcel_id\nSample import,Highway,Haryana,Faridabad,1,28.4,77.3,DEMO-001';
  const input={format:'csv',content,sourceNote:'TEST illustrative record',dryRun:true};
  const preview=await call('POST','/api/admin/import',{cookie,body:input});assert.equal(preview.status,200);assert.equal(preview.json.valid_rows,1);assert.equal(preview.json.inserted,0);
  assert.equal((await call('POST','/api/admin/import',{cookie,body:{...input,dryRun:false}})).json.inserted,1);
  assert.equal((await call('POST','/api/admin/import',{cookie,body:{...input,dryRun:false}})).json.inserted,0);
});

test('wrong password is rejected and rate limiting eventually kicks in', async () => {
  const bad = await call('POST', '/api/auth/login', { body: { username: 'district_officer', password: 'nope' } });
  assert.strictEqual(bad.status, 401);
  let last;
  for (let i = 0; i < 15; i++) last = await call('POST', '/api/auth/login', { body: { username: 'x', password: 'y' } });
  assert.strictEqual(last.status, 429);
  assert.ok(last.headers.get('retry-after'));
});

test('public objection filing works anonymously; invalid input gives 400', async () => {
  assert.strictEqual((await call('POST', '/api/proposals/p1/objections', { body: { name: '', message: '' } })).status, 400);
  assert.strictEqual((await call('POST', '/api/proposals/p1/objections', { body: { name: 'A. Farmer', message: 'Compensation too low' } })).status, 201);
});

test('frontend is served, split into modules, with revalidating cache headers', async () => {
  const html = await (await fetch(BASE + '/')).text();
  assert.ok(html.includes('/pages/dashboard.js'));
  for (const f of ['/styles/base.css', '/app/main.js', '/services/api.js', '/sw.js']) {
    const r = await fetch(BASE + f);
    assert.strictEqual(r.status, 200, f);
    assert.strictEqual(r.headers.get('cache-control'), 'no-cache', f);
  }
  assert.strictEqual((await fetch(BASE + '/..%2f..%2fetc/passwd')).status >= 400, true);
});
