/**
 * BhoomiSetu backend - entry point.
 *
 * Dependency-free Node.js server (built-ins + node:sqlite, Node 22.5+).
 * nodemailer is the one optional dependency (real verification emails).
 *
 *   npm start        # from the project root
 *   http://localhost:3000
 *
 * Layout: config/ database/ auth/ middleware/ validators/ services/
 *         controllers/ routes/ utils/   (frontend lives in ../frontend)
 */
const { PORT, DB_PATH, IS_PRODUCTION } = require('./config');
const db = require('./database/connection');          // opens SQLite and creates/migrates the schema
const { seedAll } = require('./database/seed');
const { startScheduler } = require('./services/scheduler.service');
const server = require('./app');

seedAll();

// Last-resort process handlers: log with context instead of dying silently.
// An unhandled rejection is logged and the server keeps serving; an
// uncaught exception leaves the process in an unknown state, so it logs and
// exits (Render / a process manager restarts it).
process.on('unhandledRejection', (reason) => { console.error('Unhandled promise rejection:', reason); });
process.on('uncaughtException', (err) => { console.error('Uncaught exception, exiting:', err); process.exit(1); });

startScheduler();

server.listen(PORT, () => {
  console.log(`BhoomiSetu backend running at http://localhost:${PORT}`);
  console.log(`SQLite database file: ${DB_PATH}`);
  if (IS_PRODUCTION && !process.env.DATA_DIR) {
    console.warn('WARNING: NODE_ENV=production but DATA_DIR is not set. The database and uploads live in the app folder; on Render\'s default filesystem they are erased on every deploy/restart. Attach a persistent Disk and set DATA_DIR to its mount path.');
  }
});

// Render sends SIGTERM on deploy/restart: stop accepting connections, let
// in-flight requests finish, close the database cleanly, then exit.
function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  server.close(() => { try { db.close(); } catch { /* already closed */ } process.exit(0); });
  if (server.closeIdleConnections) server.closeIdleConnections(); // keep-alive sockets would otherwise delay exit
  setTimeout(() => process.exit(1), 10000).unref(); // don't hang forever on a stuck connection
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
