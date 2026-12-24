// New proposal page

/* =====================================================================
   NEW PROPOSAL FORM
===================================================================== */
function viewNewProposal(){
  const html = `
    <div class="topbar">
      <div>
        <h1>${t('np.title')}</h1>
        <p class="sub">${ui("Register a new land-acquisition case. It enters the workflow at \"Proposal Submitted\".")}</p>
      </div>
    </div>
    <div class="panel">
      <form id="newPropForm" onsubmit="return submitProposal(event)">
        <div class="form-grid">
          <div class="field full">
            <label>${t('np.projectTitle')} <span class="req">*</span></label>
            <input type="text" id="npTitle" required placeholder="${ui("e.g. NH-27 Bypass Widening")}">
          </div>
          <div class="field">
            <label>${t('np.purpose')} <span class="req">*</span></label>
            <select id="npPurpose" required>
              ${Object.keys(PURPOSE_ICON).map(k=>`<option value="${k}">${purposeName(k)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>${t('np.state')} <span class="req">*</span></label>
            <input type="text" id="npState" required placeholder="${ui("e.g. Uttar Pradesh")}">
          </div>
          <div class="field">
            <label>${t('np.district')} <span class="req">*</span></label>
            <input type="text" id="npDistrict" required placeholder="${ui("e.g. Karnal")}">
          </div>
          <div class="field">
            <label>${t('np.area')} <span class="req">*</span></label>
            <input type="number" id="npArea" required min="0.01" step="any" placeholder="${ui("e.g. 150")}">
          </div>
          <div class="field">
            <label>${t('np.families')}</label>
            <input type="number" id="npFamilies" min="0" placeholder="${ui("e.g. 80")}">
          </div>
          <div class="field">
            <label>${t('np.comp')}</label>
            <input type="number" id="npComp" min="0" step="any" placeholder="${ui("e.g. 45")}" value="${window._prefillComp != null ? window._prefillComp : ''}">
            ${window._prefillComp != null ? `<div class="helptext">${ui("Prefilled from the Compensation Calculator — adjust if needed.")}</div>` : ''}
          </div>
          <div class="field">
            <label>${t('np.acquisitionType')}</label>
            <select id="npAcquisitionType">
              <option value="Government">${t('acq.Government')}</option>
              <option value="PPP">${t('acq.PPP')}</option>
              <option value="Private Company">${t('acq.Private Company')}</option>
            </select>
            <div class="helptext">${t('np.acquisitionTypeHint')}</div>
          </div>
          <div class="field">
            <label>${t('np.parcelId')}</label>
            <input type="text" id="npParcelId" maxlength="60" autocomplete="off">
          </div>
          <div class="field">
            <label>${t('np.surveyNumber')}</label>
            <input type="text" id="npSurveyNumber" maxlength="60" autocomplete="off">
          </div>
          <div class="field">
            <label>${t('np.tehsil')}</label>
            <input type="text" id="npTehsil" maxlength="80" autocomplete="off">
            <div class="helptext">${t('np.landRecordHint')}</div>
          </div>
          <div class="field full">
            <label>${t('np.location')} <span class="req">*</span></label>
            <div class="helptext" style="margin-bottom:6px;">${ui("Click on the map to drop a pin for the project site.")}</div>
            <div class="geomap" id="pickMap"></div>
            <p class="helptext">${t('ui.manualCoords')}</p>
            <div class="form-grid">
              <div class="field"><label for="npLat">${t('ui.lat')}</label><input id="npLat" type="number" min="-90" max="90" step="any" required></div>
              <div class="field"><label for="npLng">${t('ui.lng')}</label><input id="npLng" type="number" min="-180" max="180" step="any" required></div>
            </div>
            <div class="helptext" id="pickCoords" style="margin-top:6px;">${ui("No location selected yet.")}</div>
          </div>
          <div class="field full">
            <label>${t('np.documents')}</label>
            <input type="file" id="npDocuments" multiple accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
            <div class="helptext">${ui("Optional: PDF, PNG, or JPG files up to 10 MB each.")}</div>
          </div>
        </div>
        <button type="submit" class="btn btn-primary">${t('np.submitBtn')}</button>
        <button type="button" class="btn btn-ghost" onclick="setView('dashboard')">${t('np.cancelBtn')}</button>
      </form>
    </div>
  `;
  window._prefillComp = null;
  return html;
}

// Tracks the live picker map instance for the same reason as _mainMap above.
let _pickMap = null;
let _pickMarker = null;

function initPickMap(){
  pendingLatLng = null;
  _pickMarker = null;
  const el = document.getElementById('pickMap');
  if(!el) return;
  if(typeof L === 'undefined'){ el.style.height='auto'; el.textContent=t('ui.mapUnavailable'); return; }
  if(_pickMap){ _pickMap.remove(); _pickMap = null; }

  const map = L.map(el,{zoomControl:false}).setView([22.5, 79], 4);
  L.control.zoom({zoomInTitle:currentLang==='hi'?'ज़ूम बढ़ाएँ':'Zoom in',zoomOutTitle:currentLang==='hi'?'ज़ूम घटाएँ':'Zoom out'}).addTo(map);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  map.on('click', (e)=>{
    pendingLatLng = { lat: e.latlng.lat, lng: e.latlng.lng };
    if(_pickMarker) map.removeLayer(_pickMarker);
    _pickMarker = L.marker(e.latlng).addTo(map);
    document.getElementById('npLat').value=e.latlng.lat.toFixed(6);
    document.getElementById('npLng').value=e.latlng.lng.toFixed(6);
    document.getElementById('pickCoords').textContent=tf('ui.selected',{coords:e.latlng.lat.toFixed(3)+', '+e.latlng.lng.toFixed(3)});
  });

  _pickMap = map;
}

async function submitProposal(evt){
  evt.preventDefault();
  const lat=document.getElementById('npLat').value, lng=document.getElementById('npLng').value;
  pendingLatLng=lat!==''&&lng!==''&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng)) ? {lat:Number(lat),lng:Number(lng)} : null;
  if(!pendingLatLng){
    showToast(ui("Please click the map to set a location."));
    return false;
  }
  const form = evt.target;
  const submitBtn = form.querySelector('button[type="submit"]');
  const originalLabel = submitBtn ? submitBtn.textContent : '';
  if(submitBtn){ submitBtn.disabled = true; submitBtn.textContent = ui("Submitting…"); }

  const payload = {
    clientRef: 'local-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2)),
    title: document.getElementById('npTitle').value.trim(),
    purpose: document.getElementById('npPurpose').value,
    state: document.getElementById('npState').value.trim(),
    district: document.getElementById('npDistrict').value.trim(),
    area: parseFloat(document.getElementById('npArea').value) || 0,
    families: parseInt(document.getElementById('npFamilies').value) || 0,
    comp: parseFloat(document.getElementById('npComp').value) || 0,
    acquisitionType: document.getElementById('npAcquisitionType').value,
    parcelId: document.getElementById('npParcelId').value.trim(),
    surveyNumber: document.getElementById('npSurveyNumber').value.trim(),
    tehsil: document.getElementById('npTehsil').value.trim(),
    lat: pendingLatLng.lat, lng: pendingLatLng.lng,
  };
  const documents = document.getElementById('npDocuments').files;

  // Offline field capture: with no connection at all, don't even attempt
  // the request - queue it immediately instead of waiting on a timeout.
  if(!navigator.onLine){
    await queueProposalOffline(payload, documents);
    if(submitBtn){submitBtn.disabled=false;submitBtn.textContent=originalLabel;}
    return false;
  }

  try{
    const p = await apiPost('/proposals', payload);
    proposals = [p,...proposals.filter(x=>x.id!==p.id)];
    if(documents.length) {
      try { await apiUpload(`/proposals/${p.id}/documents`, documents); }
      catch(error){
        if(error instanceof TypeError) await queueOutboxDocuments(p.id, documents).catch(()=>{});
        showToast(currentLang==='hi'?'प्रस्ताव जमा हुआ, लेकिन दस्तावेज़ अपलोड नहीं हुए। विवरण से पुनः प्रयास करें।':'Proposal saved, but documents could not be uploaded. Retry from the detail page.');
        window._selectedId=p.id; setView('detail'); return false;
      }
    }
    window._selectedId = p.id;
    showToast(ui("✓ Proposal submitted successfully."));
    setView('detail');
  }catch(e){
    // fetch() throws a bare TypeError (not a parsed {error:...} body) when
    // the request never reached the server at all - treat that the same
    // as being offline, rather than showing it as a validation error.
    if(e instanceof TypeError){
      await queueProposalOffline(payload, documents);
      return false;
    }
    showToast('\u26A0 ' + (e.error || ui("Could not submit proposal. Please try again.")));
    if(submitBtn){ submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
  }
  return false;
}
