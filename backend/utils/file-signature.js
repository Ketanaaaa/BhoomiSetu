/**
 * Magic-byte checks for uploaded files.
 */
// The client-declared Content-Type on a multipart part is just a string
// it typed in - trusting it alone lets someone upload a renamed .html/.js
// file labelled "application/pdf" (MIME spoofing). This checks the
// file's actual leading bytes against the declared type, closing that
// gap without a new dependency.
const FILE_SIGNATURES = {
  'application/pdf': [Buffer.from('25504446', 'hex')],           // %PDF
  'image/png': [Buffer.from('89504e470d0a1a0a', 'hex')],          // \x89PNG\r\n\x1a\n
  'image/jpeg': [Buffer.from('ffd8ff', 'hex')],                   // JPEG SOI marker
};

function matchesFileSignature(mimeType, data) {
  const signatures = FILE_SIGNATURES[mimeType];
  if (!signatures) return false;
  return signatures.some(sig => data.length >= sig.length && data.subarray(0, sig.length).equals(sig));
}

module.exports = { matchesFileSignature };
