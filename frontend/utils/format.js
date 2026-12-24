// Formatting helpers

/* =====================================================================
   HELPERS
===================================================================== */
function fmtHa(n){ return n.toLocaleString(locale()) + ' ' + t('ui.ha'); }
function fmtCr(n){ return '\u20B9' + n.toLocaleString(locale()) + ' ' + t('ui.cr'); }
function fmtNum(n){ return n.toLocaleString(locale()); }
function stageColor(i){ return STAGES[i].color; }
function stageName(i){ return t('stage.' + i); }
// Falls back to the raw stored value if a purpose has no translation entry
// (shouldn't happen for the fixed dropdown list, but keeps this safe).
function purposeName(purpose){
  const key = 'purpose.' + purpose;
  const val = t(key);
  return val === key ? escapeHtml(purpose) : val; // unknown/legacy purposes must never inject markup
}
