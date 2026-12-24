/**
 * HTTP helpers: JSON/CSV responses (with gzip), query string, request body readers.
 */
function send(res, status, data) {
  const body = JSON.stringify(data);
  // Large lists (e.g. thousands of imported proposals) compress ~10x.
  const accept = (res.req && res.req.headers['accept-encoding']) || '';
  if (body.length > 8192 && /\bgzip\b/.test(accept)) {
    const gz = require('zlib').gzipSync(body, { level: 5 });
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': gz.length });
    res.end(gz);
    return;
  }
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendCsv(res, filename, csv) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': Buffer.byteLength(csv),
  });
  res.end(csv);
}

// Parses the query string of the current request into a plain object,
// e.g. query(req).state, query(req).all.
function query(req) {
  const qIndex = req.url.indexOf('?');
  if (qIndex === -1) return {};
  const params = new URLSearchParams(req.url.slice(qIndex + 1));
  return Object.fromEntries(params.entries());
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) { // 1MB guard
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (e) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Upload is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

module.exports = { send, sendCsv, query, readJsonBody, readRawBody };
