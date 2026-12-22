import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error('Fatal: JWT_SECRET must be set when NODE_ENV=production');
}

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv,
  isProduction,
  jwtSecret: process.env.JWT_SECRET || 'dev-krikbuzz-secret-change-in-production',
  mongodbUri: process.env.MONGODB_URI || '',
  mongodbDbName: process.env.MONGODB_DB_NAME || 'krikbuzz',
  sqlitePath: process.env.SQLITE_PATH || './krikbuzz.db',
  redisUrl: process.env.REDIS_URL || '',
  bigBalls: {
    apiKey: process.env.BIGBALLSDATA_API_KEY || '',
    baseUrl: 'https://api.bigballsdata.com',
    dailyRequestLimit: 1000,
    reserveRequests: 50,
    minPollIntervalMs: 15_000,
    idlePollIntervalMs: 3_600_000,
    cachePath: process.env.BIGBALLSDATA_CACHE_PATH || './bbd-cache.json'
  },
  enableSimulator: process.env.ENABLE_SIMULATOR !== 'false',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // Hardcoded match pacing, retention & replay constants (so stale host env vars cannot override them)
  demoOversPerInnings: isTest ? Math.max(1, Number(process.env.DEMO_OVERS_PER_INNINGS || 5)) : 20,
  simulatorIntervalMs: 2950,
  realisticPace: false,
  ballRetentionCycles: isTest ? Math.max(1, Number(process.env.BALL_RETENTION_CYCLES || 2)) : 10,
  maxReplayBalls: 300,

  // AI provider keys from env; model pools & quotas hardcoded
  groq: {
    apiKey: process.env.GROQ_API_KEY || '',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'qwen/qwen3.8-27b',
    commentaryModel: 'openai/gpt-oss-20b',
    moderationModel: 'openai/gpt-oss-safeguard-20b',
    summaryModel: 'openai/gpt-oss-120b'
  },
  commentaryLlmMode: 'events',
  commentaryDailyCap: 40,
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: 'gemini-3.5-flash-lite'
  }
};
