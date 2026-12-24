/**
 * Static file server for the frontend: ETag, gzip, HTTP Range (iOS video).
 */
const fs = require('fs');
const path = require('path');
const { PUBLIC_DIR } = require('../config');
const { send } = require('../utils/http');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
};

// Static files: ETag revalidation, gzip for text assets (index.html is
// ~250 KB raw), and HTTP Range support - iOS Safari will not play the hero
// <video> unless the server answers byte-range requests with 206.
const COMPRESSIBLE_EXT = new Set(['.html', '.js', '.css', '.json', '.svg']);

const NO_CACHE_FILES = new Set(['/index.html', '/sw.js', '/manifest.json']); // must always revalidate

// The frontend is split into many .js/.css files; they must revalidate (cheap
// ETag check) so a new deploy is never masked by a day-old cached copy.
const REVALIDATE_EXT = new Set(['.html', '.js', '.css', '.json']);
const gzipCache = new Map(); // filePath -> { mtimeMs, buf }

function serveStatic(req, res) {
  let reqPath;
  try { reqPath = decodeURIComponent(req.url.split('?')[0]); }
  catch { res.writeHead(400); res.end('Bad request'); return; }
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, reqPath));
  // Compare against the directory + separator: a bare startsWith(PUBLIC_DIR)
  // would also accept a sibling such as "<PUBLIC_DIR>-private/secret".
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    const etag = `W/"${st.size}-${Math.floor(st.mtimeMs)}"`;
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'ETag': etag,
      'Accept-Ranges': 'bytes',
      'Vary': 'Accept-Encoding',
      'Cache-Control': (NO_CACHE_FILES.has(reqPath) || REVALIDATE_EXT.has(ext)) ? 'no-cache' : 'public, max-age=86400',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }

    const compressible = COMPRESSIBLE_EXT.has(ext);
    const wantsGzip = compressible && /\bgzip\b/.test(req.headers['accept-encoding'] || '');

    // Byte ranges (media). Not combined with gzip - text files are small.
    const range = !compressible && req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range) {
      let start = range[1] === '' ? NaN : Number(range[1]);
      let end = range[2] === '' ? NaN : Number(range[2]);
      if (Number.isNaN(start) && Number.isNaN(end)) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
      if (Number.isNaN(start)) { start = Math.max(0, st.size - end); end = st.size - 1; }      // suffix range: last N bytes
      else if (Number.isNaN(end) || end >= st.size) end = st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filePath, { start, end }).on('error', () => res.destroy()).pipe(res);
      return;
    }

    if (wantsGzip) {
      const cached = gzipCache.get(filePath);
      const send = (buf) => {
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': buf.length });
        res.end(req.method === 'HEAD' ? undefined : buf);
      };
      if (cached && cached.mtimeMs === st.mtimeMs) return send(cached.buf);
      fs.readFile(filePath, (e, data) => {
        if (e) { res.writeHead(404); res.end('Not found'); return; }
        require('zlib').gzip(data, { level: 6 }, (ze, buf) => {
          if (ze) { res.writeHead(200, { ...headers, 'Content-Length': data.length }); res.end(req.method === 'HEAD' ? undefined : data); return; }
          gzipCache.set(filePath, { mtimeMs: st.mtimeMs, buf });
          send(buf);
        });
      });
      return;
    }

    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
  });
}

module.exports = { serveStatic };
