const fs = require('node:fs');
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
