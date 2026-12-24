// Government data import page (admin)

/* =====================================================================
   GOVERNMENT DATA IMPORT (admin only) - always previews first; a real
   import needs the separate Import button after a clean preview.
===================================================================== */
window._imp = { format: 'csv', content: '', fileName: '', previewed: false, busy: false };

function viewImport(){
  return `
    <div class="topbar"><div><h1>${t('imp.title')}</h1><p class="sub">${t('imp.sub')}</p></div></div>
    <div class="panel">
      <div class="field full">
        <label for="impFile">${t('imp.file')}</label>
        <input type="file" id="impFile" accept=".csv,.geojson,.json,text/csv,application/geo+json,application/json" onchange="impPickFile(this)">
        <div class="helptext" id="impFileInfo">${t('imp.noFile')}</div>
      </div>
      <div class="field full">
        <label for="impNote">${t('imp.source')}</label>
        <input type="text" id="impNote" maxlength="200" placeholder="${escapeHtml(t('imp.sourcePh'))}">
      </div>
      <p class="hint">${t('imp.cols')}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-ghost" id="impPreviewBtn" onclick="runImportUi(true)" disabled>${t('imp.preview')}</button>
        <button type="button" class="btn btn-primary" id="impRunBtn" onclick="runImportUi(false)" disabled>${t('imp.run')}</button>
      </div>
      <div id="impResult" aria-live="polite" style="margin-top:16px;"></div>
    </div>`;
}

function impPickFile(input){
  const f = input.files && input.files[0];
  const info = document.getElementById('impFileInfo');
  const imp = window._imp;
  imp.previewed = false; imp.content = ''; imp.fileName = '';
  document.getElementById('impRunBtn').disabled = true;
  document.getElementById('impPreviewBtn').disabled = true;
  document.getElementById('impResult').innerHTML = '';
  if(!f){ info.textContent = t('imp.noFile'); return; }
  if(f.size > 900*1024){ info.textContent = t('imp.tooBig'); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    imp.content = String(reader.result || '');
    imp.fileName = f.name;
    imp.format = /\.(geojson|json)$/i.test(f.name) ? 'geojson' : 'csv';
    info.textContent = `${f.name} \u00B7 ${imp.format.toUpperCase()} \u00B7 ${(f.size/1024).toFixed(1)} KB`;
    document.getElementById('impPreviewBtn').disabled = false;
  };
  reader.onerror = () => { info.textContent = t('imp.readFail'); };
  reader.readAsText(f);
}

async function runImportUi(dryRun){
  const imp = window._imp;
  if(imp.busy || !imp.content) return;
  if(!dryRun && !imp.previewed) return;
  imp.busy = true;
  const out = document.getElementById('impResult');
  out.textContent = t('common.loading');
  try{
    const note = document.getElementById('impNote').value.trim();
    const r = await apiPost('/admin/import', { format: imp.format, content: imp.content, sourceNote: note, dryRun });
    const rows = (list, fmt) => list.slice(0, 50).map(fmt).join('');
    out.innerHTML = `
      <div class="detail-grid">
        <div class="detail-stat"><div class="l">${t('imp.total')}</div><div class="v">${r.total_rows}</div></div>
        <div class="detail-stat"><div class="l">${t('imp.valid')}</div><div class="v">${r.valid_rows}</div></div>
        <div class="detail-stat"><div class="l">${t('imp.rejected')}</div><div class="v">${r.rejected.length}</div></div>
        <div class="detail-stat"><div class="l">${t('imp.dupes')}</div><div class="v">${r.duplicates.length}</div></div>
      </div>
      ${r.dry_run ? `<div class="empty-hint">${t('imp.previewOnly')}</div>` : `<div class="empty-hint">\u2713 ${t('imp.done')}: ${r.inserted}</div>`}
      ${r.approximate_positions ? `<div class="helptext">${t('imp.approx')}: ${r.approximate_positions}</div>` : ''}
      ${r.rejected.length ? `<h3 style="margin-top:14px;">${t('imp.rejected')}</h3>${rows(r.rejected, x => `<div class="ai-row"><span>#${x.row}</span><span style="flex:1;margin-left:12px;">${escapeHtml(ui(x.errors.join('; ')))}</span></div>`)}${r.rejected.length > 50 ? `<div class="helptext">${t('imp.first50')}</div>` : ''}` : ''}
      ${r.duplicates.length ? `<h3 style="margin-top:14px;">${t('imp.dupes')}</h3>${rows(r.duplicates, x => `<div class="ai-row"><span>#${x.row}</span><span style="flex:1;margin-left:12px;">${escapeHtml(x.parcel_id)}</span></div>`)}` : ''}`;
    if(dryRun){
      imp.previewed = r.valid_rows > 0;
      document.getElementById('impRunBtn').disabled = !imp.previewed;
    } else {
      imp.previewed = false;
      document.getElementById('impRunBtn').disabled = true;
      proposals = await apiGet('/proposals');
    }
  }catch(error){
    out.innerHTML = `<div class="empty-hint">${escapeHtml(ui(error.error || t('imp.failed')))}</div>`;
  }
  imp.busy = false;
}
