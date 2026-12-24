/**
 * Single shared SQLite connection (schema is initialised on first require).
 */
const { DatabaseSync } = require('node:sqlite');
const { DB_PATH } = require('../config');
const { initSchema } = require('./schema');

// node:sqlite is built into Node 22.5+ (experimental) - no native modules to install.
const db = new DatabaseSync(DB_PATH);

// Tables must exist before any service prepares a statement at load time,
// so the schema is created here, the moment the connection is first required.
initSchema(db);

module.exports = db;
