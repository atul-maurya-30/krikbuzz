import { MongoClient } from 'mongodb';
import crypto from 'node:crypto';
import { config } from './config.js';
import { hashPassword } from './auth.js';

let useMongo = false;
let mongoClient = null;
let db = null;
let sqlite = null;

function mapMatchDoc(m) {
  if (!m) return null;
  return {
    id: m.id,
    title: m.title,
    teamA: m.team_a,
    teamB: m.team_b,
    oversPerInnings: Number(m.overs_per_innings),
    status: m.status,
    currentCycle: Number(m.current_cycle || 1),
    lastSeq: Number(m.last_seq || 0)
  };
}

function mapBallDoc(r) {
  if (!r) return null;
  return {
    id: r.id ?? String(r._id ?? r.seq),
    matchId: r.match_id,
    cycle: Number(r.cycle || 1),
    seq: Number(r.seq),
    innings: Number(r.innings),
    over: Number(r.over_num),
    ballInOver: Number(r.ball_in_over),
    runs: Number(r.runs),
    extras: Number(r.extras),
    extraType: r.extra_type || null,
    isLegal: Boolean(r.is_legal),
    isWicket: Boolean(r.is_wicket),
    wicketType: r.wicket_type || null,
    batsman: r.batsman,
    bowler: r.bowler,
    commentary: r.commentary || '',
    createdAt: r.created_at
  };
}

export async function initDb() {
  const uri = config.mongodbUri.trim();
  const hasRealMongoUri = uri && !uri.includes('<db_password>');

  if (uri && !hasRealMongoUri) {
    console.warn('[DB] MONGODB_URI still contains <db_password> placeholder — using local SQLite fallback until password is set in .env');
  }

  if (hasRealMongoUri) {
    useMongo = true;
    mongoClient = new MongoClient(uri);
    await mongoClient.connect();
    db = mongoClient.db(config.mongodbDbName);

    await Promise.all([
      db.collection('users').createIndex({ email: 1 }, { unique: true }),
      db.collection('matches').createIndex({ id: 1 }, { unique: true }),
      db.collection('balls').createIndex({ match_id: 1, seq: 1 }, { unique: true }),
      db.collection('balls').createIndex({ match_id: 1, cycle: 1, seq: 1 }),
      db.collection('predictions').createIndex(
        { match_id: 1, cycle: 1, user_id: 1, innings: 1, over_num: 1 },
        { unique: true }
      ),
      db.collection('chat_messages').createIndex({ match_id: 1, created_at: -1 }),
      db.collection('innings_summaries').createIndex(
        { match_id: 1, cycle: 1, innings: 1 },
        { unique: true }
      )
    ]);
    console.log(`[DB] Connected to MongoDB Atlas (db: ${config.mongodbDbName})`);
  } else {
    useMongo = false;
    const { DatabaseSync } = await import('node:sqlite');
    sqlite = new DatabaseSync(config.sqlitePath);
    sqlite.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'fan',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        team_a TEXT NOT NULL,
        team_b TEXT NOT NULL,
        overs_per_innings INTEGER NOT NULL DEFAULT 5,
        status TEXT NOT NULL DEFAULT 'live',
        current_cycle INTEGER NOT NULL DEFAULT 1,
        last_seq INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS balls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL DEFAULT 1,
        seq INTEGER NOT NULL,
        innings INTEGER NOT NULL,
        over_num INTEGER NOT NULL,
        ball_in_over INTEGER NOT NULL,
        runs INTEGER NOT NULL DEFAULT 0,
        extras INTEGER NOT NULL DEFAULT 0,
        extra_type TEXT,
        is_legal INTEGER NOT NULL DEFAULT 1,
        is_wicket INTEGER NOT NULL DEFAULT 0,
        wicket_type TEXT,
        batsman TEXT NOT NULL,
        bowler TEXT NOT NULL,
        commentary TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(match_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_balls_match_cycle ON balls(match_id, cycle, seq);
      CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL DEFAULT 1,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        innings INTEGER NOT NULL,
        over_num INTEGER NOT NULL,
        bucket TEXT NOT NULL,
        points INTEGER,
        scored INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(match_id, cycle, user_id, innings, over_num)
      );
      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL DEFAULT 'fan',
        text TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS innings_summaries (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        cycle INTEGER NOT NULL DEFAULT 1,
        innings INTEGER NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(match_id, cycle, innings)
      );
    `);
  }

  await seedDefaults();
}

export async function closeDb() {
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    db = null;
  }
  if (sqlite) {
    sqlite.close();
    sqlite = null;
  }
}

async function seedDefaults() {
  const existingDemo = await getMatchById('demo');
  if (!existingDemo) {
    if (useMongo) {
      await db.collection('matches').updateOne(
        { id: 'demo' },
        {
          $setOnInsert: {
            id: 'demo',
            title: 'IND vs AUS · T20 Live',
            team_a: 'India',
            team_b: 'Australia',
            overs_per_innings: config.demoOversPerInnings,
            status: 'live',
            current_cycle: 1,
            last_seq: 0,
            created_at: new Date().toISOString()
          }
        },
        { upsert: true }
      );
    } else {
      sqlite.prepare(
        `INSERT OR IGNORE INTO matches (id, title, team_a, team_b, overs_per_innings, status, current_cycle, last_seq)
         VALUES ('demo', 'IND vs AUS · T20 Live', 'India', 'Australia', ?, 'live', 1, 0)`
      ).run(config.demoOversPerInnings);
    }
  } else if (existingDemo.oversPerInnings !== config.demoOversPerInnings || existingDemo.title !== 'IND vs AUS · T20 Live') {
    if (useMongo) {
      await db.collection('matches').updateOne(
        { id: 'demo' },
        { $set: { title: 'IND vs AUS · T20 Live', overs_per_innings: config.demoOversPerInnings } }
      );
    } else {
      sqlite.prepare('UPDATE matches SET title = ?, overs_per_innings = ? WHERE id = ?')
        .run('IND vs AUS · T20 Live', config.demoOversPerInnings, 'demo');
    }
  }

  try {
    if (!(await getUserByEmail('admin@krikbuzz.live'))) {
      await createUser({
        email: 'admin@krikbuzz.live',
        name: 'Match Admin',
        passwordHash: await hashPassword('Admin@123'),
        role: 'admin'
      });
    }
  } catch (err) {
    if (!isDuplicateError(err)) throw err;
  }

  try {
    if (!(await getUserByEmail('fan@krikbuzz.live'))) {
      await createUser({
        email: 'fan@krikbuzz.live',
        name: 'Cricket Fan',
        passwordHash: await hashPassword('Fan@123'),
        role: 'fan'
      });
    }
  } catch (err) {
    if (!isDuplicateError(err)) throw err;
  }
}

export function isDuplicateError(err) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return err.code === 11000 || msg.includes('duplicate') || msg.includes('unique');
}

export async function getUserByEmail(email) {
  const norm = String(email).toLowerCase().trim();
  if (useMongo) {
    return db.collection('users').findOne({ email: norm });
  }
  return sqlite.prepare('SELECT * FROM users WHERE email = ?').get(norm) || null;
}

export async function createUser({ email, name, passwordHash, role = 'fan' }) {
  const id = crypto.randomUUID();
  const norm = String(email).toLowerCase().trim();
  const cleanName = String(name).trim();
  if (useMongo) {
    await db.collection('users').insertOne({
      id, email: norm, name: cleanName, password_hash: passwordHash, role,
      created_at: new Date().toISOString()
    });
    return { id, email: norm, name: cleanName, role };
  }
  sqlite.prepare(
    `INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)`
  ).run(id, norm, cleanName, passwordHash, role);
  return { id, email: norm, name: cleanName, role };
}

export async function getMatches() {
  if (useMongo) {
    const docs = await db.collection('matches').find({}).sort({ created_at: 1 }).toArray();
    return docs.map(mapMatchDoc);
  }
  return sqlite.prepare('SELECT * FROM matches ORDER BY created_at ASC').all().map(mapMatchDoc);
}

export async function getMatchById(id) {
  if (useMongo) {
    return mapMatchDoc(await db.collection('matches').findOne({ id }));
  }
  return mapMatchDoc(sqlite.prepare('SELECT * FROM matches WHERE id = ?').get(id));
}

export async function getBallsSince(matchId, sinceSeq = 0, limit = config.maxReplayBalls) {
  const parsed = Number(sinceSeq);
  const since = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  const safeLimit = Math.max(1, Math.min(Number(limit) || config.maxReplayBalls, 1000));

  if (since === 0) {
    // Cap initial replay to the latest window so 41 days of demo balls never OOMs Node or browsers
    if (useMongo) {
      const docs = await db.collection('balls')
        .find({ match_id: matchId })
        .sort({ seq: -1 })
        .limit(safeLimit)
        .toArray();
      return docs.reverse().map(mapBallDoc);
    }
    return sqlite.prepare(
      'SELECT * FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT ?'
    ).all(matchId, safeLimit).reverse().map(mapBallDoc);
  }

  if (useMongo) {
    const docs = await db.collection('balls')
      .find({ match_id: matchId, seq: { $gt: since } })
      .sort({ seq: 1 })
      .limit(safeLimit)
      .toArray();
    return docs.map(mapBallDoc);
  }
  return sqlite.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?'
  ).all(matchId, since, safeLimit).map(mapBallDoc);
}

export async function getCycleBalls(matchId, cycle) {
  if (useMongo) {
    const docs = await db.collection('balls')
      .find({ match_id: matchId, cycle: Number(cycle) })
      .sort({ seq: 1 })
      .toArray();
    return docs.map(mapBallDoc);
  }
  return sqlite.prepare(
    'SELECT * FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq ASC'
  ).all(matchId, cycle).map(mapBallDoc);
}

export async function insertBallAtomic(ball) {
  if (useMongo) {
    const filter = ball.cycle !== undefined
      ? { id: ball.matchId, current_cycle: Number(ball.cycle) }
      : { id: ball.matchId };
    const updated = await db.collection('matches').findOneAndUpdate(
      filter,
      { $inc: { last_seq: 1 } },
      { returnDocument: 'after' }
    );
    if (!updated) return null;
    const seq = Number(updated.last_seq);
    const cycle = Number(updated.current_cycle || 1);
    const doc = {
      match_id: ball.matchId,
      cycle,
      seq,
      innings: Number(ball.innings),
      over_num: Number(ball.over),
      ball_in_over: Number(ball.ballInOver),
      runs: Number(ball.runs || 0),
      extras: Number(ball.extras || 0),
      extra_type: ball.extraType || null,
      is_legal: ball.isLegal !== false,
      is_wicket: Boolean(ball.isWicket),
      wicket_type: ball.wicketType || null,
      batsman: ball.batsman,
      bowler: ball.bowler,
      commentary: ball.commentary || '',
      created_at: new Date().toISOString()
    };
    const res = await db.collection('balls').insertOne(doc);
    return mapBallDoc({ ...doc, _id: res.insertedId });
  }

  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const m = sqlite.prepare('SELECT last_seq, current_cycle FROM matches WHERE id = ?').get(ball.matchId);
    if (!m || (ball.cycle !== undefined && Number(m.current_cycle) !== Number(ball.cycle))) {
      sqlite.exec('ROLLBACK');
      return null;
    }
    sqlite.prepare('UPDATE matches SET last_seq = last_seq + 1 WHERE id = ?').run(ball.matchId);
    const seq = Number(m.last_seq) + 1;
    const cycle = Number(m.current_cycle);
    sqlite.prepare(
      `INSERT INTO balls (
        match_id, cycle, seq, innings, over_num, ball_in_over, runs, extras,
        extra_type, is_legal, is_wicket, wicket_type, batsman, bowler, commentary
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      ball.matchId, cycle, seq, ball.innings, ball.over, ball.ballInOver,
      ball.runs || 0, ball.extras || 0, ball.extraType || null,
      ball.isLegal !== false ? 1 : 0, ball.isWicket ? 1 : 0, ball.wicketType || null,
      ball.batsman, ball.bowler, ball.commentary || ''
    );
    const row = sqlite.prepare('SELECT * FROM balls WHERE match_id = ? AND seq = ?').get(ball.matchId, seq);
    sqlite.exec('COMMIT');
    return mapBallDoc(row);
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export async function advanceMatchCycle(matchId) {
  if (useMongo) {
    const updated = await db.collection('matches').findOneAndUpdate(
      { id: matchId },
      { $inc: { current_cycle: 1 } },
      { returnDocument: 'after' }
    );
    return updated ? Number(updated.current_cycle) : null;
  }
  const existing = sqlite.prepare('SELECT current_cycle FROM matches WHERE id = ?').get(matchId);
  if (!existing) return null;
  sqlite.prepare('UPDATE matches SET current_cycle = current_cycle + 1 WHERE id = ?').run(matchId);
  const row = sqlite.prepare('SELECT current_cycle FROM matches WHERE id = ?').get(matchId);
  return Number(row.current_cycle);
}

export async function pruneOldCycles(matchId, keepFromCycle) {
  const cutoff = Math.floor(Number(keepFromCycle));
  if (!Number.isFinite(cutoff) || cutoff <= 1) return;
  if (useMongo) {
    await Promise.all([
      db.collection('balls').deleteMany({ match_id: matchId, cycle: { $lt: cutoff } }),
      db.collection('innings_summaries').deleteMany({ match_id: matchId, cycle: { $lt: cutoff } })
    ]);
    return;
  }
  sqlite.prepare('DELETE FROM balls WHERE match_id = ? AND cycle < ?').run(matchId, cutoff);
  sqlite.prepare('DELETE FROM innings_summaries WHERE match_id = ? AND cycle < ?').run(matchId, cutoff);
}

export async function updateBallCommentary(matchId, seq, commentary) {
  if (useMongo) {
    await db.collection('balls').updateOne(
      { match_id: matchId, seq: Number(seq) },
      { $set: { commentary } }
    );
    return;
  }
  sqlite.prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?').run(commentary, matchId, seq);
}

export async function createPrediction({ matchId, cycle, userId, userName, innings, over, bucket }) {
  const id = crypto.randomUUID();
  if (useMongo) {
    await db.collection('predictions').insertOne({
      id,
      match_id: matchId,
      cycle: Number(cycle),
      user_id: userId,
      user_name: userName,
      innings: Number(innings),
      over_num: Number(over),
      bucket,
      points: null,
      scored: false,
      created_at: new Date().toISOString()
    });
    return { id, matchId, cycle, userId, userName, innings, over, bucket, points: null, scored: false };
  }
  sqlite.prepare(
    `INSERT INTO predictions (id, match_id, cycle, user_id, user_name, innings, over_num, bucket)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, matchId, cycle, userId, userName, innings, over, bucket);
  return { id, matchId, cycle, userId, userName, innings, over, bucket, points: null, scored: false };
}

export async function getUserPredictions(matchId, cycle, userId) {
  if (useMongo) {
    const docs = await db.collection('predictions')
      .find({ match_id: matchId, cycle: Number(cycle), user_id: userId })
      .sort({ innings: 1, over_num: 1 })
      .toArray();
    return docs.map((p) => ({
      id: p.id, matchId: p.match_id, cycle: p.cycle,
      innings: p.innings, over: p.over_num, bucket: p.bucket,
      points: p.points, scored: Boolean(p.scored)
    }));
  }
  return sqlite.prepare(
    `SELECT id, match_id AS matchId, cycle, innings, over_num AS over, bucket, points, scored
     FROM predictions
     WHERE match_id = ? AND cycle = ? AND user_id = ?
     ORDER BY innings ASC, over_num ASC`
  ).all(matchId, cycle, userId).map((p) => ({ ...p, scored: Boolean(p.scored) }));
}

export async function getUnscoredPredictionsForOver(matchId, cycle, innings, over) {
  if (useMongo) {
    return db.collection('predictions').find({
      match_id: matchId,
      cycle: Number(cycle),
      innings: Number(innings),
      over_num: Number(over),
      scored: false
    }).toArray();
  }
  return sqlite.prepare(
    `SELECT * FROM predictions
     WHERE match_id = ? AND cycle = ? AND innings = ? AND over_num = ? AND scored = 0`
  ).all(matchId, cycle, innings, over);
}

export async function markPredictionScored(id, points) {
  if (useMongo) {
    await db.collection('predictions').updateOne(
      { id, scored: false },
      { $set: { points: Number(points), scored: true } }
    );
    return;
  }
  sqlite.prepare('UPDATE predictions SET points = ?, scored = 1 WHERE id = ? AND scored = 0').run(points, id);
}

export async function getLeaderboard(matchId, cycle) {
  const hasCycle = cycle !== undefined && cycle !== null && Number.isFinite(Number(cycle));
  if (useMongo) {
    const matchFilter = hasCycle
      ? { match_id: matchId, cycle: Number(cycle) }
      : { match_id: matchId };
    return db.collection('predictions').aggregate([
      { $match: matchFilter },
      {
        $group: {
          _id: { userId: '$user_id', name: '$user_name' },
          points: { $sum: { $ifNull: ['$points', 0] } },
          exactHits: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
          scoredCount: { $sum: { $cond: ['$scored', 1, 0] } },
          totalPredictions: { $sum: 1 }
        }
      },
      {
        $project: {
          _id: 0,
          userId: '$_id.userId',
          name: '$_id.name',
          points: 1,
          exactHits: 1,
          scoredCount: 1,
          totalPredictions: 1
        }
      },
      { $sort: { points: -1, exactHits: -1, scoredCount: -1 } }
    ]).toArray();
  }
  if (hasCycle) {
    return sqlite.prepare(
      `SELECT user_id AS userId, user_name AS name,
              COALESCE(SUM(points), 0) AS points,
              SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END) AS exactHits,
              SUM(CASE WHEN scored = 1 THEN 1 ELSE 0 END) AS scoredCount,
              COUNT(*) AS totalPredictions
       FROM predictions
       WHERE match_id = ? AND cycle = ?
       GROUP BY user_id, user_name
       ORDER BY points DESC, exactHits DESC, scoredCount DESC`
    ).all(matchId, Number(cycle));
  }
  return sqlite.prepare(
    `SELECT user_id AS userId, user_name AS name,
            COALESCE(SUM(points), 0) AS points,
            SUM(CASE WHEN points = 10 THEN 1 ELSE 0 END) AS exactHits,
            SUM(CASE WHEN scored = 1 THEN 1 ELSE 0 END) AS scoredCount,
            COUNT(*) AS totalPredictions
     FROM predictions
     WHERE match_id = ?
     GROUP BY user_id, user_name
     ORDER BY points DESC, exactHits DESC, scoredCount DESC`
  ).all(matchId);
}

export async function clearChatMessages(matchId) {
  if (useMongo) {
    await db.collection('chat_messages').deleteMany({ match_id: matchId });
    return;
  }
  sqlite.prepare('DELETE FROM chat_messages WHERE match_id = ?').run(matchId);
}

export async function insertChatMessage({ matchId, userId, userName, userRole = 'fan', text }) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  if (useMongo) {
    await db.collection('chat_messages').insertOne({
      id, match_id: matchId, user_id: userId, user_name: userName, user_role: userRole, text, created_at: createdAt
    });
    return { id, matchId, userId, userName, userRole, text, createdAt };
  }
  sqlite.prepare(
    `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, matchId, userId, userName, userRole, text, createdAt);
  return { id, matchId, userId, userName, userRole, text, createdAt };
}

export async function getRecentChat(matchId, limit = 50) {
  if (useMongo) {
    const docs = await db.collection('chat_messages')
      .find({ match_id: matchId })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();
    return docs.reverse().map((m) => ({
      id: m.id, matchId: m.match_id, userId: m.user_id,
      userName: m.user_name, userRole: m.user_role || 'fan', text: m.text, createdAt: m.created_at
    }));
  }
  return sqlite.prepare(
    `SELECT id, match_id AS matchId, user_id AS userId, user_name AS userName, user_role AS userRole, text, created_at AS createdAt
     FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?`
  ).all(matchId, limit).reverse();
}

export async function saveInningsSummary(matchId, cycle, innings, summary) {
  const id = crypto.randomUUID();
  if (useMongo) {
    await db.collection('innings_summaries').updateOne(
      { match_id: matchId, cycle: Number(cycle), innings: Number(innings) },
      {
        $set: { summary },
        $setOnInsert: { id, created_at: new Date().toISOString() }
      },
      { upsert: true }
    );
    return;
  }
  sqlite.prepare(
    `INSERT INTO innings_summaries (id, match_id, cycle, innings, summary)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(match_id, cycle, innings) DO UPDATE SET summary = excluded.summary`
  ).run(id, matchId, cycle, innings, summary);
}

export async function getInningsSummaries(matchId, cycle) {
  if (useMongo) {
    const docs = await db.collection('innings_summaries')
      .find({ match_id: matchId, cycle: Number(cycle) })
      .sort({ innings: 1 })
      .toArray();
    return docs.map((s) => ({
      cycle: s.cycle, innings: s.innings, summary: s.summary, createdAt: s.created_at
    }));
  }
  return sqlite.prepare(
    `SELECT cycle, innings, summary, created_at AS createdAt
     FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`
  ).all(matchId, cycle);
}

export async function getRecentMatchSummaries(matchId, currentCycle, limit = 5) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 10));
  const rows = useMongo
    ? (await db.collection('innings_summaries')
      .find({ match_id: matchId, cycle: { $lt: Number(currentCycle) } })
      .sort({ cycle: -1, innings: 1 })
      .limit(safeLimit * 2)
      .toArray()).map((s) => ({
        cycle: s.cycle, innings: s.innings, summary: s.summary, createdAt: s.created_at
      }))
    : sqlite.prepare(
      `SELECT cycle, innings, summary, created_at AS createdAt
       FROM innings_summaries
       WHERE match_id = ? AND cycle < ?
       ORDER BY cycle DESC, innings ASC
       LIMIT ?`
    ).all(matchId, currentCycle, safeLimit * 2);

  const grouped = new Map();
  for (const r of rows) {
    if (!grouped.has(r.cycle)) {
      if (grouped.size >= safeLimit) continue;
      grouped.set(r.cycle, { cycle: r.cycle, createdAt: r.createdAt, inningsSummaries: [] });
    }
    grouped.get(r.cycle).inningsSummaries.push({ innings: r.innings, summary: r.summary, createdAt: r.createdAt });
  }
  return Array.from(grouped.values());
}
