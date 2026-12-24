// Toast component

function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = ui(msg);
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(()=> t.classList.remove('show'), 2800);
}
