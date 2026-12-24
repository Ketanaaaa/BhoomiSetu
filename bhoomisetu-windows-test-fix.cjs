const fs = require('node:fs');
const changes = {
 'tests/api.test.js': [
  ['after(() => { proc.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });', 'after(async () => { await stopTestServer(proc, dataDir); });']
 ],
 'tests/otp.test.js': [
  ['after(()=>{child?.kill();fs.rmSync(dir,{recursive:true,force:true});});', 'after(async()=>{await stopTestServer(child,dir);});'],
  ["const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));assert.equal(db.prepare('SELECT COUNT(*) c FROM users WHERE username=?').get(payload.username).c,0);", "const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));try{assert.equal(db.prepare('SELECT COUNT(*) c FROM users WHERE username=?').get(payload.username).c,0);}finally{db.close();}"],
  ["assert.equal((await post('register',payload)).status,409);db.close();", "assert.equal((await post('register',payload)).status,409);"],
  ["const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));db.prepare('UPDATE pending_registrations SET expires=0 WHERE challenge=?').run(r.data.challenge);", "const db=new DatabaseSync(path.join(dir,'bhoomisetu.db'));try{db.prepare('UPDATE pending_registrations SET expires=0 WHERE challenge=?').run(r.data.challenge);}finally{db.close();}"],
  ["assert.equal((await post('verify',{challenge:r.data.challenge,code:'123456'})).status,400);db.close();", "assert.equal((await post('verify',{challenge:r.data.challenge,code:'123456'})).status,400);"],
  ['}finally{child.kill();fs.rmSync(prodDir,{recursive:true,force:true});}', '}finally{await stopTestServer(child,prodDir);}']
 ],
 'tests/frontend.test.js': [
  ['}finally{dom?.window.close();child.kill();fs.rmSync(dir,{recursive:true,force:true});}', '}finally{dom?.window.close();await stopTestServer(child,dir);}']
 ]
};
const updated = Object.entries(changes).map(([file,pairs])=>{
 let source=fs.readFileSync(file,'utf8');
 for(const [from,to] of pairs){
  if(!source.includes(from))throw new Error('Unexpected file content: '+file);
  source=source.replace(from,to);
 }
 return [file,"const {stopTestServer}=require('./support/cleanup.cjs');\n"+source];
});
fs.mkdirSync('tests/support',{recursive:true});
fs.writeFileSync('tests/support/cleanup.cjs',`const fs = require('node:fs');
async function stopTestServer(child, dir) {
 if (child?.pid && child.exitCode === null && child.signalCode === null) {
  await new Promise((resolve,reject)=>{
   function closed(){clearTimeout(timer);resolve();}
   const timer=setTimeout(()=>{
    child.removeListener('close',closed);
    reject(new Error('Test server did not stop within 12 seconds'));
   },12000);
   child.once('close',closed);
   try{child.kill();}catch(error){clearTimeout(timer);child.removeListener('close',closed);reject(error);}
  });
 }
 fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:100});
}
module.exports={stopTestServer};
`);
for(const [file,source] of updated)fs.writeFileSync(file,source);
console.log('Windows test cleanup fix applied successfully');
