/**
 * Domain constants: workflow stages, LARR Act thresholds, upload rules, AI limits.
 */
const STAGE_COUNT = 6; // Proposal Submitted -> ... -> Possession

const STAGES_SERVER = ['Proposal Submitted', 'District/State Review', 'Central Approval', 'GIS Geo-Tagging', 'Compensation & R&R', 'Possession'];

// How many days a case can sit in a given stage before it's flagged "at risk".
// This is a rule-based first pass at the "predictive analytics" the pitch deck
// promises: it doesn't require any training data, just the timestamp of the
// last stage change, so it works from day one and can be swapped for a real
// trained model later once historical case-duration data exists.
const STAGE_RISK_DAYS = [30, 45, 60, 30, 60, Infinity]; // last stage (Possession) is never "at risk"

const DATA_SOURCES = ['demo', 'officer', 'govt_import'];

const ALLOWED_UPLOADS = new Map([
  ['application/pdf', '.pdf'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
]);

// Purpose-type delay factors: a rule-based estimate of which project
// categories tend to run into more friction under the LARR Act (broader
// Social Impact Assessment consultation, environmental clearances,
// multi-village consent) versus more linear, faster-moving categories.
// This is domain-informed, not trained on data - the demo dataset has too
// few historical stage transitions to fit a real model, and a transparent
// rule set is more appropriate for a public-sector tool anyway (an officer
// can see exactly why a case is flagged, not just trust a black box).
// LARR Act Section 2(2): prior consent of affected families is required
// only for PPP and private-company acquisitions, not for a government
// acquiring land directly for its own public purpose. Thresholds are the
// statutory minimums.
const ACQUISITION_TYPES = ['Government', 'PPP', 'Private Company'];

const CONSENT_THRESHOLD = { 'PPP': 70, 'Private Company': 80 };

const SIA_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Exempted'];

const OBJECTION_STATUSES = ['Pending', 'Reviewed', 'Resolved'];

const PURPOSE_DELAY_FACTOR = {
  'Irrigation': 12,
  'Industrial Corridor': 10,
  'Urban Development': 8,
  'Renewable Energy': 4,
  'Railway': -3,
  'Highway': -5,
};

const AI_MAX_DOCS = 6;                       // mirrors ai-service.js MAX_DOCUMENTS_PER_ASSESSMENT

const AI_MAX_TOTAL_BYTES = 18 * 1024 * 1024; // keep the inline request under Gemini's ~20MB cap

const AI_REVIEW_ACTIONS = { accept: 'ACCEPTED', dismiss: 'DISMISSED', resolve: 'RESOLVED', reopen: 'OPEN' };

const SEVERITY_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

const IMPORT_MAX_ROWS = 2000;

module.exports = { STAGE_COUNT, STAGES_SERVER, STAGE_RISK_DAYS, DATA_SOURCES, ALLOWED_UPLOADS, ACQUISITION_TYPES, CONSENT_THRESHOLD, SIA_STATUSES, OBJECTION_STATUSES, PURPOSE_DELAY_FACTOR, AI_MAX_DOCS, AI_MAX_TOTAL_BYTES, AI_REVIEW_ACTIONS, SEVERITY_ORDER, IMPORT_MAX_ROWS };
