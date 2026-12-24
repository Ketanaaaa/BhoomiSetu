// i18n loader: t(), tf(), setLang(), applyStaticTranslations()

/* =====================================================================
   INTERNATIONALIZATION (EN / HI / PA)
   Covers the app's UI chrome - navigation, forms, stage/purpose names,
   dashboard and report labels, and notification templates. User-entered
   data (proposal titles, districts, audit-log detail lines) is never
   translated, same as any localized government portal. Add a language by
   adding one more key to I18N; every t() call updates automatically.
===================================================================== */

const I18N = { en: I18N_EN, hi: I18N_HI, pa: I18N_PA };

let currentLang = localStorage.getItem('bhoomisetu_lang') || 'en';
if(!I18N[currentLang]) currentLang='en';
function ui(value){
  if (currentLang !== 'hi' || typeof value !== 'string') return value;
  if (Object.hasOwn(UI_HI,value)) return UI_HI[value];
  const consent=value.match(/^Cannot advance: (.+) acquisitions require (\d+)% landowner consent .* Currently at ([\d.]+)%\./);
  if(consent) return ui(consent[1])+' अधिग्रहण में '+consent[2]+'% सहमति आवश्यक है। वर्तमान सहमति '+consent[3]+'% है। सहमति दर्ज करने के बाद पुनः प्रयास करें।';
  const required=value.match(/^(title|purpose|state|district) is required$/);
  if(required) return t('np.'+(required[1]==='title'?'projectTitle':required[1]))+' आवश्यक है।';
  if (value.includes('; ')) return value.split('; ').map(ui).join('; ');
  return value;
}
function locale(){return currentLang === 'hi' ? 'hi-IN' : currentLang === 'pa' ? 'pa-IN' : 'en-IN';}


function t(key){
  if(UI_EXTRA[key]) return UI_EXTRA[key][currentLang === 'hi' ? 1 : 0];
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
}

// Interpolates {placeholders} in a translated template with params, e.g.
// tf('notif.stage_advanced', {title:'X', stage:'Y'}) -> '"X" moved to Y.'
function tf(key, params){
  let str = t(key);
  if(!params) return str;
  for(const k in params){
    str = str.split('{' + k + '}').join(String(params[k]));
  }
  return str;
}

function setLang(lang){
  if(!I18N[lang]) return;
  currentLang = lang;
  document.documentElement.lang = lang;
  localStorage.setItem('bhoomisetu_lang', lang);
  applyStaticTranslations();
  if(typeof updateSidebarForMode === 'function' && typeof currentUser !== 'undefined' && (currentUser || publicMode)) {
    updateSidebarForMode(); renderNotifList(); updatePendingSyncBadge();
  }
  if(typeof render === 'function' && document.getElementById('main') && document.getElementById('main').style.display !== 'none'){
    // Preserve form values when the user switches language mid-work.
    const fields=[...document.querySelectorAll('#main input[id],#main select[id],#main textarea[id]')].map(el=>({id:el.id,value:el.type==='file'?null:el.value,files:el.type==='file'?[...el.files]:null,checked:el.checked}));
    render();
    for(const f of fields){
      const el=document.getElementById(f.id);
      if(!el) continue;
      if(f.files && f.files.length && typeof DataTransfer!=='undefined'){
        try{const dt=new DataTransfer();f.files.forEach(file=>dt.items.add(file));el.files=dt.files;}catch{}
      }else if(f.value!==null){el.value=f.value; if(el.type==='checkbox'||el.type==='radio')el.checked=f.checked;}
    }
    if(typeof view!=='undefined' && view==='calculator') onCalcInput();
    if(typeof view!=='undefined' && view==='proposals') applyFilters();
  }
}

// Translates elements present before login (login/register screens) and
// the always-visible sidebar chrome, via data-i18n attributes. Dynamic
// view content (Dashboard, Proposals, etc.) is translated by render()
// itself reading t() directly each time it rebuilds the DOM.
function applyStaticTranslations(){
  document.documentElement.lang=currentLang;
  document.title=ui('BhoomiSetu')+' — '+t('brand.tagline');
  document.querySelectorAll('[data-ui]').forEach(el=>el.textContent=ui(el.dataset.ui));
  document.querySelectorAll('[data-ui-aria]').forEach(el=>el.setAttribute('aria-label',ui(el.dataset.uiAria)));

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    if(el.placeholder !== undefined && el.dataset.i18nAttr === 'placeholder') el.placeholder = t(key);
    else el.textContent = t(key);
  });
  ['langSwitcher', 'langSwitcherTop'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.value = currentLang;
  });
}
