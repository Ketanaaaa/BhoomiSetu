// Online/offline banner

function updateOfflineBanner(){
  const banner = document.getElementById('offlineBanner');
  if(banner) banner.style.display = navigator.onLine ? 'none' : 'flex';
}

window.addEventListener('online', () => { updateOfflineBanner(); syncOutbox(); });
window.addEventListener('offline', updateOfflineBanner);
