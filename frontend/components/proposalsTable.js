// Proposals table + filters

function riskBadge(p){
  if(p._pending) return `<span class="badge" style="background:#E7E7E7;color:#777;">${ui("Pending sync")}</span>`;
  const c = RISK_COLORS[p.risk_level] || '#777';
  const tooltip = riskFactorTexts(p).join(' \u00B7 ');
  return `<span class="badge" style="background:${c}22;color:${c};" title="${escapeHtml(tooltip)}">${t('risk.' + p.risk_level)} \u00B7 ${p.risk_score}</span>`;
}

let propLimit = 100; // rows rendered at once; "Show more" adds 100 (keeps a 2000-row list responsive)
function showMoreProposals(){ propLimit += 100; applyFilters(true); }

function proposalsTable(fullList){
  const list = fullList.slice(0, propLimit);
  if(list.length === 0){
    return `<div style="padding:26px;text-align:center;color:var(--muted);font-size:13px;">${ui("No proposals match these filters.")}</div>`;
  }
  return `
    <table class="proplist">
      <thead><tr>
        <th scope="col">${t('table.project')}</th><th scope="col">${t('table.state')}</th><th scope="col">${t('table.purpose')}</th><th scope="col">${t('table.area')}</th><th scope="col">${t('table.stage')}</th><th scope="col">${t('table.risk')}</th><th scope="col">${t('table.submitted')}</th>
      </tr></thead>
      <tbody>
        ${list.map(p=> p._pending ? `
          <tr>
            <td><strong>${escapeHtml(ui(p.title))}</strong></td>
            <td>${escapeHtml(ui(p.state))}</td>
            <td>${PURPOSE_ICON[p.purpose]||''} ${escapeHtml(purposeName(p.purpose))}</td>
            <td>${fmtHa(p.area)}</td>
            <td colspan="2">${riskBadge(p)} <span style="color:var(--muted);font-size:11.5px;">${ui("will submit automatically when back online")}</span></td>
            <td>${p.date}</td>
          </tr>
        ` : `
          <tr class="rowclick" tabindex="0" role="link" onclick="window._selectedId='${p.id}';setView('detail')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();window._selectedId='${p.id}';setView('detail');}">
            <td><strong>${escapeHtml(ui(p.title))}</strong></td>
            <td>${escapeHtml(ui(p.state))}</td>
            <td>${PURPOSE_ICON[p.purpose]||''} ${purposeName(p.purpose)}</td>
            <td>${fmtHa(p.area)}</td>
            <td><span class="badge" style="background:${stageColor(p.stage)}22;color:${stageColor(p.stage)};">${stageName(p.stage)}</span></td>
            <td>${riskBadge(p)}</td>
            <td>${p.date}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    ${fullList.length > list.length ? `<div style="padding:14px;text-align:center;"><span class="helptext">${list.length} / ${fullList.length}</span> <button class="btn btn-ghost btn-sm" onclick="showMoreProposals()">${t('common.showMore')}</button></div>` : ''}
  `;
}

function applyFilters(keepLimit){
  if(keepLimit !== true) propLimit = 100;
  const st = document.getElementById('fState').value;
  const sg = document.getElementById('fStage').value;
  let list = proposals;
  if(st) list = list.filter(p=>p.state===st);
  if(sg !== '') list = list.filter(p=>p.stage===parseInt(sg));
  document.getElementById('tableHolder').innerHTML = proposalsTable(list);
}
