// Demo data reset

async function resetData(){
  if(!confirm(currentLang==="hi"?"स्थानीय प्रदर्शन डेटा रीसेट करें? यह परिवर्तन हटाएगा।":"Reset local demo data? This removes changes.")) return;
  try{
    proposals = await apiPost('/reset');
    render();
    showToast(ui("✓ Demo data reset to defaults."));
  }catch(e){
    showToast((currentLang==='hi'?'डेटा रीसेट नहीं हुआ: ':'Could not reset data: ') + (e.error || ui("server error")));
  }
}
