// Proposal detail page

/* =====================================================================
   DETAIL / TIMELINE
===================================================================== */

function dataSourceBadge(p){
  const src = ['demo','officer','govt_import'].includes(p.data_source) ? p.data_source : 'demo';
  const color = src === 'govt_import' ? '#2E7D32' : (src === 'officer' ? '#8A5200' : '#595959');
  return `<span class="badge" style="background:${color}22;color:${color};">${t('src.' + src)}</span>`;
}

function viewDetail(id){
  const p = proposals.find(x=>x.id===id);
  if(!p) return `<p>${ui("Not found.")} <button class="btn btn-ghost" onclick="setView('proposals')">${ui("Back")}</button></p>`;
  if(p._pending){
    return `
      <div class="topbar"><div>
        <button class="btn btn-ghost btn-sm" style="margin-bottom:10px;" onclick="setView('proposals')">${ui("← All proposals")}</button>
        <h1>${escapeHtml(ui(p.title))}</h1>
        <p class="sub">${PURPOSE_ICON[p.purpose]||''} ${escapeHtml(purposeName(p.purpose))} \u00B7 ${escapeHtml(ui(p.district))}, ${escapeHtml(ui(p.state))}</p>
      </div></div>
      <div class="panel">
        <div class="empty-hint" style="margin-bottom:0;">\u23F3 <strong>${ui("Saved offline, not yet synced.")}</strong> ${ui("This proposal was captured on this device while offline and will be submitted to the server automatically once you’re back online. Documents and the workflow timeline will be available here after it syncs.")}</div>
      </div>
    `;
  }
  const canAdvance = role === 'district' && p.stage < STAGES.length - 1;

  return `
    <div class="topbar">
      <div>
        <button class="btn btn-ghost btn-sm" style="margin-bottom:10px;" onclick="setView('proposals')">${ui("← All proposals")}</button>
        <h1>${escapeHtml(ui(p.title))}</h1>
        <p class="sub">${PURPOSE_ICON[p.purpose]||''} ${purposeName(p.purpose)} \u00B7 ${escapeHtml(ui(p.district))}, ${escapeHtml(ui(p.state))} \u00B7 ${tf('ui.submitted',{date:p.date})}</p>
      </div>
      ${canAdvance ? `<button class="btn btn-primary" onclick="advanceStage('${p.id}')">${ui("Advance to Next Stage →")}</button>` : ''}
    </div>

    ${p.at_risk ? `
      <div class="risk-note">
        \u26A0\uFE0F <strong>${ui("Flagged at risk:")}</strong> ${tf('ui.riskDetail',{stage:stageName(p.stage),n:p.days_in_stage,threshold:p.risk_threshold_days})}
      </div>
    ` : ''}

    <div class="panel">
      <h3>${ui("Predicted delay risk")}</h3>
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:10px;">
        <span class="badge" style="background:${RISK_COLORS[p.risk_level]}22;color:${RISK_COLORS[p.risk_level]};font-size:13px;padding:6px 12px;">${t('risk.' + p.risk_level)} \u00B7 ${p.risk_score}/100</span>
        <div style="flex:1;height:8px;background:#EEE;border-radius:4px;overflow:hidden;">
          <div style="height:100%;width:${p.risk_score}%;background:${RISK_COLORS[p.risk_level]};"></div>
        </div>
      </div>
      <p class="hint" style="margin-bottom:6px;">${ui("Rule-based estimate from stage duration, case scale, and project category — not a black-box model. Why:")}</p>
      <ul style="margin:0;padding-left:18px;font-size:12.5px;color:var(--ink);line-height:1.7;">
        ${riskFactorTexts(p).map(f=>`<li>${escapeHtml(f)}</li>`).join('')}
      </ul>
    </div>

    <div class="panel">
      <h3>${ui("Workflow progress")}</h3>
      <p class="hint">${ui("Current stage:")} <strong style="color:${stageColor(p.stage)}">${stageName(p.stage)}</strong></p>
      <div class="timeline">
        ${STAGES.map((s,i)=>`
          <div class="tl-step">
            <div class="tl-dot" style="background:${i<=p.stage ? stageColor(i) : '#C7D4CD'};">
              ${i < p.stage ? '\u2713' : i+1}
            </div>
            <div class="tl-label">${stageName(i)}</div>
            ${i===p.stage ? `<div class="tl-date">${ui("Current")}</div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>

    <div class="panel">
      <h3>${ui("Case details")}</h3>
      <div class="detail-grid">
        <div class="detail-stat"><div class="l">${ui("Area")}</div><div class="v">${fmtHa(p.area)}</div></div>
        <div class="detail-stat"><div class="l">${ui("Families Affected")}</div><div class="v">${fmtNum(p.families)}</div></div>
        <div class="detail-stat"><div class="l">${ui("Compensation")}</div><div class="v">${fmtCr(p.comp)}</div></div>
        <div class="detail-stat"><div class="l">${ui("Coordinates")}</div><div class="v" style="font-size:13px;">${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}</div></div>
      </div>
      <div class="detail-grid" style="margin-top:12px;">
        <div class="detail-stat"><div class="l">${t('np.parcelId')}</div><div class="v" style="font-size:13px;">${escapeHtml(p.parcel_id) || '\u2014'}</div></div>
        <div class="detail-stat"><div class="l">${t('np.surveyNumber')}</div><div class="v" style="font-size:13px;">${escapeHtml(p.survey_number) || '\u2014'}</div></div>
        <div class="detail-stat"><div class="l">${t('np.tehsil')}</div><div class="v" style="font-size:13px;">${escapeHtml(p.tehsil) || '\u2014'}</div></div>
        <div class="detail-stat"><div class="l">${t('src.label')}</div><div class="v" style="font-size:13px;">${dataSourceBadge(p)}</div></div>
      </div>
      <div class="helptext" style="margin-top:8px;">${t('src.' + (p.data_source || 'demo') + 'Hint')}${p.data_source_note ? ' ' + escapeHtml(p.data_source_note) : ''}</div>
      ${!canAdvance && role==='ministry' ? `<div class="empty-hint">${ui("Viewing as Central Ministry (read-only). Switch to District Officer in the sidebar to advance this case.")}</div>` : ''}
      ${p.stage === STAGES.length-1 ? `<div class="empty-hint">${ui("This case has reached Possession — workflow complete.")}</div>` : ''}
    </div>

    <div class="panel" id="compliancePanel">
      <h3>${t('compliance.title')}</h3>
      <p class="hint">${t('compliance.sub')}</p>
      <div class="detail-grid">
        <div class="detail-stat"><div class="l">${t('compliance.acquisitionType')}</div><div class="v">${t('acq.' + p.acquisition_type)}</div></div>
        <div class="detail-stat"><div class="l">${t('compliance.siaStatus')}</div><div class="v">${t('sia.' + p.sia_status)}</div></div>
      </div>
      ${CONSENT_THRESHOLD[p.acquisition_type] ? `
        <div style="margin-top:16px;">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px;">
            <span>${t('compliance.consent')}</span>
            <span><strong>${p.consent_percentage}%</strong> / ${CONSENT_THRESHOLD[p.acquisition_type]}% ${t('compliance.required')}</span>
          </div>
          <div style="height:8px;background:#EEE;border-radius:4px;overflow:hidden;">
            <div style="height:100%;width:${Math.min(p.consent_percentage,100)}%;background:${p.consent_percentage >= CONSENT_THRESHOLD[p.acquisition_type] ? RISK_COLORS.Low : RISK_COLORS.High};"></div>
          </div>
          ${p.consent_percentage < CONSENT_THRESHOLD[p.acquisition_type] && p.stage <= 1 ? `<div class="empty-hint" style="margin-top:10px;">${t('compliance.blockedHint')}</div>` : ''}
        </div>
      ` : ''}
      ${role==='district' && !publicMode && !p._pending ? `
        <form id="complianceForm" onsubmit="return updateCompliance(event, '${p.id}')" style="margin-top:18px;border-top:1px solid var(--line);padding-top:16px;">
          <div class="form-grid">
            <div class="field">
              <label>${t('compliance.acquisitionType')}</label>
              <select id="cAcquisitionType">
                <option value="Government" ${p.acquisition_type==='Government'?'selected':''}>${t('acq.Government')}</option>
                <option value="PPP" ${p.acquisition_type==='PPP'?'selected':''}>${t('acq.PPP')}</option>
                <option value="Private Company" ${p.acquisition_type==='Private Company'?'selected':''}>${t('acq.Private Company')}</option>
              </select>
            </div>
            <div class="field">
              <label>${t('compliance.consent')} (%)</label>
              <input type="number" id="cConsent" min="0" max="100" value="${p.consent_percentage}">
            </div>
            <div class="field full">
              <label>${t('compliance.siaStatus')}</label>
              <select id="cSiaStatus">
                <option value="Not Started" ${p.sia_status==='Not Started'?'selected':''}>${t('sia.Not Started')}</option>
                <option value="In Progress" ${p.sia_status==='In Progress'?'selected':''}>${t('sia.In Progress')}</option>
                <option value="Completed" ${p.sia_status==='Completed'?'selected':''}>${t('sia.Completed')}</option>
                <option value="Exempted" ${p.sia_status==='Exempted'?'selected':''}>${t('sia.Exempted')}</option>
              </select>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm" style="margin-top:14px;">${t('compliance.save')}</button>
        </form>
      ` : ''}
    </div>

    <div class="panel">
      <h3>${t('obj.title')}</h3>
      <p class="hint">${t('obj.sub')}</p>
      ${!publicMode ? `<div id="objectionsList" style="margin-bottom:16px;color:var(--muted);font-size:12.5px;">${t("common.loading")}</div>` : ""}
      <form id="objectionForm" onsubmit="return fileObjection(event, '${p.id}')" style="border-top:1px solid var(--line);padding-top:16px;">
        <div class="form-grid">
          <div class="field">
            <label>${t('obj.name')} <span class="req">*</span></label>
            <input type="text" id="objName" required>
          </div>
          <div class="field">
            <label>${t('obj.contact')} (${t('common.optional')})</label>
            <input type="text" id="objContact">
          </div>
          <div class="field full">
            <label>${t('obj.message')} <span class="req">*</span></label>
            <textarea id="objMessage" required rows="3" style="width:100%;padding:10px 11px;border:1px solid var(--line);border-radius:7px;font-family:inherit;font-size:14px;"></textarea>
          </div>
        </div>
        <button type="submit" class="btn btn-primary btn-sm" style="margin-top:14px;">${t('obj.submit')}</button>
      </form>
    </div>

    <div class="panel" id="relatedPrecedents" style="display:none;"></div>

    ${(role==='district'||role==='ministry') && !publicMode && !p._pending ? `<div class="panel" id="aiPanel"><h3>${t('ai.title')}</h3><p class="hint">${t('common.loading')}</p></div>` : ''}
    ${(role==='district'||role==='ministry') && !publicMode && !p._pending ? renderChatPanel(p.id) : ''}

    ${(role==='district'||role==='ministry') && !publicMode ? `<div class="panel">
      <h3>${ui("Supporting documents")}</h3>
      <p class="hint">${ui("Upload survey documents or compensation proof. PDF, PNG, and JPG files up to 10 MB each. Re-uploading a file with the same name keeps the old copy as a version instead of replacing it.")}</p>
      ${role === 'district' ? `<form id="documentForm" onsubmit="return uploadDocuments(event, '${p.id}')">
        <input type="file" id="documentFiles" aria-label="${t('doc.upload') !== 'doc.upload' ? t('doc.upload') : 'Upload documents'}" multiple accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg">
        <button type="submit" class="btn btn-primary btn-sm">${ui("Upload documents")}</button>
      </form>` : ''}
      <div id="documentList" style="margin-top:14px;color:var(--muted);font-size:12.5px;">${ui("Loading documents...")}</div>
    </div>` : ''}
  `;
}

async function advanceStage(id){
  const p = proposals.find(x=>x.id===id);
  if(!p || p.stage >= STAGES.length-1) return;
  try{
    const updated = await apiPost(`/proposals/${id}/advance`, {});
    Object.assign(p, updated);
    showToast(tf('ui.advanceSuccess',{title:ui(p.title),stage:stageName(p.stage)}));
    setView('detail');
  }catch(e){
    showToast('\u26A0 ' + (e.error || ui("Could not advance stage.")));
  }
}
