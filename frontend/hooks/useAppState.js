// Global app state shared by all pages

let proposals = [];
let serverConfig = { demoResetEnabled: false, aiConfigured: false, production: false };
let aiOverview = null; // officer-only roll-up of AI findings (null for citizens/public)
let role = 'district';
let currentUser = null;
let view = 'dashboard';
let pendingLatLng = null;
// Public/citizen mode: a no-login, read-only view of the dashboard and map,
// for the "Citizens: public accountability" stakeholder from the pitch deck.
// It reuses GET /api/proposals, which has always been unauthenticated.
let publicMode = false;
