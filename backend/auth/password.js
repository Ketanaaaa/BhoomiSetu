/**
 * Password hashing (scrypt) and user object factory.
 */
const crypto = require('crypto');

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function makeUser({ id, username, password, role, name }) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { id, username, passwordHash: hashPassword(password, salt), salt, role, name };
}

module.exports = { hashPassword, makeUser };
