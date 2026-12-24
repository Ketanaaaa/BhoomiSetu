/**
 * Minimal multipart/form-data parser (dependency-free).
 */
function parseMultipart(body, contentType) {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) throw new Error('Missing multipart boundary');
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const parts = [];
  let start = 0;
  while (start < body.length) {
    const boundaryStart = body.indexOf(boundary, start);
    if (boundaryStart === -1) break;
    const partStart = boundaryStart + boundary.length;
    if (body.slice(partStart, partStart + 2).toString() === '--') break;
    const contentStart = partStart + 2;
    const nextBoundary = body.indexOf(boundary, contentStart);
    if (nextBoundary === -1) break;
    const part = body.slice(contentStart, nextBoundary - 2);
    const separator = Buffer.from('\r\n\r\n');
    const headerEnd = part.indexOf(separator);
    if (headerEnd !== -1) {
      const headers = part.slice(0, headerEnd).toString('utf8');
      const dispositionHeader = headers.match(/content-disposition:\s*([^\r\n]+)/i);
      const type = headers.match(/content-type:\s*([^\r\n]+)/i);
      const name = dispositionHeader && dispositionHeader[1].match(/(?:^|;)\s*name="([^"]*)"/i);
      const filename = dispositionHeader && dispositionHeader[1].match(/(?:^|;)\s*filename="([^"]*)"/i);
      if (name) {
        parts.push({ name: name[1], filename: filename ? filename[1] : '', mimeType: type ? type[1].trim().toLowerCase() : '', data: part.slice(headerEnd + separator.length) });
      }
    }
    start = nextBoundary;
  }
  return parts;
}

module.exports = { parseMultipart };
