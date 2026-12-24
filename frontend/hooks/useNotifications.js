// Notification state, badge and polling

/* =====================================================================
   NOTIFICATIONS
   In-app alerts (broadcast to a role or a specific user) for events the
   Expected Solution asks for: new proposals, stage advances, document
   uploads, and cases newly crossing their at-risk threshold. Polled every
   45s while signed in - no websockets needed for a system this size.
===================================================================== */
let notifications = [];
let notifPollTimer = null;

function renderNotifBadge(){
  const badge = document.getElementById('notifBadge');
  if(!badge) return;
  const unread = notifications.filter(n=>!n.read).length;
  badge.style.display = unread > 0 ? '' : 'none';
  badge.textContent = unread > 9 ? '9+' : String(unread);
}

// Rebuilds a notification's message from its translated template (kind +
// params) so it appears in whichever language is selected, falling back to
// the English message stored server-side for any kind with no template.
function notifText(n){
  if(!n.params) return n.message;
  const params = { ...n.params };
  for(const k of ["title","district","state","overall","status"]) if(params[k]) params[k]=ui(params[k]);
  if(params.stageIndex !== undefined) params.stage = stageName(params.stageIndex);
  const key = 'notif.' + n.kind;
  const translated = tf(key, params);
  return translated === key ? n.message : translated;
}

function renderNotifList(){
  const list = document.getElementById('notifList');
  if(!list) return;
  list.innerHTML = notifications.length ? notifications.map(n => `
    <div class="notif-item ${n.read ? '' : 'unread'}" role="button" tabindex="0" data-id="${n.id}" data-proposal="${n.proposal_id || ''}">
      ${escapeHtml(notifText(n))}
      <span class="notif-time">${new Date(n.created_at).toLocaleString(locale())}</span>
    </div>
  `).join('') : `<div class="notif-empty">${t('common.noNotifications')}</div>`;
}

async function refreshAiOverview(){
  if(publicMode || !currentUser || currentUser.role === 'citizen'){ aiOverview = null; return; }
  try{
    const prev = aiOverview ? aiOverview.flagged_count : null;
    aiOverview = await apiGet('/ai/overview');
    if(view === 'dashboard' && prev !== aiOverview.flagged_count) render();
  }catch(e){ /* optional widget - the dashboard works without it */ }
}

async function refreshNotifications(){
  if(publicMode || !currentUser) return;
  try{
    notifications = await apiGet('/notifications');
    await refreshAiOverview();
    renderNotifBadge();
    if(document.getElementById('notifPanel').style.display !== 'none') renderNotifList();
  }catch(e){ /* polling failure isn't critical - just try again next tick */ }
}

function startNotificationPolling(){
  refreshNotifications();
  clearInterval(notifPollTimer);
  notifPollTimer = setInterval(refreshNotifications, 45000);
}

function stopNotificationPolling(){
  clearInterval(notifPollTimer);
  notifPollTimer = null;
  notifications = [];
  renderNotifBadge();
  document.getElementById('notifPanel').style.display = 'none';
}
