// Proposals list page

/* =====================================================================
   PROPOSALS LIST
===================================================================== */
function viewProposals(){
  const states = [...new Set(proposals.map(p=>p.state))].sort();
  return `
    <div class="topbar">
      <div>
        <h1>${t('nav.proposals')}</h1>
        <p class="sub">${ui("All land-acquisition cases across every stage.")}</p>
      </div>
    </div>
    <div class="filters">
      <select class="filter" id="fState" aria-label="${t('table.state')}">
        <option value="">${t('table.allStates')}</option>
        ${states.map(s=>`<option value="${escapeHtml(s)}">${escapeHtml(ui(s))}</option>`).join('')}
      </select>
      <select class="filter" id="fStage" aria-label="${t('table.stage')}">
        <option value="">${t('table.allStages')}</option>
        ${STAGES.map((s,i)=>`<option value="${i}">${stageName(i)}</option>`).join('')}
      </select>
    </div>
    <div class="panel" style="padding:0; overflow:hidden;">
      <div id="tableHolder">${proposalsTable(proposals)}</div>
    </div>
  `;
}
