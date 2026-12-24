// Precedent library page

/* =====================================================================
   PRECEDENT LIBRARY
   A searchable, tagged library of past dispute situations and how they
   were resolved - "institutional memory" officers can search directly,
   plus a rule-based (tag/keyword overlap, not ML) "related precedents"
   suggestion on a case's detail page. See findRelatedPrecedents() in
   server.js for the matching logic.
===================================================================== */
function viewPrecedents(){
  const canAdd = !publicMode && (role === 'district' || role === 'ministry');
  return `
    <div class="topbar">
      <div>
        <h1>${t('prec.title')}</h1>
        <p class="sub">${t('prec.sub')}</p>
      </div>
    </div>
    <div class="panel">
      <input type="text" id="precSearch" aria-label="${t('prec.searchPlaceholder')}" placeholder="${t('prec.searchPlaceholder')}" oninput="loadPrecedents(this.value)" style="width:100%;padding:10px 11px;border:1px solid var(--line);border-radius:7px;font-family:inherit;font-size:14px;margin-bottom:16px;">
      <div id="precedentList">${t('common.loading')}</div>
    </div>
    ${canAdd ? `
      <div class="panel">
        <h3>${t('prec.addTitle')}</h3>
        <form id="precedentForm" onsubmit="return addPrecedent(event)">
          <div class="form-grid">
            <div class="field full">
              <label>${t('prec.fieldTitle')} <span class="req">*</span></label>
              <input type="text" id="precTitle" required>
            </div>
            <div class="field full">
              <label>${t('prec.fieldTags')} <span class="req">*</span></label>
              <input type="text" id="precTags" placeholder="${t('prec.tagsHint')}" required>
            </div>
            <div class="field full">
              <label>${t('prec.fieldSituation')} <span class="req">*</span></label>
              <textarea id="precSituation" required rows="2" style="width:100%;padding:10px 11px;border:1px solid var(--line);border-radius:7px;font-family:inherit;font-size:14px;"></textarea>
            </div>
            <div class="field full">
              <label>${t('prec.fieldResolution')} <span class="req">*</span></label>
              <textarea id="precResolution" required rows="2" style="width:100%;padding:10px 11px;border:1px solid var(--line);border-radius:7px;font-family:inherit;font-size:14px;"></textarea>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-top:14px;">${t('prec.addBtn')}</button>
        </form>
      </div>
    ` : ''}
  `;
}

function precedentCard(p){
  return `
    <div style="padding:14px 0;border-bottom:1px solid var(--line);">
      <strong>${escapeHtml(ui(p.title))}</strong>
      <div style="margin:4px 0 8px;">${p.tags.split(',').map(tag => `<span class="badge" style="background:var(--green-pale);color:var(--green-l);margin-right:6px;">${escapeHtml(ui(tag.trim()))}</span>`).join('')}</div>
      <div style="font-size:12.5px;color:var(--ink);"><strong>${t('prec.situation')}:</strong> ${escapeHtml(ui(p.situation))}</div>
      <div style="font-size:12.5px;color:var(--ink);margin-top:4px;"><strong>${t('prec.resolution')}:</strong> ${escapeHtml(ui(p.resolution))}</div>
    </div>
  `;
}

async function loadPrecedents(search){
  const list = document.getElementById('precedentList');
  if(!list) return;
  try{
    const q = search !== undefined ? search : (document.getElementById('precSearch')?.value || '');
    const precedents = await apiGet(`/precedents${q ? '?search=' + encodeURIComponent(q) : ''}`);
    if(view !== 'precedents') return;
    list.innerHTML = precedents.length ? precedents.map(precedentCard).join('') : `<div class="empty-hint">${t('prec.none')}</div>`;
  }catch(error){
    list.innerHTML = `<div class="empty-hint">${escapeHtml(ui(error.error || ui("Could not load the precedent library.")))}</div>`;
  }
}

async function addPrecedent(evt){
  evt.preventDefault();
  const title = document.getElementById('precTitle').value.trim();
  const tags = document.getElementById('precTags').value.trim();
  const situation = document.getElementById('precSituation').value.trim();
  const resolution = document.getElementById('precResolution').value.trim();
  try{
    await apiPost('/precedents', { title, tags, situation, resolution });
    document.getElementById('precedentForm').reset();
    await loadPrecedents('');
    showToast(ui("✓ Precedent added to the library."));
  }catch(error){
    showToast('\u26A0 ' + (error.error || ui("Could not add precedent.")));
  }
  return false;
}
