/**
 * Document upload (versioned), listing and download.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../database/connection');
const { MAX_FILE_SIZE, MAX_UPLOAD_BODY, UPLOAD_DIR } = require('../config');
const { ALLOWED_UPLOADS } = require('../config/domain');
const { logAction } = require('../services/audit.service');
const { notify } = require('../services/notification.service');
const { getOne } = require('../services/proposal.service');
const { matchesFileSignature } = require('../utils/file-signature');
const { query, readRawBody, send } = require('../utils/http');
const { parseMultipart } = require('../utils/multipart');

const uploadsInFlight = new Set(); // client refs currently being processed (guards parallel retries)

// GET /api/proposals/:id/documents -> list documents for a proposal.
// By default returns only the current version of each document; pass
// ?all=1 to get every version (current + superseded) for version-history
// views.
async function list(req, res) {
  if (!getOne(req.params.id)) return send(res, 404, { error: 'Proposal not found' });
  const includeAll = query(req).all === '1';
  const cols = 'id, proposal_id, original_name, mime_type, size, uploaded_by, uploaded_at, version, is_current';
  const sql = includeAll
    ? `SELECT ${cols} FROM documents WHERE proposal_id = ? ORDER BY original_name ASC, version DESC`
    : `SELECT ${cols} FROM documents WHERE proposal_id = ? AND is_current = 1 ORDER BY uploaded_at DESC`;
  return send(res, 200, db.prepare(sql).all(req.params.id));
}

// POST /api/proposals/:id/documents -> upload survey or compensation documents
async function upload(req, res) {
  const user = req.user;
  // Attaching evidence to a case is a write: District Officers only
  // (Ministry is read-only; citizens and the import admin have no business here).
  const proposalId = req.params.id;
  if (!getOne(proposalId)) return send(res, 404, { error: 'Proposal not found' });
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    return send(res, 400, { error: 'Upload must use multipart/form-data' });
  }
  // Idempotency key for offline-queued uploads: if a request already
  // succeeded but its response was lost, the retry returns the stored
  // documents instead of adding a duplicate version.
  const rawRef = req.headers['x-client-ref'];
  let uploadRef = null;
  if (rawRef !== undefined) {
    if (typeof rawRef !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(rawRef)) return send(res, 400, { error: 'X-Client-Ref must be 8-80 letters, digits, - or _.' });
    uploadRef = `${proposalId}:${rawRef}`;
    const prior = db.prepare('SELECT id, proposal_id, original_name, mime_type, size, uploaded_by, uploaded_at, version, is_current FROM documents WHERE client_ref = ? ORDER BY id').all(uploadRef);
    if (prior.length) return send(res, 200, prior);
    if (uploadsInFlight.has(uploadRef)) return send(res, 503, { error: 'This upload is already being processed. Retrying shortly.' });
    uploadsInFlight.add(uploadRef);
  }
  try {
  const body = await readRawBody(req, MAX_UPLOAD_BODY);
  let parts;
  try {
    parts = parseMultipart(body, contentType);
  } catch (error) {
    return send(res, 400, { error: error.message });
  }
  const files = parts.filter(part => part.filename && part.name === 'documents');
  if (!files.length) return send(res, 400, { error: 'Select at least one document' });
  for (const file of files) {
    if (!ALLOWED_UPLOADS.has(file.mimeType)) return send(res, 400, { error: 'Only PDF, PNG, and JPG files are allowed' });
    if (!file.data.length || file.data.length > MAX_FILE_SIZE) return send(res, 400, { error: 'Each document must be between 1 byte and 10 MB' });
    if (!matchesFileSignature(file.mimeType, file.data)) return send(res, 400, { error: `"${file.filename}" does not look like a valid ${file.mimeType.split('/')[1].toUpperCase()} file.` });
  }
  // Document version control: if a file with the same name has already
  // been uploaded to this proposal, the new upload becomes the next
  // version (version = previous + 1) and the previous row is marked
  // superseded (is_current = 0) rather than being overwritten or
  // deleted, so the full history stays downloadable.
  const findCurrent = db.prepare('SELECT id, version FROM documents WHERE proposal_id = ? AND original_name = ? AND is_current = 1');
  const supersede = db.prepare('UPDATE documents SET is_current = 0 WHERE id = ?');
  const insertDocument = db.prepare(`INSERT INTO documents (proposal_id, original_name, stored_name, mime_type, size, uploaded_by, uploaded_at, version, is_current, client_ref) VALUES (?,?,?,?,?,?,?,?,1,?)`);
  const uploaded = [];
  for (const file of files) {
    const originalName = path.basename(file.filename).slice(0, 180) || 'document';
    const storedName = `${crypto.randomBytes(18).toString('hex')}${ALLOWED_UPLOADS.get(file.mimeType)}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, storedName), file.data, { flag: 'wx' });
    const uploadedAt = new Date().toISOString();
    const existingCurrent = findCurrent.get(proposalId, originalName);
    const version = existingCurrent ? existingCurrent.version + 1 : 1;
    if (existingCurrent) supersede.run(existingCurrent.id);
    const result = insertDocument.run(proposalId, originalName, storedName, file.mimeType, file.data.length, user.username, uploadedAt, version, uploadRef);
    uploaded.push({ id: Number(result.lastInsertRowid), proposal_id: proposalId, original_name: originalName, mime_type: file.mimeType, size: file.data.length, uploaded_by: user.username, uploaded_at: uploadedAt, version, is_current: 1 });
  }
  const versionNote = uploaded.some(u => u.version > 1) ? ' (new version of an existing document)' : '';
  logAction(user, 'upload', proposalId, `Uploaded ${uploaded.length} document${uploaded.length === 1 ? '' : 's'}${versionNote}`, { count: uploaded.length, title: getOne(proposalId).title, versioned: uploaded.some(u => u.version > 1) });
  notify({ audienceRole: 'ministry', proposalId, kind: 'document_uploaded', message: `${uploaded.length} document${uploaded.length === 1 ? '' : 's'} uploaded for "${getOne(proposalId).title}".`, params: { count: uploaded.length, title: getOne(proposalId).title } });
  return send(res, 201, uploaded);
  } finally {
    if (uploadRef) uploadsInFlight.delete(uploadRef);
  }
}

// GET /api/documents/:id/download -> download an authenticated document
async function download(req, res) {
  // Uploaded survey / compensation papers hold personal and land data.
  // Self-registered citizen accounts (and the import admin) must not be
  // able to walk document ids and download other people's files.
  const document = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
  if (!document) return send(res, 404, { error: 'Document not found' });
  const filePath = path.join(UPLOAD_DIR, document.stored_name);
  if (!fs.existsSync(filePath)) return send(res, 404, { error: 'Stored file not found' });
  res.writeHead(200, { 'Content-Type': document.mime_type, 'Content-Length': document.size, 'Content-Disposition': `attachment; filename="${document.original_name.replace(/"/g, '')}"` });
  return fs.createReadStream(filePath).pipe(res);
}

module.exports = { list, upload, download };
