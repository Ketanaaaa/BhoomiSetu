// Dashboard page

/* =====================================================================
   DASHBOARD
===================================================================== */
function demoBanner(){
  const demo = proposals.filter(p => p.data_source === 'demo').length;
  if(!demo) return '';
  const all = demo === proposals.length;
  return `<div class="demo-banner" role="note">\u26A0 ${t(all ? 'demo.all' : 'demo.some')}</div>`;
}

function viewDashboard(){
  const areaNotified = proposals.reduce((s,p)=>s+p.area,0);
  const areaAcquired = proposals.filter(p=>p.stage>=3).reduce((s,p)=>s+p.area,0);
  const compDisbursed = proposals.filter(p=>p.stage>=4).reduce((s,p)=>s+p.comp,0);
  const familiesResettled = proposals.filter(p=>p.stage===5).reduce((s,p)=>s+p.families,0);
  const atRiskList = proposals.filter(p=>p.at_risk);
  const topRisk = [...proposals].filter(p=>!p._pending && p.risk_score >= 35).sort((a,b)=>b.risk_score-a.risk_score).slice(0,5);

  const counts = STAGES.map((s,i)=>proposals.filter(p=>p.stage===i).length);
  const maxCount = Math.max(...counts, 1);

  const recent = [...proposals].sort((a,b)=> a.date < b.date ? 1 : -1).slice(0,6);

  return `
    <div class="topbar">
      <div>
        <h1>${t('dash.title')}</h1>
        <p class="sub">${tf('ui.dashSub',{n:proposals.length})}</p>
      </div>
      ${(!publicMode && serverConfig.demoResetEnabled && (role === 'district' || role === 'admin')) ? `<button class="btn btn-ghost" onclick="resetData()">${ui("↻ Reset demo data")}</button>` : ''}
    </div>

    ${atRiskList.length ? `
      <div class="alert-banner">
        <div class="alert-banner-head">\u26A0\uFE0F ${tf('ui.riskAlert',{n:atRiskList.length})}</div>
        <div class="alert-banner-list">
          ${atRiskList.slice(0,4).map(p=>`<span class="alert-chip" onclick="${publicMode?'':`window._selectedId='${p.id}';setView('detail')`}">${escapeHtml(ui(p.title))} \u00B7 ${tf('ui.daysIn',{n:p.days_in_stage,stage:stageName(p.stage)})}</span>`).join('')}
          ${atRiskList.length>4 ? `<span class="alert-chip more">${tf('ui.more',{n:atRiskList.length-4})}</span>` : ''}
        </div>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">${t('dash.areaNotified')}</div><div class="kpi-value">${fmtHa(areaNotified)}</div><div class="kpi-delta">${tf('ui.across',{n:proposals.length})}</div></div>
      <div class="kpi-card"><div class="kpi-label">${t('dash.areaAcquired')}</div><div class="kpi-value">${fmtHa(areaAcquired)}</div><div class="kpi-delta">${ui("geo-tagged or further")}</div></div>
      <div class="kpi-card"><div class="kpi-label">${t('dash.compDisbursed')}</div><div class="kpi-value">${fmtCr(compDisbursed)}</div><div class="kpi-delta">${ui("R&R stage or complete")}</div></div>
      <div class="kpi-card"><div class="kpi-label">${t('dash.familiesResettled')}</div><div class="kpi-value">${fmtNum(familiesResettled)}</div><div class="kpi-delta">${ui("possession complete")}</div></div>
      ${aiOverview ? `<div class="kpi-card risk"><div class="kpi-label">${t('dash.aiFlagged')}</div><div class="kpi-value">${aiOverview.flagged_count}</div><div class="kpi-delta">${escapeHtml(t('dash.aiFlaggedSub'))}</div></div>` : ''}
      <div class="kpi-card risk"><div class="kpi-label">${t('dash.casesAtRisk')}</div><div class="kpi-value">${atRiskList.length}</div><div class="kpi-delta">${ui("stalled past expected stage duration")}</div></div>
    </div>

    <div class="grid-2">
      <div class="panel">
        <h3>${ui("Pipeline by stage")}</h3>
        <p class="hint">${ui("How many cases currently sit at each of the six workflow stages.")}</p>
        ${STAGES.map((s,i)=>`
          <div class="funnel-row">
            <div class="funnel-label">${stageName(i)}</div>
            <div class="funnel-track">
              <div class="funnel-fill" style="width:${(counts[i]/maxCount*100).toFixed(0)}%; background:${s.color};">
                <span>${counts[i]}</span>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="panel">
        <h3>${t('dash.recentActivity')}</h3>
        <p class="hint">${ui("Latest submissions and updates.")}</p>
        ${recent.map(p=>`
          <div class="activity-item">
            <div class="dot" style="background:${stageColor(p.stage)}"></div>
            <div>
              <div><strong>${escapeHtml(ui(p.title))}</strong> \u2014 ${escapeHtml(ui(p.state))}</div>
              <div class="t">${stageName(p.stage)} \u00B7 ${p.date}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="panel">
      <h3>${t('dash.topRisk')}</h3>
      <p class="hint">${ui("Rule-based ranking (stage overrun + case scale + project category) — not a trained model, so every score is explainable. See a case's detail page for the full breakdown.")}</p>
      ${topRisk.length ? topRisk.map(p=>`
        <div class="activity-item" ${publicMode ? '' : `style="cursor:pointer;" onclick="window._selectedId='${p.id}';setView('detail')"`}>
          <div class="dot" style="background:${RISK_COLORS[p.risk_level]}"></div>
          <div style="flex:1;">
            <div><strong>${escapeHtml(ui(p.title))}</strong> \u2014 ${escapeHtml(ui(p.state))} ${riskBadge(p)}</div>
            <div class="t">${escapeHtml(riskFactorTexts(p)[0] || '')}</div>
          </div>
        </div>
      `).join('') : `<div class="empty-hint">${t('dash.noTopRisk')}</div>`}
    </div>
  `;
}
