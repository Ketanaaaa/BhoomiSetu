// Backend API client (fetch wrappers)

/* =====================================================================
   BACKEND API LAYER
   All data now lives server-side in a SQLite database (see server.js).
   These helpers wrap fetch() so the rest of the app can stay simple.
===================================================================== */
const API_BASE = '/api';

async function apiGet(path){
  const res = await fetch(API_BASE + path);
  if(!res.ok){
    const err = await res.json().catch(()=>({error:'Request failed'}));
    throw {...err,error:ui(err.error)};
  }
  return res.json();
}
async function apiPost(path, body){
  const res = await fetch(API_BASE + path, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw Object.assign({}, data, { error:ui(data.error), status: res.status });
  return data;
}
async function apiPatch(path, body){
  const res = await fetch(API_BASE + path, {
    method:'PATCH',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw {...data,error:ui(data.error),status:res.status};
  return data;
}
async function apiUpload(path, files, clientRef){
  const form = new FormData();
  for(const file of files) form.append('documents', file);
  const res = await fetch(API_BASE + path, {method:'POST', body:form, headers: clientRef ? { 'X-Client-Ref': clientRef } : undefined});
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw Object.assign({}, data, { error:ui(data.error), status: res.status });
  return data;
}
