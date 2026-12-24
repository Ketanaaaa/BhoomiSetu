// National map page (Leaflet)

/* =====================================================================
   MAP (Leaflet.js + OpenStreetMap tiles - real GIS mapping)
===================================================================== */
function viewMap(){
  return `
    <div class="topbar">
      <div>
        <h1>${t('nav.map')}</h1>
        <p class="sub">${ui("Every parcel, geo-tagged and colour-coded by stage. Cases outlined in red are flagged at risk. Click a marker for details.")}</p>
      </div>
    </div>
    <div id="mapWrap">
      <div class="geomap" id="geoMap"></div>
      <div class="legend">
        ${STAGES.map((s,i)=>`<div class="legend-row"><span class="legend-dot" style="background:${s.color}"></span>${stageName(i)}</div>`).join('')}
        <div class="legend-row"><span class="legend-dot" style="background:#fff;border:2px solid #C1272D;"></span>${ui("At risk")}</div>
      </div>
      <div class="map-detail-card" id="mapDetailCard"></div>
    </div>
  `;
}

// Tracks the live Leaflet map instance so we can tear it down cleanly the
// next time this view is rendered (render() replaces #geoMap's parent via
// innerHTML, so the old map's DOM is discarded - .remove() releases its
// tile-layer listeners rather than leaking them).
let _mainMap = null;

function initLeafletMap(){
  const el = document.getElementById('geoMap');
  if(!el) return;
  if(typeof L === 'undefined'){
    el.innerHTML='<div class="empty-hint">'+t('ui.mapUnavailable')+'</div>'+proposals.map(p=>`<button class="btn btn-ghost btn-sm" onclick="showMapDetail('${p.id}')">${escapeHtml(ui(p.title))}</button>`).join('');
    return;
  }
  if(_mainMap){ _mainMap.remove(); _mainMap = null; }

  const map = L.map(el, { scrollWheelZoom: true, preferCanvas: true, zoomControl:false }).setView([22.5, 79], 5);
  L.control.zoom({zoomInTitle:currentLang==='hi'?'ज़ूम बढ़ाएँ':'Zoom in',zoomOutTitle:currentLang==='hi'?'ज़ूम घटाएँ':'Zoom out'}).addTo(map);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  proposals.forEach(p=>{
    const marker = L.circleMarker([p.lat, p.lng], {
      radius: 9,
      color: p.at_risk ? '#C1272D' : '#ffffff',
      weight: p.at_risk ? 3 : 2,
      fillColor: stageColor(p.stage),
      fillOpacity: 0.9,
    }).addTo(map);
    marker.bindTooltip(escapeHtml(ui(p.title)), { direction: 'top', offset: [0, -8] });
    marker.on('click', ()=> showMapDetail(p.id));
  });

  _mainMap = map;
}

function showMapDetail(id){
  const p = proposals.find(x=>x.id===id);
  const card = document.getElementById('mapDetailCard');
  card.innerHTML = `
    <button class="close" aria-label="${ui("Close")}" onclick="document.getElementById('mapDetailCard').classList.remove('show')">\u2715</button>
    <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px;">${purposeName(p.purpose)}</div>
    <div style="font-weight:700;font-size:15px;margin-bottom:6px;">${escapeHtml(ui(p.title))}</div>
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">${escapeHtml(ui(p.district))}, ${escapeHtml(ui(p.state))}</div>
    <span class="badge" style="background:${stageColor(p.stage)}22;color:${stageColor(p.stage)};">${stageName(p.stage)}</span>
    ${p.at_risk ? `<span class="badge risk-badge">\u26A0 ${ui("At risk")} \u00B7 ${p.days_in_stage} ${t("ui.days")}</span>` : ''}
    <div style="display:flex;gap:14px;margin-top:12px;font-size:12.5px;">
      <div><strong>${fmtHa(p.area)}</strong><br><span style="color:var(--muted)">${ui("Area")}</span></div>
      <div><strong>${fmtCr(p.comp)}</strong><br><span style="color:var(--muted)">${ui("Compensation")}</span></div>
    </div>
    ${`<button class="btn btn-primary btn-sm" style="margin-top:14px;width:100%;justify-content:center;" onclick="window._selectedId='${p.id}';setView('detail')">${ui("View Full Timeline")}</button>`}
  `;
  card.classList.add('show');
}
