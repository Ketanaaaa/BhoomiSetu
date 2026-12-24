// View switching and root render()

function setView(v, data){
  view = v;
  render();
  window.scrollTo({top:0, behavior:'instant'});
  // Move keyboard / screen-reader focus to the new content (not on silent re-renders).
  const m = document.getElementById('main');
  if(m && m.style.display !== 'none') m.focus({ preventScroll: true });
}

/* =====================================================================
   RENDER: ROOT
===================================================================== */
function render(){
  // Public visitors only get the read-only Dashboard and National Map.
  if(publicMode && view !== 'dashboard' && view !== 'map' && view !== 'calculator' && view !== 'detail') view = 'dashboard';

  document.querySelectorAll('.navbtn[data-view]').forEach(b=>{
    const on = b.dataset.view === view && view !== 'new';
    b.classList.toggle('active', on);
    if(on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if(typeof _mainMap !== 'undefined' && _mainMap){ _mainMap.remove(); _mainMap=null; }
  if(typeof _pickMap !== 'undefined' && _pickMap){ _pickMap.remove(); _pickMap=null; }
  const main = document.getElementById('main');
  if(view === 'dashboard') main.innerHTML = demoBanner() + viewDashboard();
  else if(view === 'map') main.innerHTML = demoBanner() + viewMap();
  else if(view === 'calculator') main.innerHTML = viewCalculator();
  else if(view === 'proposals') main.innerHTML = viewProposals();
  else if(view === 'audit') {
    main.innerHTML = `<div class="topbar"><div><h1>${t('audit.title')}</h1><p class="sub">${t('audit.sub')}</p></div></div><div class="panel" id="auditLogPanel">${t('common.loading')}</div>`;
    loadAudit();
  }
  else if(view === 'sync'){ main.innerHTML = `<div class="panel">${t('common.loading')}</div>`; viewSyncHtml().then(h => { if(view === 'sync') document.getElementById('main').innerHTML = h; }); }
  else if(view === 'import') main.innerHTML = (role === 'admin' && !publicMode) ? viewImport() : viewDashboard();
  else if(view === 'new') main.innerHTML = viewNewProposal();
  else if(view === 'detail') main.innerHTML = viewDetail(window._selectedId);
  else if(view === 'reports') {
    main.innerHTML = `<div class="topbar"><div><h1>${t('reports.title')}</h1><p class="sub">${ui("National totals and state/purpose/stage breakdowns for decision-makers.")}</p></div></div><div class="panel" id="reportPanel">${ui("Loading report…")}</div>`;
    loadReport();
  }
  else if(view === 'precedents') {
    main.innerHTML = viewPrecedents();
    loadPrecedents();
  }

  attachHandlers();
  if(view === 'map') initLeafletMap();
  if(view === 'calculator') attachCalculatorHandlers();
  if(view === 'new') initPickMap();
  if(view === 'detail'){
    const selected = proposals.find(x=>x.id===window._selectedId);
    if(selected && !selected._pending){
      loadDocuments(window._selectedId);
      loadObjections(window._selectedId);
      if(!publicMode) loadRelatedPrecedents(window._selectedId);
      loadAiPanel(window._selectedId);
    }
  }
}

function goToProposal(id){
  window._selectedId = id;
  setView('detail');
}
