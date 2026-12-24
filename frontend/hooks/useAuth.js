// Auth screens, session check and public mode

function showLoginScreen(message, successMessage){
  document.getElementById('publicHeader').style.display = '';
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('registerScreen').style.display = 'none';
  document.getElementById('sidebar').style.display = 'none';
  document.getElementById('main').style.display = 'none';
  document.getElementById('loginError').textContent = message || '';
  document.getElementById('loginSuccess').textContent = successMessage || '';
}

function showRegisterScreen(){
  document.getElementById('publicHeader').style.display = '';
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('registerScreen').style.display = 'flex';
  document.getElementById('sidebar').style.display = 'none';
  document.getElementById('main').style.display = 'none';
  document.getElementById('registerError').textContent = '';
}

async function loadServerConfig(){
  try{ const r = await fetch('/api/config'); if(r.ok) serverConfig = await r.json(); }catch(e){ /* offline: keep defaults (reset hidden) */ }
}

function showApp(){
  publicMode = false;
  document.getElementById('registerScreen').style.display = 'none';
  document.getElementById('publicHeader').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('sidebar').style.display = '';
  document.getElementById('main').style.display = '';
  document.getElementById('whoami').textContent = currentUser.name;
  updateSidebarForMode();
  startNotificationPolling();
  updatePendingSyncBadge();

  loadServerConfig().then(() => { if(view === 'dashboard') render(); });
}

async function checkAuth(){
  const res = await fetch('/api/auth/me');
  if(!res.ok) throw new Error('Not logged in');
  currentUser = await res.json();
  role = currentUser.role;
  showApp();
}

// Restricts the sidebar to Dashboard + National Map, and swaps "Log out"
// for "Sign in", when browsing as an unauthenticated public visitor.
function updateSidebarForMode(){
  document.querySelectorAll('#mainnav [data-view="proposals"], #mainnav [data-view="audit"], #mainnav [data-view="reports"], #mainnav [data-view="precedents"]').forEach(b=>{
    b.style.display = publicMode ? 'none' : '';
  });
  document.querySelectorAll('#mainnav [data-view="new"]').forEach(b=>{
    b.style.display = (publicMode || role !== 'district') ? 'none' : '';
  });
  document.querySelectorAll('#mainnav [data-view="audit"]').forEach(b=>{ if(!publicMode && role === 'citizen') b.style.display = 'none'; });
  const navImp = document.getElementById('navImport');
  if(navImp) navImp.style.display = (!publicMode && role === 'admin') ? '' : 'none';
  document.getElementById('roleLabel').textContent = publicMode ? t('sidebar.viewingAs') : t('sidebar.signedInAs');
  document.getElementById('whoami').textContent = publicMode ? ui('Public visitor (read-only)') : (currentUser ? ui(currentUser.name) : '');
  document.getElementById('logoutBtn').textContent = publicMode ? t('sidebar.signIn') : t('sidebar.logout');
  document.getElementById('notifBellBtn').parentElement.style.display = publicMode ? 'none' : '';
}

async function enterPublicMode(startView){
  document.getElementById('registerScreen').style.display = 'none';
  publicMode = true;
  currentUser = null;
  role = 'public';
  view = startView || 'dashboard';
  document.getElementById('publicHeader').style.display = 'none';
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('sidebar').style.display = '';
  document.getElementById('main').style.display = '';
  updateSidebarForMode();
  stopNotificationPolling();
  await boot();
}
