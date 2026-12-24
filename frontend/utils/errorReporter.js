// Global error reporting

/* Last-resort handlers: a bug or failed request should produce one calm
   message, not a silent dead button. Throttled so a render loop can't spam. */
let lastGlobalErrorToast = 0;
function reportUnexpected(kind, detail){
  console.error('[BhoomiSetu] ' + kind, detail);
  const now = Date.now();
  if(now - lastGlobalErrorToast < 8000) return;
  lastGlobalErrorToast = now;
  try{ showToast('\u26A0 ' + t('err.unexpected')); }catch(e){ /* UI not ready */ }
}
window.addEventListener('error', e => reportUnexpected('error', e.error || e.message));
window.addEventListener('unhandledrejection', e => {
  const r = e.reason;
  // Plain API rejections ({error: '...'}) are handled where they happen; only
  // surface genuine exceptions and network failures here.
  if(r && typeof r === 'object' && typeof r.error === 'string') return;
  reportUnexpected('unhandledrejection', r);
});
