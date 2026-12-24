/**
 * CSV serialisation (RFC 4180 quoting, CRLF).
 */
function toCsv(rows, columns) {
  const escape = (v) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Prevent spreadsheet formula injection from officer-entered text.
    if (typeof v === "string" && /^[\s]*[=+\-@]/.test(s)) s = "\u0027" + s;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map(c => escape(c.label)).join(',');
  const lines = rows.map(row => columns.map(c => escape(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

module.exports = { toCsv };
