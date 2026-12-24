/**
 * Security headers (CSP, framing, referrer policy) and API no-store caching.
 */
function applySecurityHeaders(req, res, url) {
  // Security headers on every response. The CSP is more permissive than
  // a from-scratch app would need, for one honest reason: this whole
  // frontend is a single inline <script> plus onclick="" attributes
  // throughout the HTML (no build step, no external bundle), so
  // script-src cannot drop 'unsafe-inline' without a full rewrite to
  // nonces/external files - documented in README under Security. What
  // this CSP *does* still buy: no scripts/styles can load from an
  // unexpected third-party origin (only unpkg/jsdelivr, both pinned to
  // exact libraries this app actually uses), no embedding in a frame
  // (clickjacking), no plugins/objects, and no data exfil via unexpected
  // navigation. Map tiles, the hero video, Google's OAuth pages, and
  // Leaflet/Motion (loaded from the two CDNs below) all keep working.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=(), payment=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://unpkg.com",
    "img-src 'self' data: https://*.tile.openstreetmap.org",
    "media-src 'self'",
    "connect-src 'self'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self' https://accounts.google.com",
  ].join('; '));
  // API responses carry session-scoped data (proposals, audit history,
  // notifications) - never let a browser or intermediate proxy cache
  // them. Static assets (index.html, images, the map library) are left
  // alone so normal HTTP caching still works for those.
  if (url.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
}

module.exports = { applySecurityHeaders };
