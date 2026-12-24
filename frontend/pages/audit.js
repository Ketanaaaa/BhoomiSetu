// Audit log page logic

// Rebuilds an audit-log entry's detail line from its translated action
// template (audit.action.*) so it appears in the selected language,
// falling back to the English `detail` text stored server-side for any
// action with no params/template (e.g. an older row, or 'reset').
function auditText(log){
  if(!log.params) return log.action === "reset" ? t("audit.action.reset") : ui(log.detail);
  const params = { ...log.params };
  for(const k of ["title","district","state","overall","status"]) if(params[k]) params[k]=ui(params[k]);
  if(params.stageIndex !== undefined) params.stage = stageName(params.stageIndex);
  const key = (log.action === 'upload' && params.versioned) ? 'audit.action.upload_version' : 'audit.action.' + log.action;
  if(params.acquisitionType) params.acquisitionType=t("acq."+params.acquisitionType);
  if(params.siaStatus) params.siaStatus=t("sia."+params.siaStatus);
  const translated = tf(key, params);
  return translated === key ? log.detail : translated;
}

async function loadAudit(){
  const panel = document.getElementById('auditLogPanel');
  if(!panel) return;
  try{
    const logs = await apiGet('/audit');
    if(view !== 'audit') return;
    panel.innerHTML = logs.length ? logs.map(log => `
      <div style="padding:14px 18px;border-bottom:1px solid var(--line);">
        <strong>${escapeHtml(log.username)}</strong> <span style="color:var(--muted)">(${escapeHtml(ui(log.role))})</span> — ${escapeHtml(auditText(log))}
        <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${new Date(log.timestamp).toLocaleString(locale())}</div>
      </div>
    `).join('') : `<div class="empty-hint">${ui("No write activity has been recorded yet.")}</div>`;
  }catch(error){
    panel.innerHTML = `<div class="empty-hint">${tf('ui.auditError',{error:escapeHtml(ui(error.error || ui("server error")))})}</div>`;
  }
}
