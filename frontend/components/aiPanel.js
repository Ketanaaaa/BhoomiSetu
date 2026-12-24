// AI proposal intelligence panel

/* =====================================================================
   AI PROPOSAL INTELLIGENCE PANEL
   Advisory only. Everything the model returned is rendered through
   escapeHtml(); the officer's Accept / Dismiss / Resolve actions go to
   PATCH /api/ai-findings/:id and are written to the audit log
   server-side. A failed or unavailable AI never blocks anything else on
   this page - the panel just reports it.
===================================================================== */
const AI_STATUS_COLORS = { GREEN:'#2D6A4F', YELLOW:'#D98A3D', RED:'#C1272D' };
const AI_SEV_COLORS = { CRITICAL:'#8B0000', HIGH:'#C1272D', MEDIUM:'#D98A3D', LOW:'#6B7F76' };
const AI_FSTATUS_COLORS = { OPEN:'#D98A3D', ACCEPTED:'#2D6A4F', DISMISSED:'#6B7F76', RESOLVED:'#1B4332' };
const AI_CSTATUS_COLORS = { COMPLETE:'#2D6A4F', WARNING:'#D98A3D', MISSING:'#C1272D', NOT_APPLICABLE:'#6B7F76' };
const AI_CATEGORIES = ['completeness','financial','compliance','gis','document','duplicate','timeline'];
let aiRunning = false;

function aiBadge(text, color){
  return `<span class="badge" style="background:${color}22;color:${color};">${escapeHtml(text)}</span>`;
}

async function loadAiPanel(id, viewAssessmentId){
  const box = document.getElementById('aiPanel');
  if(!box) return;
  try{
    const [hist, similar] = await Promise.all([
      apiGet(`/proposals/${id}/ai-assessments`),
      apiGet(`/proposals/${id}/similar`).catch(()=>[])
    ]);
    if(view !== 'detail' || window._selectedId !== id) return;
    const target = viewAssessmentId || (hist.assessments.find(a => a.status === 'completed') || {}).id;
    const detail = target ? await apiGet(`/ai-assessments/${target}`).catch(()=>null) : null;
    if(view !== 'detail' || window._selectedId !== id) return;
    box.innerHTML = renderAiPanel(id, hist, similar, detail);
  }catch(error){
    box.innerHTML = `<h3>${t('ai.title')}</h3><div class="empty-hint">${escapeHtml(ui(error.error || ui("Could not load AI assessment.")))}</div>`;
  }
}

function renderAiPanel(id, hist, similar, a){
  const canAct = role === 'district' && !publicMode;
  const runArea = canAct ? `
    <div style="margin-bottom:16px;">
      <button type="button" id="aiRunBtn" class="btn btn-primary btn-sm" ${hist.configured ? '' : 'disabled'} onclick="runAiAssessment('${id}')">${t('ai.run')}</button>
      ${hist.configured ? '' : `<span class="hint" style="margin-left:10px;">${t('ai.notConfigured')}</span>`}
      <div id="aiRunStatus" class="hint" style="margin:8px 0 0;"></div>
    </div>` : '';

  const similarHtml = `
    <div class="ai-block">
      <div class="ai-label">${t('ai.similar.title')}</div>
      ${similar.length ? similar.map(s => `
        <div class="ai-row">
          <a href="#" onclick="goToProposal('${escapeHtml(s.id)}');return false;">${escapeHtml(ui(s.title))}</a>
          <span class="ai-meta">${escapeHtml(ui(s.district))}${s.distance_km !== null ? ' \u00B7 ' + s.distance_km + ' ' + t('ai.similar.km') : ''}</span>
        </div>`).join('') : `<div class="ai-meta">${t('ai.similar.none')}</div>`}
    </div>`;

  let body;
  if(!a){
    body = `<div class="empty-hint">${t('ai.none')}</div>`;
  } else {
    const color = AI_STATUS_COLORS[a.overall_status] || '#6B7F76';
    const byCat = {};
    for(const f of a.findings) (byCat[f.category] = byCat[f.category] || []).push(f);
    const findingCard = f => `
      <div class="ai-finding" style="border-left:4px solid ${AI_SEV_COLORS[f.severity] || '#999'};">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:start;">
          <strong>${escapeHtml(f.title)}</strong>
          <span style="display:flex;gap:6px;flex-shrink:0;">${aiBadge(t('ai.sev.' + f.severity), AI_SEV_COLORS[f.severity] || '#999')}${aiBadge(t('ai.fstatus.' + f.status), AI_FSTATUS_COLORS[f.status] || '#999')}</span>
        </div>
        <div class="ai-text">${escapeHtml(f.explanation)}</div>
        ${f.evidence ? `<div class="ai-text"><strong>${t('ai.evidence')}:</strong> ${escapeHtml(f.evidence)}</div>` : ''}
        ${f.recommendation ? `<div class="ai-text"><strong>${t('ai.recommendation')}:</strong> ${escapeHtml(f.recommendation)}</div>` : ''}
        ${f.reviewed_by ? `<div class="ai-meta" style="margin-top:6px;">${t('ai.reviewedBy')} ${escapeHtml(f.reviewed_by)} \u00B7 ${new Date(f.reviewed_at).toLocaleString(locale())}</div>` : ''}
        ${f.officer_comment ? `<div class="ai-comment">${escapeHtml(f.officer_comment)}</div>` : ''}
        ${canAct ? `
          <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            ${f.status === 'OPEN' ? `
              <input type="text" id="aiC-${f.id}" maxlength="1000" placeholder="${escapeHtml(t('ai.commentPh'))}" style="flex:1;min-width:170px;padding:7px 9px;border:1px solid var(--line);border-radius:7px;font-size:12.5px;font-family:inherit;">
              <button type="button" class="btn btn-primary btn-sm" onclick="reviewAiFinding(${f.id},'accept','${id}','${a.id}')">${t('ai.accept')}</button>
              <button type="button" class="btn btn-sm" onclick="reviewAiFinding(${f.id},'resolve','${id}','${a.id}')">${t('ai.resolve')}</button>
              <button type="button" class="btn btn-sm" onclick="reviewAiFinding(${f.id},'dismiss','${id}','${a.id}')">${t('ai.dismiss')}</button>
            ` : `<button type="button" class="btn btn-sm" onclick="reviewAiFinding(${f.id},'reopen','${id}','${a.id}')">${t('ai.reopen')}</button>`}
          </div>` : ''}
      </div>`;
    const openCount = a.findings.filter(f => f.status === 'OPEN').length;
    body = `
      <div class="ai-block" style="border-left:5px solid ${color};padding-left:14px;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          ${aiBadge(t('ai.status.' + a.overall_status), color)}
          <span class="ai-meta">${t('ai.confidence')}: <strong>${Math.round(a.confidence)}%</strong> \u00B7 ${t('ai.model')}: ${escapeHtml(a.model || '')} \u00B7 ${new Date(a.created_at).toLocaleString(locale())}</span>
        </div>
        <div class="ai-label" style="margin-top:12px;">${t('ai.summary')}</div>
        <div class="ai-text">${escapeHtml(a.summary)}</div>
        <div class="ai-meta" style="margin-top:6px;">${currentLang==='hi'?'मूल्यांकन उसी भाषा में दिखता है जिसमें चलाया गया था। हिंदी में नया मूल्यांकन चलाने के लिए हिंदी चुनकर पुनः चलाएँ।':t('ai.langNote')}</div>
      </div>
      ${similarHtml}
      ${a.completeness.length ? `
        <div class="ai-block">
          <div class="ai-label">${t('ai.completeness')}</div>
          ${a.completeness.map(c => `
            <div class="ai-row">
              <span>${escapeHtml(c.item)}${c.note ? `<span class="ai-meta"> \u2014 ${escapeHtml(c.note)}</span>` : ''}</span>
              ${aiBadge(t('ai.cstatus.' + c.status), AI_CSTATUS_COLORS[c.status] || '#999')}
            </div>`).join('')}
        </div>` : ''}
      <div class="ai-block">
        <div class="ai-label">${t('ai.findings')} ${openCount ? `<span class="ai-meta">(${tf('ai.openCount', {n: openCount})})</span>` : ''}</div>
        ${a.findings.length ? AI_CATEGORIES.filter(c => byCat[c]).map(c => `
          <div class="ai-cat">${t('ai.cat.' + c)}</div>
          ${byCat[c].map(findingCard).join('')}`).join('') : `<div class="ai-meta">${t('ai.noFindings')}</div>`}
      </div>`;
  }
  // when there is no completed assessment to show, still surface similar proposals
  if(!a) body += similarHtml;

  const historyHtml = hist.assessments.length ? `
    <div class="ai-block">
      <div class="ai-label">${t('ai.history')}</div>
      ${hist.assessments.map(h => `
        <div class="ai-row">
          <span>${new Date(h.created_at).toLocaleString(locale())} <span class="ai-meta">\u00B7 ${escapeHtml(h.requested_by)}</span></span>
          <span style="display:flex;gap:8px;align-items:center;">
            ${h.status === 'completed'
              ? `${aiBadge(t('ai.status.' + h.overall_status).split(' \u2014 ')[0], AI_STATUS_COLORS[h.overall_status] || '#999')}<span class="ai-meta">${tf('ai.openCount', {n: h.findings_open})}</span>
                 ${a && a.id === h.id ? '' : `<button type="button" class="notif-markall" onclick="loadAiPanel('${id}','${h.id}')">${t('ai.view')}</button>`}`
              : `<span title="${escapeHtml(h.error_reason || '')}">${aiBadge(t('ai.failed'), '#6B7F76')}</span>`}
          </span>
        </div>`).join('')}
    </div>` : '';

  return `<h3>${t('ai.title')}</h3><p class="hint">${t('ai.sub')}</p>${runArea}${body}${historyHtml}`;
}

async function runAiAssessment(id){
  if(aiRunning) return;
  aiRunning = true;
  const btn = document.getElementById('aiRunBtn');
  const status = document.getElementById('aiRunStatus');
  if(btn) btn.disabled = true;
  if(status) status.textContent = t('ai.running');
  try{
    const result = await apiPost(`/proposals/${id}/ai-assessment`, {lang:currentLang});
    showToast('\u2713 ' + t('ai.title'));
    aiRunning = false;
    await loadAiPanel(id, result.id);
    refreshAiOverview(); refreshNotifications();
  }catch(error){
    aiRunning = false;
    showToast('\u26A0 ' + (error.error || ui("AI assessment failed.")));
    await loadAiPanel(id);
  }
}

async function reviewAiFinding(findingId, action, proposalId, assessmentId){
  const input = document.getElementById('aiC-' + findingId);
  const comment = input ? input.value.trim() : '';
  if(action === 'dismiss' && !comment){
    showToast('\u26A0 ' + t('ai.dismissNeedsComment'));
    if(input) input.focus();
    return;
  }
  try{
    await apiPatch(`/ai-findings/${findingId}`, { action, comment });
    await loadAiPanel(proposalId, assessmentId);
    refreshAiOverview();
  }catch(error){
    showToast('\u26A0 ' + (error.error || ui("Could not update finding.")));
  }
}
