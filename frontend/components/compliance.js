// LARR compliance form handler

async function updateCompliance(evt, id){
  evt.preventDefault();
  const acquisitionType = document.getElementById('cAcquisitionType').value;
  const consentPercentage = parseFloat(document.getElementById('cConsent').value) || 0;
  const siaStatus = document.getElementById('cSiaStatus').value;
  try{
    const updated = await apiPatch(`/proposals/${id}/compliance`, { acquisitionType, consentPercentage, siaStatus });
    const idx = proposals.findIndex(p => p.id === id);
    if(idx !== -1) proposals[idx] = updated;
    showToast(ui("✓ Compliance details updated."));
    render();
  }catch(error){
    showToast('\u26A0 ' + (error.error || ui("Could not update compliance.")));
  }
  return false;
}
