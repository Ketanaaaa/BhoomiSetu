// DOM event wiring

/* =====================================================================
   EVENTS
===================================================================== */
// Programmatically associate each <label> with the control that follows it
// inside the same .field, so clicking a label focuses it and screen readers
// announce it. Idempotent; skips controls that already have a label.
function wireFieldLabels(root){
  (root || document).querySelectorAll('.field').forEach(f => {
    const label = f.querySelector('label');
    const ctl = f.querySelector('input, select, textarea');
    if(!label || !ctl || label.hasAttribute('for')) return;
    if(!ctl.id) return;
    label.setAttribute('for', ctl.id);
  });
}

function attachHandlers(){
  wireFieldLabels(document.getElementById('main'));
  const fState = document.getElementById('fState');
  const fStage = document.getElementById('fStage');
  if(fState) fState.addEventListener('change', applyFilters);
  if(fStage) fStage.addEventListener('change', applyFilters);
}

document.querySelectorAll('.google-btn').forEach(btn=>btn.addEventListener('click',e=>{
  if(serverConfig.googleConfigured===false){
    e.preventDefault();
    showToast(ui('Google sign-in is not configured on this server. See README.md for setup steps.'));
  }
}));
document.getElementById('mainnav').addEventListener('click', (e)=>{
  const btn = e.target.closest('[data-view]');
  if(!btn) return;
  setView(btn.dataset.view);
});
document.getElementById('loginForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const button = e.target.querySelector('button[type="submit"]');
  button.disabled = true;
  document.getElementById('resendVerificationBtn').style.display = 'none';
  try{
    const user = await apiPost('/auth/login', {
      username: document.getElementById('loginUser').value.trim(),
      password: document.getElementById('loginPass').value,
    });
    publicMode = false;
    currentUser = user;
    role = user.role;
    showApp();
    await boot();
  }catch(e){
    showLoginScreen(ui(e.error || ui("Login failed. Check your username and password.")));
    if(e.unverified) document.getElementById('resendVerificationBtn').style.display = '';
  }finally{
    button.disabled = false;
  }
});
let otpChallenge = '';
function resetOtpForm(){
  otpChallenge = '';
  document.getElementById('registerForm').style.display = '';
  document.getElementById('otpForm').style.display = 'none';
  document.getElementById('otpForm').reset();
  document.getElementById('otpStatus').textContent = '';
}
function openRegistration(){
  resetOtpForm();
  document.getElementById('registerForm').reset();
  showRegisterScreen();
}
document.getElementById('resendVerificationBtn').addEventListener('click', openRegistration);
document.getElementById('showRegisterBtn').addEventListener('click', openRegistration);
document.getElementById('showLoginBtn').addEventListener('click', ()=>{ resetOtpForm(); showLoginScreen(); });
document.getElementById('otpRestartBtn').addEventListener('click', resetOtpForm);
document.getElementById('registerForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const form=e.target, button=form.querySelector('button[type="submit"]');
  const errorEl=document.getElementById('registerError');
  errorEl.textContent='';
  const fields={name:'regName',email:'regEmail',phone:'regPhone',username:'regUser',password:'regPass',confirmPassword:'regConfirmPass'};
  const payload=Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,document.getElementById(id).value]));
  if(payload.password!==payload.confirmPassword){ errorEl.textContent=ui('Password and confirm password do not match'); return; }
  button.disabled=true;
  try{
    const result=await apiPost('/auth/register',{...payload,lang:currentLang});
    otpChallenge=result.challenge;
    document.getElementById('regPass').value='';
    document.getElementById('regConfirmPass').value='';
    form.style.display='none';
    document.getElementById('otpForm').style.display='';
    document.getElementById('otpCode').focus();
  }catch(err){ errorEl.textContent=ui(err.error || ui("Could not create account. Please try again.")); }
  finally{ button.disabled=false; }
});
document.getElementById('otpForm').addEventListener('submit', async e=>{
  e.preventDefault();
  const btn=e.target.querySelector('button[type="submit"]');
  const status=document.getElementById('otpStatus');
  btn.disabled=true;status.textContent='';
  try{
    const result=await apiPost('/auth/verify',{challenge:otpChallenge,code:document.getElementById('otpCode').value.trim()});
    document.getElementById('loginUser').value=result.username;
    document.getElementById('registerForm').reset();
    resetOtpForm();
    showLoginScreen('',t('otp.success'));
  }catch(err){status.textContent=ui(err.error || ui("Could not verify email. Please try again."));}
  finally{btn.disabled=false;}
});
document.getElementById('otpResendBtn').addEventListener('click',async e=>{
  const btn=e.currentTarget, status=document.getElementById('otpStatus');
  btn.disabled=true;
  try{
    await apiPost('/auth/resend-verification',{challenge:otpChallenge});
    status.textContent=t('otp.resent');
    document.getElementById('otpCode').value='';
  }catch(err){status.textContent=ui(err.error || ui("Could not send verification code. Please try again later."));}
  finally{btn.disabled=false;}
});
document.getElementById('logoutBtn').addEventListener('click', async ()=>{
  if(publicMode){
    publicMode = false;
    showLoginScreen();
    return;
  }
  stopNotificationPolling();
  await fetch('/api/auth/logout', {method:'POST'});
  location.reload();
});
document.getElementById('notifBellBtn').addEventListener('click', (e)=>{
  e.stopPropagation();
  const panel = document.getElementById('notifPanel');
  const opening = panel.style.display === 'none';
  panel.style.display = opening ? 'block' : 'none';
  e.currentTarget.setAttribute('aria-expanded', opening ? 'true' : 'false');
  if(opening) renderNotifList();
});
// Keyboard: Enter/Space activates a notification; Escape closes the panel and returns focus to the bell.
document.getElementById('notifList').addEventListener('keydown', (e)=>{
  if((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('notif-item')){
    e.preventDefault(); e.target.click();
  }
});
document.addEventListener('keydown', (e)=>{
  if(e.key !== 'Escape') return;
  const panel = document.getElementById('notifPanel');
  if(panel && panel.style.display !== 'none'){
    panel.style.display = 'none';
    const bell = document.getElementById('notifBellBtn');
    bell.setAttribute('aria-expanded', 'false');
    bell.focus();
  }
});
document.getElementById('notifMarkAllBtn').addEventListener('click', async ()=>{
  try{
    await apiPost('/notifications/read-all');
    notifications = notifications.map(n => ({...n, read: true}));
    renderNotifBadge();
    renderNotifList();
  }catch(e){ /* non-critical */ }
});
document.getElementById('notifList').addEventListener('click', async (e)=>{
  const item = e.target.closest('.notif-item');
  if(!item) return;
  const id = item.dataset.id;
  const proposalId = item.dataset.proposal;
  const notif = notifications.find(n => String(n.id) === id);
  if(notif && !notif.read){
    try{ await apiPost(`/notifications/${id}/read`); }catch(e){ /* non-critical */ }
    notif.read = true;
    renderNotifBadge();
    renderNotifList();
  }
  document.getElementById('notifPanel').style.display = 'none';
  if(proposalId) goToProposal(proposalId);
});
document.addEventListener('click', (e)=>{
  const panel = document.getElementById('notifPanel');
  const bell = document.getElementById('notifBellBtn');
  if(panel.style.display !== 'none' && !panel.contains(e.target) && !bell.contains(e.target)){
    panel.style.display = 'none';
  }
});
document.getElementById('publicViewBtn').addEventListener('click', ()=>{
  enterPublicMode();
});
document.getElementById('navPublicMap').addEventListener('click', ()=>{
  enterPublicMode('map');
});
document.getElementById('navCalculator').addEventListener('click', ()=>{
  enterPublicMode('calculator');
});
