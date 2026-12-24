/**
 * Creates tables/indexes and applies in-place migrations for older databases.
 */
function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS proposals (
      id        TEXT PRIMARY KEY,
      title     TEXT NOT NULL,
      purpose   TEXT NOT NULL,
      state     TEXT NOT NULL,
      district  TEXT NOT NULL,
      area      REAL NOT NULL DEFAULT 0,
      families  INTEGER NOT NULL DEFAULT 0,
      comp      REAL NOT NULL DEFAULT 0,
      lat       REAL NOT NULL,
      lng       REAL NOT NULL,
      stage     INTEGER NOT NULL DEFAULT 0,
      date      TEXT NOT NULL,
      stage_updated_at TEXT NOT NULL DEFAULT '',
      acquisition_type TEXT NOT NULL DEFAULT 'Government',
      consent_percentage REAL NOT NULL DEFAULT 0,
      sia_status TEXT NOT NULL DEFAULT 'Not Started'
    );
  `);

  // Migration guard: older databases created before stage_updated_at existed
  // won't have the column yet. ALTER TABLE ADD COLUMN has no "IF NOT EXISTS"
  // in SQLite, so we probe for the column and add it only if missing.
  {
    const existingColumns = db.prepare("PRAGMA table_info(proposals)").all().map(c => c.name);
    if (!existingColumns.includes('stage_updated_at')) {
      db.exec("ALTER TABLE proposals ADD COLUMN stage_updated_at TEXT NOT NULL DEFAULT ''");
      db.exec("UPDATE proposals SET stage_updated_at = date WHERE stage_updated_at = ''");
    }
    // LARR Act compliance fields: acquisition_type drives the Section 2(2)
    // consent threshold (70% PPP / 80% private company; none for government
    // acquisitions), consent_percentage is the officer-reported consent
    // obtained so far, sia_status tracks the Section 4 Social Impact
    // Assessment. Existing/seeded rows default to 'Government' so they are
    // never blocked by the consent check added to the advance endpoint below.
    if (!existingColumns.includes('acquisition_type')) {
      db.exec("ALTER TABLE proposals ADD COLUMN acquisition_type TEXT NOT NULL DEFAULT 'Government'");
    }
    if (!existingColumns.includes('consent_percentage')) {
      db.exec("ALTER TABLE proposals ADD COLUMN consent_percentage REAL NOT NULL DEFAULT 0");
    }
    if (!existingColumns.includes('sia_status')) {
      db.exec("ALTER TABLE proposals ADD COLUMN sia_status TEXT NOT NULL DEFAULT 'Not Started'");
    }
    // GIS / land-record identifiers (WORK 10). All optional free text: this
    // prototype does NOT validate them against any land-records system, so
    // they are labelled as officer-entered until a government dataset is
    // imported. data_source says where the row came from:
    //   'demo'        - seeded illustrative data (every pre-existing row)
    //   'officer'     - typed in by a District Officer in this app (unverified)
    //   'govt_import' - loaded from an admin-supplied government dataset
    // Existing databases keep working: old rows become 'demo'.
    if (!existingColumns.includes('parcel_id')) db.exec("ALTER TABLE proposals ADD COLUMN parcel_id TEXT NOT NULL DEFAULT ''");
    if (!existingColumns.includes('survey_number')) db.exec("ALTER TABLE proposals ADD COLUMN survey_number TEXT NOT NULL DEFAULT ''");
    if (!existingColumns.includes('tehsil')) db.exec("ALTER TABLE proposals ADD COLUMN tehsil TEXT NOT NULL DEFAULT ''");
    if (!existingColumns.includes('data_source')) db.exec("ALTER TABLE proposals ADD COLUMN data_source TEXT NOT NULL DEFAULT 'demo'");
    if (!existingColumns.includes('data_source_note')) db.exec("ALTER TABLE proposals ADD COLUMN data_source_note TEXT NOT NULL DEFAULT ''");
    // Idempotency key for offline-queued submissions (WORK 16): the browser
    // sends the same clientRef on every retry, so a request that succeeded
    // but whose response was lost can never create a second proposal.
    if (!existingColumns.includes('client_ref')) db.exec('ALTER TABLE proposals ADD COLUMN client_ref TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_proposals_client_ref ON proposals(client_ref) WHERE client_ref IS NOT NULL');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      username      TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt          TEXT NOT NULL,
      role          TEXT NOT NULL,
      name          TEXT NOT NULL,
      email             TEXT UNIQUE,
      phone             TEXT,
      email_verified    INTEGER NOT NULL DEFAULT 0,
      verification_token TEXT,
      verification_expires INTEGER,
      google_id         TEXT UNIQUE,
      auth_provider     TEXT NOT NULL DEFAULT 'local'
    );
  `);

  // Migration guard: accounts created before Google login / email
  // verification existed won't have these columns yet.
  {
    const userColumns = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
    const addUserColumn = (name, def) => { if (!userColumns.includes(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`); };
    addUserColumn('email', 'TEXT');
    addUserColumn('phone', 'TEXT');
    addUserColumn('email_verified', 'INTEGER NOT NULL DEFAULT 0');
    addUserColumn('verification_token', 'TEXT');
    addUserColumn('verification_expires', 'INTEGER');
    addUserColumn('google_id', 'TEXT');
    addUserColumn('auth_provider', "TEXT NOT NULL DEFAULT 'local'");
    // Pre-existing demo/seeded accounts (district_officer, ministry_viewer,
    // anyone who signed up before this migration) shouldn't suddenly be
    // locked out by an email-verification gate they never had.
    db.exec("UPDATE users SET email_verified = 1 WHERE email_verified = 0 AND verification_token IS NULL AND email IS NULL");
  }

  db.exec(`CREATE TABLE IF NOT EXISTS pending_registrations (
    challenge TEXT PRIMARY KEY, user_id TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL,
    email TEXT NOT NULL, phone TEXT, password_hash TEXT NOT NULL, salt TEXT NOT NULL,
    otp_hash TEXT NOT NULL, otp_salt TEXT NOT NULL, expires INTEGER NOT NULL,
    sent_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lang TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_pending_email ON pending_registrations(email);`);

  // SQLite's ALTER TABLE ADD COLUMN can't attach a UNIQUE constraint, so for
  // databases migrated from an older schema (no email/google_id columns),
  // uniqueness is enforced here instead via a partial index - NULLs (rows
  // with no email or no Google link) are allowed to repeat, only actual
  // values must be unique.
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id        TEXT PRIMARY KEY,
      user_id   TEXT NOT NULL,
      expires   INTEGER NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp    TEXT NOT NULL,
      user_id      TEXT NOT NULL,
      username     TEXT NOT NULL,
      role         TEXT NOT NULL,
      action       TEXT NOT NULL,
      proposal_id  TEXT NOT NULL,
      detail       TEXT NOT NULL,
      params       TEXT
    );
  `);

  // Migration guard for the `params` column, added so the frontend can
  // re-render audit entries in whichever language is selected (same pattern
  // as notifications.params) instead of the English `detail` text baked in
  // at write time.
  {
    const auditColumns = db.prepare("PRAGMA table_info(audit_log)").all().map(c => c.name);
    if (!auditColumns.includes('params')) {
      db.exec("ALTER TABLE audit_log ADD COLUMN params TEXT");
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      proposal_id   TEXT NOT NULL,
      original_name TEXT NOT NULL,
      stored_name   TEXT NOT NULL UNIQUE,
      mime_type     TEXT NOT NULL,
      size          INTEGER NOT NULL,
      uploaded_by   TEXT NOT NULL,
      uploaded_at   TEXT NOT NULL,
      version       INTEGER NOT NULL DEFAULT 1,
      is_current    INTEGER NOT NULL DEFAULT 1,
      client_ref    TEXT
    );
  `);

  // Migration guard: older databases won't have version/is_current yet.
  {
    const docColumns = db.prepare("PRAGMA table_info(documents)").all().map(c => c.name);
    if (!docColumns.includes('version')) {
      db.exec("ALTER TABLE documents ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
    }
    if (!docColumns.includes('is_current')) {
      db.exec("ALTER TABLE documents ADD COLUMN is_current INTEGER NOT NULL DEFAULT 1");
    }
    if (!docColumns.includes('client_ref')) {
      db.exec('ALTER TABLE documents ADD COLUMN client_ref TEXT');
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_documents_client_ref ON documents(client_ref) WHERE client_ref IS NOT NULL');
  }

  // Notifications: role-broadcast or user-targeted alerts, with per-user read
  // tracking in a separate table (since a broadcast to "every district
  // officer" is one row, but each officer reads it independently).
  db.exec(`
    CREATE TABLE IF NOT EXISTS notifications (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at    TEXT NOT NULL,
      audience_role TEXT,
      user_id       TEXT,
      proposal_id   TEXT,
      kind          TEXT NOT NULL,
      message       TEXT NOT NULL,
      params        TEXT
    );
  `);

  // Migration guard for the `params` column (structured data behind each
  // notification's `message`, e.g. {title, stageIndex}) added so the
  // frontend can re-render notifications in whichever language the user has
  // selected, instead of being stuck with the English sentence baked in at
  // write time.
  {
    const notifColumns = db.prepare("PRAGMA table_info(notifications)").all().map(c => c.name);
    if (!notifColumns.includes('params')) {
      db.exec("ALTER TABLE notifications ADD COLUMN params TEXT");
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS notification_reads (
      notification_id INTEGER NOT NULL,
      user_id          TEXT NOT NULL,
      read_at          TEXT NOT NULL,
      PRIMARY KEY (notification_id, user_id)
    );
  `);

  // Tracks which proposals we've already raised an at-risk notification for,
  // so the periodic scan (below) doesn't re-notify every hour for the same
  // case sitting in the same stage.
  db.exec(`
    CREATE TABLE IF NOT EXISTS risk_notified (
      proposal_id TEXT NOT NULL,
      stage       INTEGER NOT NULL,
      PRIMARY KEY (proposal_id, stage)
    );
  `);

  // Public objections (LARR Act Section 15: any affected person may object
  // to a preliminary notification within 60 days, heard by the Collector).
  // Filing is open to anyone - no login required - since the people most
  // likely to object are landowners, not necessarily platform account
  // holders; the district officer reviews and responds.
  db.exec(`
    CREATE TABLE IF NOT EXISTS objections (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      proposal_id      TEXT NOT NULL,
      name             TEXT NOT NULL,
      contact          TEXT,
      message          TEXT NOT NULL,
      filed_at         TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'Pending',
      officer_response TEXT,
      responded_at     TEXT,
      responded_by     TEXT
    );
  `);

  // A lightweight, rule-based precedent library: past dispute
  // situations/resolutions that officers can search and that get
  // surfaced (by simple tag overlap, not ML) against a case's purpose and
  // open objections - institutional memory without a training pipeline.
  db.exec(`
    CREATE TABLE IF NOT EXISTS precedents (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      title      TEXT NOT NULL,
      tags       TEXT NOT NULL,
      situation  TEXT NOT NULL,
      resolution TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // AI Proposal Auditor: one row per "Run AI Proposal Assessment" click.
  // raw_result holds the full validated JSON the model returned (no
  // secrets ever land here - see ai-service.js's redaction of what's sent
  // TO the model in the first place). Findings are stored as their own
  // rows (not nested JSON) specifically so an officer's review action on
  // one finding is a normal, indexable row update - not a JSON-blob edit.
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_assessments (
      id             TEXT PRIMARY KEY,
      proposal_id    TEXT NOT NULL,
      requested_by   TEXT NOT NULL,
      provider       TEXT NOT NULL,
      model          TEXT,
      status         TEXT NOT NULL,
      overall_status TEXT,
      summary        TEXT,
      confidence     REAL,
      raw_result     TEXT,
      error_reason   TEXT,
      documents_used TEXT,
      created_at     TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_findings (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_id   TEXT NOT NULL,
      proposal_id     TEXT NOT NULL,
      category        TEXT NOT NULL,
      severity        TEXT NOT NULL,
      title           TEXT NOT NULL,
      explanation     TEXT NOT NULL,
      evidence        TEXT,
      recommendation  TEXT,
      status          TEXT NOT NULL DEFAULT 'OPEN',
      officer_comment TEXT,
      reviewed_by     TEXT,
      reviewed_at     TEXT,
      created_at      TEXT NOT NULL
    );
  `);

  // Indexes for the foreign-key-shaped lookups this app actually does
  // (everything is "give me all X for this proposal_id" or "for this
  // user_id") - SQLite doesn't create these automatically for plain TEXT
  // columns the way it does for declared FOREIGN KEY/PRIMARY KEY columns.
  db.exec('CREATE INDEX IF NOT EXISTS idx_documents_proposal ON documents(proposal_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_objections_proposal ON objections(proposal_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_notifications_role ON notifications(audience_role)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_audit_log_proposal ON audit_log(proposal_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_ai_assessments_proposal ON ai_assessments(proposal_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_ai_findings_assessment ON ai_findings(assessment_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_ai_findings_proposal ON ai_findings(proposal_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_audit_log_timestamp ON audit_log(timestamp)');
  db.exec("CREATE INDEX IF NOT EXISTS idx_ai_assessments_latest ON ai_assessments(proposal_id, status, created_at)");
}

module.exports = { initSchema };
