// App-wide constants (stages, purpose icons, risk colours, consent thresholds)

/* =====================================================================
   DATA
===================================================================== */
const STAGES = [
  {name:'Proposal Submitted', color:'#C1662B'},
  {name:'District/State Review', color:'#D98A3D'},
  {name:'Central Approval', color:'#E3A72E'},
  {name:'GIS Geo-Tagging', color:'#7A9E6E'},
  {name:'Compensation & R&R', color:'#4C8060'},
  {name:'Possession', color:'#1B4332'},
];

// NOTE: proposal records no longer live in the frontend. They are seeded
// and persisted server-side in the SQLite database — see SEED in server.js.

const PURPOSE_ICON = {
  'Highway':'\u{1F6E3}\uFE0F','Railway':'\u{1F686}','Irrigation':'\u{1F4A7}','Industrial Corridor':'\u{1F3ED}',
  'Renewable Energy':'\u2600\uFE0F','Urban Development':'\u{1F3D9}\uFE0F'
};

const RISK_COLORS = { Low: '#2D6A4F', Medium: '#C1662B', High: '#C1272D' };
// Mirrors the server's CONSENT_THRESHOLD (LARR Act Section 2(2)) so the
// compliance panel can show progress toward the same statutory minimum
// the advance endpoint actually enforces.
const CONSENT_THRESHOLD = { 'PPP': 70, 'Private Company': 80 };
