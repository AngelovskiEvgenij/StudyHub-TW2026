const crypto = require('crypto');

// Normalizează textul (spații, majuscule) și calculează SHA-256; folosit pentru detectarea duplicatelor.
function textHash(text) {
  const normalized = String(text).trim().replace(/\s+/g, ' ').toLowerCase();
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

module.exports = textHash;
