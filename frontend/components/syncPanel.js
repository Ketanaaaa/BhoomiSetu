// Sync issues panel + pending badge

// ---- Sync issues: records the server refused. Nothing is dropped
// silently; the officer decides to retry (after fixing the cause) or discard.
async function viewSyncHtml(){
  const [props, docs] = await Promise.all([getOutboxProposals(), getAllOutboxDocuments()]);
  const failedP = props.filter(x => x.failed), failedD = docs.filter(x => x.failed);
  const waiting = props.length - failedP.length + docs.length - failedD.length;
  const row = (title, msg, kind, id) => `<div class="ai-row" style="align-items:flex-start;gap:10px;flex-wrap:wrap;">
      <div style="flex:1;min-width:200px;"><strong>${escapeHtml(title)}</strong><div class="helptext">${escapeHtml(ui(msg))}</div></div>
      <button class="btn btn-ghost btn-sm" onclick="syncRetry('${kind}', ${JSON.stringify(String(id)).replace(/"/g, '&quot;')})">${t('sync.retry')}</button>
      <button class="btn btn-ghost btn-sm" onclick="syncDiscard('${kind}', ${JSON.stringify(String(id)).replace(/"/g, '&quot;')})">${t('sync.discard')}</button>
    </div>`;
  return `<div class="topbar"><div><h1>${t('sync.title')}</h1><p class="sub">${t('sync.sub')}</p></div></div>
    <div class="panel">
      ${waiting ? `<div class="helptext">${t('sync.waiting')}: ${waiting}</div>` : ''}
      ${(failedP.length + failedD.length) ? '' : `<div class="empty-hint">${t('sync.none')}</div>`}
      ${failedP.map(x => row(x.payload.title || x.localId, x.failed.message, 'p', x.localId)).join('')}
      ${failedD.map(x => row(`${x.files.length} ${t('sync.docs')}`, x.failed.message, 'd', x.id)).join('')}
    </div>`;
}

async function syncRetry(kind, id){
  const store = kind === 'p' ? OUTBOX_STORE : DOCS_STORE;
  const list = kind === 'p' ? await getOutboxProposals() : await getAllOutboxDocuments();
  const rec = list.find(x => String(kind === 'p' ? x.localId : x.id) === id);
  if(rec){ const { failed, ...clean } = rec; await putOutboxRecord(store, clean); }
  await syncOutbox();
  await updatePendingSyncBadge();
  if(view === 'sync') render();
}

async function syncDiscard(kind, id){
  if(!confirm(t('sync.confirmDiscard'))) return;
  if(kind === 'p'){
    await removeOutboxProposal(id);
    // its queued documents can never be uploaded now
    const docs = await getAllOutboxDocuments();
    for(const d of docs) if(d.proposalKey === id) await removeOutboxDocumentRecord(d.id);
    proposals = proposals.filter(p => p.id !== id);
  } else {
    await removeOutboxDocumentRecord(Number(id));
  }
  await updatePendingSyncBadge();
  if(view === 'sync') render();
}

async function updatePendingSyncBadge(){
  const el = document.getElementById('pendingSyncBadge');
  if(!el) return;
  try{
    const [pendingProposals, pendingDocs] = await Promise.all([getOutboxProposals(), getAllOutboxDocuments()]);
    const all = [...pendingProposals, ...pendingDocs];
    const failed = all.filter(x => x.failed).length;
    const waiting = all.length - failed;
    el.style.display = all.length ? '' : 'none';
    el.style.cursor = 'pointer';
    el.setAttribute('role', 'button'); el.setAttribute('tabindex', '0');
    el.onclick = () => setView('sync');
    el.onkeydown = e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); setView('sync'); } };
    el.textContent = failed
      ? `\u26A0 ${failed} ${t('sync.needAttention')}` + (waiting ? ` \u00B7 \u23F3 ${waiting}` : '')
      : `\u23F3 ${waiting} ${ui("Pending sync")}`;
  }catch(e){ el.style.display = 'none'; }
}
