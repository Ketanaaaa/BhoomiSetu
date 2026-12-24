// Offline outbox (IndexedDB) + sync

/* =====================================================================
   OFFLINE FIELD-DATA CAPTURE
   New Proposal submissions AND document uploads made with no connection
   are queued in IndexedDB and pushed to the server automatically once
   back online - the "mobile-responsive interface for field-level data
   collection" the problem statement asks for. Two object stores:
   'proposals' (pending proposal records, keyed by a temp localId) and
   'documents' (queued file uploads, keyed by an autoIncrement id and
   tagged with the proposal they belong to - which may itself still be a
   pending localId until its proposal syncs, see rekeyOutboxDocuments).
===================================================================== */
const OUTBOX_DB_NAME = 'bhoomisetu-outbox';
const OUTBOX_STORE = 'proposals';
const DOCS_STORE = 'documents';

function openOutboxDB(){
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OUTBOX_DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if(!db.objectStoreNames.contains(OUTBOX_STORE)) db.createObjectStore(OUTBOX_STORE, { keyPath: 'localId' });
      if(!db.objectStoreNames.contains(DOCS_STORE)) db.createObjectStore(DOCS_STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueOutboxProposal(payload, localId){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).put({ localId, payload, owner: currentUser ? currentUser.id : null, createdAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// The outbox lives in the browser, not in the account, so on a shared device
// it must be filtered per user: someone else's queued work is never shown
// to, or synced under the session of, whoever logs in next. Records written
// before ownership was tracked have no owner and are treated as a District
// Officer's (the only role that can create them).
function ownedByCurrentUser(rec){
  if(!currentUser) return false;
  if(rec.owner) return rec.owner === currentUser.id;
  return false; // Legacy unowned entries cannot be safely attributed.
}

async function getOutboxProposals(){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(OUTBOX_STORE, 'readonly').objectStore(OUTBOX_STORE).getAll();
    req.onsuccess = () => resolve(req.result.filter(ownedByCurrentUser));
    req.onerror = () => reject(req.error);
  });
}

async function removeOutboxProposal(localId){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OUTBOX_STORE, 'readwrite');
    tx.objectStore(OUTBOX_STORE).delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Converts a FileList into plain, structured-clone-safe records (File
// objects themselves can't be reliably reopened after a page reload, but
// their raw bytes as an ArrayBuffer store and restore fine).
async function filesToRecords(files){
  const records = [];
  for(const file of files){
    records.push({ name: file.name, type: file.type, data: await file.arrayBuffer() });
  }
  return records;
}

function recordsToFiles(records){
  return records.map(r => new File([r.data], r.name, { type: r.type }));
}

async function queueOutboxDocuments(proposalKey, files){
  if(!files || !files.length) return;
  const records = await filesToRecords(files);
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DOCS_STORE, 'readwrite');
    tx.objectStore(DOCS_STORE).add({ proposalKey, owner: currentUser ? currentUser.id : null, files: records, clientRef: 'doc-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)), createdAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllOutboxDocuments(){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(DOCS_STORE, 'readonly').objectStore(DOCS_STORE).getAll();
    req.onsuccess = () => resolve(req.result.filter(ownedByCurrentUser));
    req.onerror = () => reject(req.error);
  });
}

async function removeOutboxDocumentRecord(recordId){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DOCS_STORE, 'readwrite');
    tx.objectStore(DOCS_STORE).delete(recordId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// After a pending proposal syncs and gets its real server id, any
// documents that were queued against its temporary localId need to point
// at that real id instead, so syncOutboxDocuments() can upload them to
// the right place.
async function rekeyOutboxDocuments(oldKey, newKey){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DOCS_STORE, 'readwrite');
    const store = tx.objectStore(DOCS_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      for(const rec of req.result){
        if(rec.proposalKey === oldKey){
          rec.proposalKey = newKey;
          store.put(rec);
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function queueProposalOffline(payload, documents){
  const localId = payload.clientRef || ('local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  try{
    payload = { ...payload, clientRef: localId }; // idempotency key: retries can never create a duplicate
    await queueOutboxProposal(payload, localId);
    if(documents && documents.length) await queueOutboxDocuments(localId, documents);
  }catch(e){
    showToast(currentLang==='hi'?'ऑफ़लाइन सहेजा नहीं जा सका। ब्राउज़र में ऑफ़लाइन संग्रह उपलब्ध नहीं हो सकता।':'Could not save offline — this browser may not support offline storage.');
    return;
  }
  proposals.unshift({
    ...payload, id: localId, stage: 0, date: new Date().toISOString().slice(0, 10),
    days_in_stage: 0, at_risk: false, risk_threshold_days: 30,
    risk_score: 0, risk_level: 'Low', risk_factors: [], risk_factor_codes: [], _pending: true,
  });
  updatePendingSyncBadge();
  showToast(documents && documents.length
    ? (currentLang==='hi'?`✓ ${documents.length} दस्तावेज़ों सहित ऑफ़लाइन सहेजा गया। इंटरनेट आने पर समन्वित होगा।`:`✓ Saved offline with ${documents.length} document(s). All will sync automatically once you’re back online.`)
    : (currentLang==='hi'?'✓ ऑफ़लाइन सहेजा गया। इंटरनेट आने पर स्वतः जमा होगा।':'✓ Saved offline. Will submit automatically once you’re back online.'));
  setView('proposals');
}

// A server answer in the 4xx range (other than "log in again", "timeout" and
// "slow down") means this specific record will never be accepted as-is, so
// retrying it forever would block everything queued behind it. Network
// failures, 5xx, 401, 408 and 429 are transient: keep the record and retry.
function isPermanentRejection(err){
  return !!err && typeof err.status === 'number' && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);
}

async function putOutboxRecord(storeName, record){
  const db = await openOutboxDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let syncingOutbox = false;
async function syncOutbox(){
  if(syncingOutbox || !navigator.onLine || !currentUser) return;
  syncingOutbox = true;
  try{
    const pending = await getOutboxProposals();
    for(const item of pending){
      if(item.failed) continue; // waits for the officer: Retry or Discard in Sync issues
      try{
        const saved = await apiPost('/proposals', item.payload);
        const idx = proposals.findIndex(p => p.id === item.localId);
        if(idx !== -1) proposals[idx] = saved; else proposals.unshift(saved);
        await rekeyOutboxDocuments(item.localId, saved.id);
        await removeOutboxProposal(item.localId);
        showToast(tf('ui.syncedProposal',{title:ui(saved.title)}));
        if(view === 'proposals' || view === 'dashboard') render();
      }catch(error){
        if(isPermanentRejection(error)){
          // Park this one and keep going so it can't block the rest.
          try{ await putOutboxRecord(OUTBOX_STORE, { ...item, failed: { message: String(error.error || 'Rejected by the server'), status: error.status, at: new Date().toISOString() } }); }catch(e){ /* keep going */ }
          continue;
        }
        if(error && error.status === 401) showToast('\u26A0 ' + t('sync.loginAgain'));
        break; // transient: retry the whole batch next time
      }
    }
    await syncOutboxDocuments();
  } finally {
    syncingOutbox = false;
    updatePendingSyncBadge();
    if(view === 'sync') render();
  }
}

// Uploads every queued document batch whose proposal is now known to the
// server (i.e. not still waiting on its own proposal to sync first - see
// rekeyOutboxDocuments). Transient failures stop the pass; a permanent
// rejection (file too big, proposal gone, role not allowed) is parked.
async function syncOutboxDocuments(){
  let records;
  try{ records = await getAllOutboxDocuments(); }catch(e){ return; }
  for(const rec of records){
    if(!navigator.onLine) break;
    if(rec.failed) continue;
    if(String(rec.proposalKey).startsWith('local-')) continue; // its own proposal hasn't synced yet
    try{
      const files = recordsToFiles(rec.files);
      await apiUpload(`/proposals/${rec.proposalKey}/documents`, files, rec.clientRef); // records queued before this feature have no ref: sent without one, as before
      await removeOutboxDocumentRecord(rec.id);
      showToast(tf('ui.syncedDocs',{n:rec.files.length}));
      if(view === 'detail' && window._selectedId === rec.proposalKey) loadDocuments(rec.proposalKey);
    }catch(error){
      if(isPermanentRejection(error)){
        try{ await putOutboxRecord(DOCS_STORE, { ...rec, failed: { message: String(error.error || 'Rejected by the server'), status: error.status, at: new Date().toISOString() } }); }catch(e){ /* keep going */ }
        continue;
      }
      break;
    }
  }
}
