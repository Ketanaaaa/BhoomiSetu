// Document upload / version history

async function loadDocuments(id){
  const list = document.getElementById('documentList');
  if(!list) return;
  try{
    const documents = await apiGet(`/proposals/${id}/documents`);
    list.innerHTML = documents.length ? documents.map(doc => `
      <div class="doc-row" data-name="${escapeHtml(doc.original_name)}">
        <div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line);align-items:center;">
          <span>${escapeHtml(doc.original_name)} <small>(${(doc.size / 1024).toFixed(1)} KB)</small>${doc.version > 1 ? ` <small style="color:var(--green-l);font-weight:700;">v${doc.version}</small>` : ''}</span>
          <span style="display:flex;gap:14px;align-items:center;">
            ${doc.version > 1 ? `<button type="button" class="notif-markall" onclick="toggleDocHistory('${id}', this)">${ui("Version history")}</button>` : ''}
            <a href="/api/documents/${doc.id}/download">${ui("Download")}</a>
          </span>
        </div>
        <div class="doc-history" style="display:none;"></div>
      </div>
    `).join('') : ui("No documents uploaded yet.");
  }catch(error){
    list.textContent = error.error || ui("Could not load documents.");
  }
}

// Re-uploading a file with the same name creates a new version (see the
// server's document-versioning logic) instead of silently overwriting the
// old one. This lazily fetches and shows the full version chain for one
// document when its "Version history" link is clicked.
async function toggleDocHistory(proposalId, btn){
  const wrap = btn.closest('.doc-row');
  const histDiv = wrap.querySelector('.doc-history');
  const name = wrap.dataset.name;
  if(histDiv.style.display !== 'none'){
    histDiv.style.display = 'none';
    btn.textContent = ui("Version history");
    return;
  }
  btn.textContent = ui("Hide history");
  histDiv.style.display = 'block';
  histDiv.textContent = t('common.loading');
  try{
    const all = await apiGet(`/proposals/${proposalId}/documents?all=1`);
    const versions = all.filter(d => d.original_name === name);
    histDiv.innerHTML = versions.map(v => `
      <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0 6px 14px;font-size:12px;color:${v.is_current ? 'var(--ink)' : 'var(--muted)'};border-left:2px solid var(--line);margin-top:2px;">
        <span>v${v.version}${v.is_current ? ' (' + t('ui.current') + ')' : ''} \u2014 ${escapeHtml(v.uploaded_by)}, ${new Date(v.uploaded_at).toLocaleString(locale())}</span>
        <a href="/api/documents/${v.id}/download">${ui("Download")}</a>
      </div>
    `).join('');
  }catch(error){
    histDiv.textContent = ui('Could not load version history.');
  }
}

async function uploadDocuments(evt, id){
  evt.preventDefault();
  const input = document.getElementById('documentFiles');
  if(!input.files.length){ showToast(ui("Select at least one document.")); return false; }

  if(!navigator.onLine){
    await queueOutboxDocuments(id, input.files);
    input.value = '';
    updatePendingSyncBadge();
    showToast(ui("✓ Saved offline. These documents will upload automatically once you’re back online."));
    return false;
  }

  try{
    await apiUpload(`/proposals/${id}/documents`, input.files);
    input.value = '';
    await loadDocuments(id);
    showToast(ui("✓ Documents uploaded successfully."));
  }catch(error){
    if(error instanceof TypeError){
      await queueOutboxDocuments(id, input.files);
      input.value = '';
      updatePendingSyncBadge();
      showToast(ui("✓ Saved offline. These documents will upload automatically once you’re back online."));
      return false;
    }
    showToast('\u26A0 ' + (error.error || ui("Could not upload documents.")));
  }
  return false;
}
