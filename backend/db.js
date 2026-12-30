const { Pool, types } = require('pg');

// Timestamps and COUNT(*) are 64-bit in Postgres; all of ours fit in a JavaScript number.
types.setTypeParser(types.builtins.INT8, Number);

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to your Postgres connection string.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30000 });
// The database may close idle connections (Neon sleeps when unused). The pool replaces them.
pool.on('error', (e) => console.error('Idle database connection closed:', e.message));

// Queries are written with ? placeholders.
function helpers(client) {
  const query = (sql, args) => {
    let n = 0;
    return client.query(sql.replace(/\?/g, () => `$${++n}`), args);
  };
  return {
    get: async (sql, ...args) => (await query(sql, args)).rows[0],
    all: async (sql, ...args) => (await query(sql, args)).rows,
    run: async (sql, ...args) => (await query(sql, args)).rowCount,
  };
}

async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(helpers(client));
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL,            -- private, used only to sign in
  password TEXT NOT NULL,
  recovery TEXT NOT NULL,
  pen TEXT NOT NULL,                 -- the random name everyone sees
  timezone TEXT NOT NULL DEFAULT 'UTC'
);
CREATE UNIQUE INDEX IF NOT EXISTS members_username ON members (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS members_pen ON members (lower(pen));
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  title TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  plan_if TEXT NOT NULL DEFAULT '',
  plan_then TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  topic TEXT NOT NULL,
  target_date TEXT,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','done','rest')),
  stuck BOOLEAN NOT NULL DEFAULT FALSE,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL,
  active_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals ON DELETE CASCADE,
  title TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS checkins (
  task_id INTEGER NOT NULL REFERENCES tasks ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (task_id, day)
);
CREATE TABLE IF NOT EXISTS updates (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals ON DELETE CASCADE,
  body TEXT NOT NULL,
  progress INTEGER NOT NULL,
  stuck BOOLEAN NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES goals ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  helped BOOLEAN NOT NULL DEFAULT FALSE,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS reactions (
  goal_id INTEGER NOT NULL REFERENCES goals ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  type TEXT NOT NULL,
  PRIMARY KEY (goal_id, member_id, type)
);
CREATE TABLE IF NOT EXISTS follows (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  followed_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  PRIMARY KEY (member_id, followed_id)
);
CREATE TABLE IF NOT EXISTS blocks (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  PRIMARY KEY (member_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS forums (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  owner_id INTEGER REFERENCES members ON DELETE SET NULL
);
-- joined is FALSE while an invitation waits for an answer.
CREATE TABLE IF NOT EXISTS forum_members (
  forum_id INTEGER NOT NULL REFERENCES forums ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  joined BOOLEAN NOT NULL,
  since BIGINT NOT NULL,
  PRIMARY KEY (forum_id, member_id)
);
-- A thread has a title and no parent; a reply has a parent.
CREATE TABLE IF NOT EXISTS forum_posts (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  forum_id INTEGER NOT NULL REFERENCES forums ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  parent_id INTEGER REFERENCES forum_posts ON DELETE CASCADE,
  goal_id INTEGER REFERENCES goals ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS letters (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  opens_on TEXT NOT NULL,
  written_on TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  from_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  text TEXT NOT NULL,
  link TEXT NOT NULL,
  seen BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  target TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  PRIMARY KEY (member_id, target, target_id)
);
ALTER TABLE notes ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'cheer';
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_target_check;
ALTER TABLE updates ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'done';
-- Letterbox: letters between two members.
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  seen BOOLEAN NOT NULL DEFAULT FALSE,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_to ON messages (to_id, from_id);
CREATE INDEX IF NOT EXISTS messages_from ON messages (from_id, to_id);
-- Chat rooms. A member goes by a different alias each day, so chat can't be tied to their resolutions.
CREATE TABLE IF NOT EXISTS aliases (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (member_id, day)
);
CREATE TABLE IF NOT EXISTS chat (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room TEXT NOT NULL,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  alias TEXT NOT NULL,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_room ON chat (room, id);
CREATE TABLE IF NOT EXISTS chat_mutes (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  muted_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (member_id, muted_id, day)
);
CREATE TABLE IF NOT EXISTS answers (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  day TEXT NOT NULL,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL,
  UNIQUE (member_id, day)
);
CREATE TABLE IF NOT EXISTS intentions (
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  week TEXT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (member_id, week)
);
-- Message in a bottle. member_id wrote it; finder_id is whoever picked it up. seen columns hold the last reply each has read.
CREATE TABLE IF NOT EXISTS bottles (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  finder_id INTEGER REFERENCES members ON DELETE CASCADE,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  writer_seen INTEGER NOT NULL DEFAULT 0,
  finder_seen INTEGER NOT NULL DEFAULT 0,
  ended BOOLEAN NOT NULL DEFAULT FALSE,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
-- Who put a bottle back, so it never washes up for them again.
CREATE TABLE IF NOT EXISTS bottle_passes (
  bottle_id INTEGER NOT NULL REFERENCES bottles ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  PRIMARY KEY (bottle_id, member_id)
);
CREATE TABLE IF NOT EXISTS bottle_messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bottle_id INTEGER NOT NULL REFERENCES bottles ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
-- Circles: up to 8 strangers with the same topic, for 30 days. Names are made up per circle.
CREATE TABLE IF NOT EXISTS circles (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic TEXT NOT NULL,
  starts TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS circle_members (
  circle_id INTEGER NOT NULL REFERENCES circles ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  name TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  gone BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (circle_id, member_id)
);
CREATE TABLE IF NOT EXISTS circle_messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  circle_id INTEGER NOT NULL REFERENCES circles ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS circle_days (
  circle_id INTEGER NOT NULL REFERENCES circles ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  day TEXT NOT NULL,
  PRIMARY KEY (circle_id, member_id, day)
);
CREATE TABLE IF NOT EXISTS comebacks (
  goal_id INTEGER NOT NULL REFERENCES goals ON DELETE CASCADE,
  day TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (goal_id, day)
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  goal_id INTEGER NOT NULL UNIQUE REFERENCES goals ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
-- Opinions: short posts that aren't tied to a resolution.
CREATE TABLE IF NOT EXISTS opinions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  topic TEXT NOT NULL,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS opinion_replies (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opinion_id INTEGER NOT NULL REFERENCES opinions ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  body TEXT NOT NULL,
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS opinion_agrees (
  opinion_id INTEGER NOT NULL REFERENCES opinions ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members ON DELETE CASCADE,
  PRIMARY KEY (opinion_id, member_id)
);
CREATE TABLE IF NOT EXISTS adults (
  member_id INTEGER PRIMARY KEY REFERENCES members ON DELETE CASCADE
);
`;

// The first version of Sprout stored emails. Its tables can't be reused.
async function migrate() {
  const old = await pool.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'accounts' AND table_schema = current_schema()");
  if (old.rowCount) throw new Error('This database holds an older version of Sprout. Point DATABASE_URL at a new, empty database.');
  await pool.query(SCHEMA);
}

module.exports = { pool, transaction, migrate, ...helpers(pool) };
