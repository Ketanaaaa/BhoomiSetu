// Boot sequence

/* =====================================================================
   BOOT
   Fetch the live proposal list from the backend before the first
   render, since the app no longer ships any data of its own.
===================================================================== */
async function boot(){
  const main = document.getElementById('main');
  main.innerHTML = `<div style="padding:80px 20px;text-align:center;color:var(--muted);font-size:14px;">${ui("Loading BhoomiSetu data…")}</div>`;
  try{
    proposals = await apiGet('/proposals');
    if(currentUser?.role === 'district'){
      const pending=await getOutboxProposals().catch(()=>[]);
      for(const item of pending) if(!proposals.some(p=>p.client_ref===item.localId)) proposals.unshift({...item.payload,id:item.localId,stage:0,date:item.createdAt.slice(0,10),risk_level:'Low',risk_score:0,_pending:true});
    }
    render();
    if(currentUser) syncOutbox().catch(()=>{});
  }catch(e){
    main.innerHTML = `
      <div style="padding:60px 20px;text-align:center;max-width:460px;margin:0 auto;">
        <div style="font-size:15px;font-weight:700;color:var(--terra);margin-bottom:8px;">${ui("Can’t reach the BhoomiSetu backend")}</div>
        <div style="font-size:13px;color:var(--muted);line-height:1.6;">
          ${t('ui.backendHint')}
        </div>
      </div>`;
  }
}

(async ()=>{
  updateOfflineBanner();
  applyStaticTranslations();
  loadServerConfig();
  const alreadyOnAScreen = handleAuthRedirectParams();
  try{
    await checkAuth();
    await boot();
  }catch{
    if(!alreadyOnAScreen) showLoginScreen();
  }
})();

// After a Google OAuth round-trip or a clicked email-verification link,
// the server redirects back here with a query flag instead of JSON (both
// are links a browser navigates to, not API calls) - this turns that
// flag into a toast, then cleans the URL so refreshing doesn't re-show it.
// Returns true if it already picked a screen to show (so the boot IIFE
// below doesn't override that choice with the default login screen).
function handleAuthRedirectParams(){
  const params = new URLSearchParams(window.location.search);
  let handledScreen = false;
  if(params.has('verified')){
    showToast(currentLang==='hi'?'पुराना सत्यापन लिंक अब मान्य नहीं है। पंजीकरण फिर से शुरू करें।':'Old verification links are no longer accepted. Please register again if needed.');
  } else if(params.get('googleError') === 'noaccount'){
    // Login-screen Google button found no matching account - this never
    // creates one (see findGoogleUserForLogin server-side), so send the
    // person to sign up, where the Google button *is* allowed to create
    // an account.
    showRegisterScreen();
    showToast(currentLang==='hi'?'इस गूगल ईमेल का खाता नहीं है। पहले नया खाता बनाएँ।':'No account exists for that Google email. Create one below.');
    handledScreen = true;
  } else if(params.has('googleError')){
    showToast(currentLang==='hi'?'गूगल प्रवेश विफल रहा। फिर प्रयास करें।':'Google sign-in failed. Please try again.');
  }
  if(params.has('verified') || params.has('googleError')){
    window.history.replaceState({}, '', window.location.pathname);
  }
  return handledScreen;
}
