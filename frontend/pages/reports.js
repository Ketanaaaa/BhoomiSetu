// Reports page logic

async function loadReport(){
  const panel = document.getElementById('reportPanel');
  if(!panel) return;
  try{
    const s = await apiGet('/reports/summary');
    if(view !== 'reports') return;
    panel.innerHTML = `
      <div class="no-print" style="display:flex;gap:10px;margin-bottom:18px;">
        <button class="btn btn-primary btn-sm" onclick="window.print()">${t('common.print')}</button>
        <a class="btn btn-ghost btn-sm" href="/api/proposals/export?lang=${currentLang}" download>${t('common.downloadCsv')}</a>
      </div>
      <div class="kpi-grid" style="margin-bottom:24px;">
        <div class="kpi-card"><div class="kpi-label">${t('reports.totalProposals')}</div><div class="kpi-value">${fmtNum(s.total_proposals)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('reports.totalArea')}</div><div class="kpi-value">${fmtHa(s.total_area_hectares)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('reports.familiesAffected')}</div><div class="kpi-value">${fmtNum(s.total_families_affected)}</div></div>
        <div class="kpi-card"><div class="kpi-label">${t('reports.compAssessed')}</div><div class="kpi-value">${fmtCr(s.total_compensation_cr)}</div></div>
      </div>
      <div class="grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:24px;">
        <div>
          <h3 style="margin:0 0 10px;font-size:14px;">${t('reports.byStage')}</h3>
          ${svgBarChart(s.by_stage.map((r,i)=>({label:stageName(i),value:r.count})), t('reports.byStage'))}
          <table class="report-table"><thead><tr><th scope="col">${t('table.stage')}</th><th scope="col">${t('nav.proposals')}</th></tr></thead>
          <tbody>${s.by_stage.map((r,i)=>`<tr><td>${escapeHtml(stageName(i))}</td><td>${fmtNum(r.count)}</td></tr>`).join('')}</tbody></table>
        </div>
        <div>
          <h3 style="margin:0 0 10px;font-size:14px;">${t('reports.byState')}</h3>
          ${svgBarChart(s.by_state.map(r=>({label:ui(r.state),value:r.count})), t('reports.byState'))}
          <table class="report-table"><thead><tr><th scope="col">${t('table.state')}</th><th scope="col">${t('nav.proposals')}</th></tr></thead>
          <tbody>${s.by_state.map(r=>`<tr><td>${escapeHtml(ui(r.state))}</td><td>${fmtNum(r.count)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>
      <h3 style="margin:24px 0 10px;font-size:14px;">${t('reports.byPurpose')}</h3>
      ${svgBarChart(s.by_purpose.map(r=>({label:purposeName(r.purpose),value:r.count})), t('reports.byPurpose'))}
      <table class="report-table"><thead><tr><th scope="col">${t('table.purpose')}</th><th scope="col">${t('nav.proposals')}</th></tr></thead>
      <tbody>${s.by_purpose.map(r=>`<tr><td>${escapeHtml(purposeName(r.purpose))}</td><td>${fmtNum(r.count)}</td></tr>`).join('')}</tbody></table>
      <div style="font-size:11px;color:var(--muted);margin-top:16px;">${tf('ui.reportGenerated',{date:new Date(s.generated_at).toLocaleString(locale()),n:fmtNum(s.at_risk_count)})}</div>
    `;
  }catch(error){
    panel.innerHTML = `<div class="empty-hint">${tf('ui.reportError',{error:escapeHtml(ui(error.error || ui("server error")))})}</div>`;
  }
}
