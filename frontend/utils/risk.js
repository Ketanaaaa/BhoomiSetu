// Risk factor text helpers

// Rebuilds a case's risk-factor sentences from the server's structured
// codes+params (risk_factor_codes) via the risk.factor.* templates, so
// they read correctly in the selected language. Falls back to the
// English risk_factors strings for any older/unexpected shape.
function riskFactorTexts(p){
  if(p.risk_factor_codes && p.risk_factor_codes.length){
    return p.risk_factor_codes.map(f => {
      const params = { ...f.params };
      if(params.purpose) params.purpose = purposeName(params.purpose);
      return tf('risk.factor.' + f.code, params);
    });
  }
  return p.risk_factors || [];
}
