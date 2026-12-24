// Compensation calculator page

/* =====================================================================
   COMPENSATION CALCULATOR
   A standalone, public-accessible estimator implementing the actual LARR
   Act 2013 formula (Section 26 + Second Schedule multiplication factor +
   Section 30(2) solatium) rather than a free-text guess. Available to
   public visitors too - this is as much a citizen transparency tool as an
   officer aid: "how much could I get for my land?" is exactly the kind of
   question the Act's own formula can answer.
===================================================================== */
function viewCalculator(){
  return `
    <div class="topbar">
      <div>
        <h1>${ui("Compensation Calculator")}</h1>
        <p class="sub">${ui("Estimate compensation under the Right to Fair Compensation and Transparency in Land Acquisition, Rehabilitation and Resettlement Act, 2013.")}</p>
      </div>
    </div>
    <div class="empty-hint">${ui("Informational estimate only. The actual award depends on the competent authority, applicable provisions and additional items not modelled here (including rehabilitation and other compensation components).")}</div>
    <div class="grid-2">
      <div class="panel">
        <h3>${ui("Inputs")}</h3>
        <div class="form-grid">
          <div class="field full">
            <label>${t('calc.area')}</label>
            <input type="number" id="calcArea" min="0" step="0.01" value="1">
          </div>
          <div class="field full">
            <label>${t('calc.marketValue')}</label>
            <input type="number" id="calcMarketValue" min="0" step="0.1" value="50">
            <div class="helptext">${ui("Use the circle rate / recent registered sale-deed value for similar land nearby.")}</div>
          </div>
          <div class="field full">
            <label>${t('calc.areaType')}</label>
            <select id="calcAreaType">
              <option value="urban">${t('calc.urban')}</option>
              <option value="rural" selected>${t('calc.rural')}</option>
            </select>
          </div>
          <div class="field full" id="calcMultiplierField">
            <label>${ui("Rural multiplication factor")} <span id="calcMultiplierValue"></span></label>
            <input type="range" id="calcMultiplier" min="1" max="2" step="0.1" value="1.5">
            <div class="helptext">${ui("State-notified illustrative factor: 1–2× based on distance from the nearest urban area.")}</div>
          </div>
          <div class="field full">
            <label>${t('calc.assets')}</label>
            <input type="number" id="calcAssets" min="0" step="0.1" value="0">
          </div>
        </div>
      </div>
      <div class="panel">
        <h3>${ui("Estimated compensation")}</h3>
        <div id="calcBreakdown"></div>
      </div>
    </div>
  `;
}

function computeLarrCompensation(){
  const area = Math.max(0,parseFloat(document.getElementById('calcArea').value) || 0);
  const marketValue = Math.max(0,parseFloat(document.getElementById('calcMarketValue').value) || 0);
  const areaType = document.getElementById('calcAreaType').value;
  const multiplier = areaType === 'rural' ? (parseFloat(document.getElementById('calcMultiplier').value) || 1) : 1;
  const assets = Math.max(0,parseFloat(document.getElementById('calcAssets').value) || 0);

  const baseLandValueLakh = marketValue * area * multiplier;
  const preSolatiumLakh = baseLandValueLakh + assets;
  const solatiumLakh = preSolatiumLakh; // Section 30(2): 100% solatium
  const totalLakh = preSolatiumLakh + solatiumLakh;
  return { area, marketValue, areaType, multiplier, assets, baseLandValueLakh, preSolatiumLakh, solatiumLakh, totalLakh, totalCr: totalLakh / 100 };
}

function renderCalc(){
  const box = document.getElementById('calcBreakdown');
  if(!box) return;
  const r = computeLarrCompensation();
  const lakh = (n) => '\u20B9' + n.toLocaleString('en-IN', {maximumFractionDigits:1}) + ' ' + t('ui.lakh');
  box.innerHTML = `
    <table class="report-table">
      <tbody>
        <tr><td>${ui("Base land value (market value × area × factor)")}</td><td style="text-align:right;">${lakh(r.baseLandValueLakh)}</td></tr>
        <tr><td>${ui("+ Value of assets (trees / wells / structures)")}</td><td style="text-align:right;">${lakh(r.assets)}</td></tr>
        <tr><td>${ui("= Compensation before solatium")}</td><td style="text-align:right;">${lakh(r.preSolatiumLakh)}</td></tr>
        <tr><td>${ui("+ Solatium (100% — Section 30(2))")}</td><td style="text-align:right;">${lakh(r.solatiumLakh)}</td></tr>
      </tbody>
    </table>
    <div class="kpi-card" style="margin-top:16px;">
      <div class="kpi-label">${t('calc.totalLabel')}</div>
      <div class="kpi-value">${fmtCr(Math.round(r.totalCr * 100) / 100)}</div>
      <div class="kpi-delta">${lakh(r.totalLakh)}</div>
    </div>
    ${(!publicMode && role === 'district') ? `<button type="button" class="btn btn-primary btn-sm" style="margin-top:14px;width:100%;justify-content:center;" onclick="usePrefillComp(${r.totalCr})">${t('calc.useInProposal')}</button>` : ''}
  `;
}

function attachCalculatorHandlers(){
  ['calcArea','calcMarketValue','calcAreaType','calcMultiplier','calcAssets'].forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.addEventListener('input', onCalcInput);
  });
  onCalcInput();
}

function onCalcInput(){
  const areaType = document.getElementById('calcAreaType').value;
  const multiplierField = document.getElementById('calcMultiplierField');
  if(multiplierField) multiplierField.style.display = areaType === 'rural' ? '' : 'none';
  const mv = document.getElementById('calcMultiplierValue');
  if(mv) mv.textContent = '(' + parseFloat(document.getElementById('calcMultiplier').value).toFixed(1) + '\u00D7)';
  renderCalc();
}

function usePrefillComp(cr){
  window._prefillComp = Math.round(cr * 100) / 100;
  setView('new');
  showToast(ui("Compensation estimate applied — review and adjust before submitting."));
}
