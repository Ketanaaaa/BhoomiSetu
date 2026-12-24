/**
 * Government data import (CSV / GeoJSON): validate, dry-run preview, insert. Never overwrites existing records.
 */
const crypto = require('crypto');
const db = require('../database/connection');
const { ACQUISITION_TYPES, IMPORT_MAX_ROWS, PURPOSE_DELAY_FACTOR } = require('../config/domain');
const { logAction } = require('./audit.service');
const { validateProposal } = require('../validators/proposal.validator');

const importPurposes = () => new Set(Object.keys(PURPOSE_DELAY_FACTOR));

// Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF, newlines
// inside quotes. Returns an array of string arrays.
function parseCsvText(text) {
  const rows = []; let row = []; let field = ''; let inQ = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQ) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (inQ) throw new Error('CSV has an unterminated quoted field.');
  row.push(field);
  if (row.some(f => f.trim() !== '')) rows.push(row);
  return rows;
}

// Approximate polygon position: mean of the outer ring's vertices. This is
// NOT a true centroid and not survey-grade - it is recorded as approximate.
function geometryToPoint(g) {
  if (!g || typeof g !== 'object') return null;
  if (g.type === 'Point' && Array.isArray(g.coordinates)) return { lng: Number(g.coordinates[0]), lat: Number(g.coordinates[1]), approx: false };
  let ring = null;
  if (g.type === 'Polygon') ring = g.coordinates && g.coordinates[0];
  else if (g.type === 'MultiPolygon') ring = g.coordinates && g.coordinates[0] && g.coordinates[0][0];
  if (!Array.isArray(ring) || !ring.length) return null;
  const pts = ring.length > 1 ? ring.slice(0, -1) : ring;
  let sx = 0, sy = 0;
  for (const c of pts) { sx += Number(c[0]); sy += Number(c[1]); }
  return { lng: sx / pts.length, lat: sy / pts.length, approx: true };
}

// Turns file text into [{ line, raw }] where raw has the canonical keys.
function parseImportText(format, content) {
  if (typeof content !== 'string' || !content.trim()) throw new Error('The file is empty.');
  if (format === 'geojson') {
    let gj; try { gj = JSON.parse(content); } catch { throw new Error('GeoJSON could not be parsed.'); }
    const feats = gj && gj.type === 'FeatureCollection' && Array.isArray(gj.features) ? gj.features : (gj && gj.type === 'Feature' ? [gj] : null);
    if (!feats) throw new Error('GeoJSON must be a FeatureCollection or a Feature.');
    return feats.map((f, i) => {
      const props = (f && f.properties) || {};
      const pt = geometryToPoint(f && f.geometry);
      return { line: i + 1, raw: { ...props, lat: pt ? pt.lat : undefined, lng: pt ? pt.lng : undefined }, approx: !!(pt && pt.approx), noGeom: !pt };
    });
  }
  const table = parseCsvText(content);
  if (table.length < 2) throw new Error('CSV needs a header row and at least one data row.');
  const header = table[0].map(h => h.trim().toLowerCase());
  return table.slice(1).map((cells, i) => {
    const raw = {};
    header.forEach((h, j) => { if (h) raw[h] = (cells[j] || '').trim(); });
    return { line: i + 2, raw };
  });
}

function normalizeImportRow(entry) {
  const r = entry.raw; const errors = [];
  const str = k => (r[k] === undefined || r[k] === null ? '' : String(r[k]).trim());
  const body = {
    title: str('title'), purpose: str('purpose'), state: str('state'), district: str('district'),
    area: str('area'), families: str('families'), comp: str('comp'),
    lat: r.lat === undefined ? '' : r.lat, lng: r.lng === undefined ? '' : r.lng,
    parcelId: str('parcel_id'), surveyNumber: str('survey_number'), tehsil: str('tehsil'),
  };
  if (entry.noGeom) errors.push('feature has no usable geometry');
  if (body.lat === '' || body.lng === '') { if (!entry.noGeom) errors.push('lat/lng missing'); }
  errors.push(...validateProposal(body).filter(e => !(entry.noGeom && e.includes('lat/lng'))));
  const okPurposes = importPurposes();
  if (body.purpose && !okPurposes.has(body.purpose)) errors.push(`purpose must be one of: ${[...okPurposes].join(', ')}`);
  if (body.title.length > 200) errors.push('title is too long (max 200)');
  const acq = str('acquisition_type');
  if (acq && !ACQUISITION_TYPES.includes(acq)) errors.push(`acquisition_type must be one of: ${ACQUISITION_TYPES.join(', ')}`);
  const unique = [...new Set(errors)];
  return {
    errors: unique,
    value: unique.length ? null : {
      title: body.title, purpose: body.purpose, state: body.state, district: body.district,
      area: Number(body.area), families: Number(body.families) || 0, comp: Number(body.comp) || 0,
      lat: Number(body.lat), lng: Number(body.lng),
      parcel_id: body.parcelId, survey_number: body.surveyNumber, tehsil: body.tehsil,
      acquisition_type: acq || 'Government', approx: !!entry.approx,
    },
  };
}

function runImport({ format, content, sourceNote, dryRun, user }) {
  const entries = parseImportText(format, content);
  if (entries.length > IMPORT_MAX_ROWS) throw new Error(`Too many rows (${entries.length}); the limit is ${IMPORT_MAX_ROWS} per import.`);
  const existingKeys = new Set(db.prepare("SELECT state, district, parcel_id FROM proposals WHERE parcel_id <> ''").all().map(r => `${r.state}|${r.district}|${r.parcel_id}`.toLowerCase()));
  const seen = new Set(); const rejected = []; const duplicates = []; const toInsert = [];
  for (const e of entries) {
    const { errors, value } = normalizeImportRow(e);
    if (errors.length) { rejected.push({ row: e.line, errors }); continue; }
    if (value.parcel_id) {
      const key = `${value.state}|${value.district}|${value.parcel_id}`.toLowerCase();
      if (existingKeys.has(key) || seen.has(key)) { duplicates.push({ row: e.line, parcel_id: value.parcel_id }); continue; }
      seen.add(key);
    }
    toInsert.push({ line: e.line, value });
  }
  const result = { dry_run: !!dryRun, total_rows: entries.length, valid_rows: toInsert.length, rejected, duplicates, inserted: 0,
    approximate_positions: toInsert.filter(x => x.value.approx).length,
    preview: toInsert.slice(0, 5).map(x => ({ row: x.line, title: x.value.title, state: x.value.state, district: x.value.district, parcel_id: x.value.parcel_id })) };
  if (dryRun || !toInsert.length) return result;

  const note = (sourceNote || '').trim().slice(0, 200);
  const today = new Date().toISOString().slice(0, 10);
  const ins = db.prepare(`INSERT INTO proposals (id,title,purpose,state,district,area,families,comp,lat,lng,stage,date,stage_updated_at,acquisition_type,consent_percentage,sia_status,parcel_id,survey_number,tehsil,data_source,data_source_note)
                          VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,0,'Not Started',?,?,?,'govt_import',?)`);
  db.exec('BEGIN');
  try {
    for (const { value: v } of toInsert) {
      const rowNote = (note + (v.approx ? ' [position approximated from polygon]' : '')).trim();
      ins.run('g' + crypto.randomUUID().replace(/-/g, '').slice(0, 14), v.title, v.purpose, v.state, v.district, v.area, v.families, v.comp, v.lat, v.lng, today, today, v.acquisition_type, v.parcel_id, v.survey_number, v.tehsil, rowNote);
    }
    db.exec('COMMIT');
  } catch (err) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw err; }
  result.inserted = toInsert.length;
  logAction(user, 'govt_import', '', `Imported ${toInsert.length} proposal(s) from ${format.toUpperCase()}${note ? ` (${note})` : ''}; ${rejected.length} rejected, ${duplicates.length} duplicate(s) skipped`,
    { count: toInsert.length, rejected: rejected.length, duplicates: duplicates.length, format });
  return result;
}

module.exports = { runImport };
