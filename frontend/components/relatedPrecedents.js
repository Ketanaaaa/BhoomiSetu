// Related precedents box

async function loadRelatedPrecedents(id){
  const box = document.getElementById('relatedPrecedents');
  if(!box) return;
  try{
    const precedents = await apiGet(`/proposals/${id}/precedents`);
    if(view !== 'detail') return;
    if(precedents.length){
      box.style.display = '';
      box.innerHTML = `<h3>${t('prec.relatedTitle')}</h3><p class="hint">${t('prec.relatedSub')}</p>` + precedents.map(precedentCard).join('');
    } else {
      box.style.display = 'none';
      box.innerHTML = '';
    }
  }catch(error){ box.style.display = 'none'; box.innerHTML = ''; }
}
