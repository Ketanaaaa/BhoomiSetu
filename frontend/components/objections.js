// Public objections

async function loadObjections(id){
  const list = document.getElementById('objectionsList');
  if(!list) return;
  try{
    const objections = await apiGet(`/proposals/${id}/objections`);
    if(view !== 'detail') return;
    const statusColor = { Pending:'#C1272D', Reviewed:'#D98A3D', Resolved:'#2D6A4F' };
    list.innerHTML = objections.length ? objections.map(o => `
      <div style="padding:12px 0;border-bottom:1px solid var(--line);">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:start;">
          <strong>${escapeHtml(ui(o.name))}</strong>
          <span class="badge" style="background:${statusColor[o.status]}22;color:${statusColor[o.status]};flex-shrink:0;">${t('objstatus.' + o.status)}</span>
        </div>
        <div style="font-size:12.5px;color:var(--ink);margin-top:4px;">${escapeHtml(o.message)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:4px;">${new Date(o.filed_at).toLocaleString(locale())}${o.contact ? ' \u00B7 ' + escapeHtml(o.contact) : ''}</div>
        ${o.officer_response ? `<div style="margin-top:8px;padding:8px 10px;background:var(--green-pale);border-radius:6px;font-size:12px;"><strong>${t('obj.response')}:</strong> ${escapeHtml(o.officer_response)}</div>` : ''}
        ${(role==='district'||role==='ministry') && !publicMode ? `
          <div style="margin-top:8px;display:flex;gap:14px;">
            ${o.status!=='Reviewed' ? `<button type="button" class="notif-markall" onclick="respondObjection(${o.id}, '${id}', 'Reviewed')">${t('obj.markReviewed')}</button>` : ''}
            ${o.status!=='Resolved' ? `<button type="button" class="notif-markall" onclick="respondObjection(${o.id}, '${id}', 'Resolved')">${t('obj.markResolved')}</button>` : ''}
          </div>
        ` : ''}
      </div>
    `).join('') : `<div class="empty-hint">${t('obj.none')}</div>`;
  }catch(error){
    list.innerHTML = `<div class="empty-hint">${escapeHtml(ui(error.error || ui("Could not load objections.")))}</div>`;
  }
}

async function fileObjection(evt, id){
  evt.preventDefault();
  const name = document.getElementById('objName').value.trim();
  const contact = document.getElementById('objContact').value.trim();
  const message = document.getElementById('objMessage').value.trim();
  try{
    await apiPost(`/proposals/${id}/objections`, { name, contact, message });
    document.getElementById('objectionForm').reset();
    await loadObjections(id);
    showToast(ui("✓ Objection filed successfully."));
  }catch(error){
    showToast('\u26A0 ' + (error.error || ui("Could not file objection.")));
  }
  return false;
}

async function respondObjection(objId, proposalId, status){
  try{
    await apiPatch(`/objections/${objId}`, { status });
    await loadObjections(proposalId);
    showToast(ui("✓ Objection updated."));
  }catch(error){
    showToast('\u26A0 ' + (error.error || ui("Could not update objection.")));
  }
}
