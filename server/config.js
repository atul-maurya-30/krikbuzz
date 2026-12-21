import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error('Fatal: JWT_SECRET must be set when NODE_ENV=production');
}

export const config = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  jwtSecret: process.env.JWT_SECRET || 'dev-krikbuzz-secret-change-in-production',
  mongodbUri: process.env.MONGODB_URI || '',
  mongodbDbName: process.env.MONGODB_DB_NAME || 'krikbuzz',
  sqlitePath: process.env.SQLITE_PATH || './krikbuzz.db',
  ballRetentionCycles: Math.max(1, Number(process.env.BALL_RETENTION_CYCLES || 3)),
  maxReplayBalls: Math.max(50, Number(process.env.MAX_REPLAY_BALLS || 300)),
  redisUrl: process.env.REDIS_URL || '',
  demoOversPerInnings: Math.max(1, Number(process.env.DEMO_OVERS_PER_INNINGS || 5)),
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 2500)),
  enableSimulator: process.env.ENABLE_SIMULATOR !== 'false',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  groq: {
    apiKey: process.env.GROQ_API_KEY || '',
    baseUrl: (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
    model: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
    commentaryModel: process.env.GROQ_COMMENTARY_MODEL || 'openai/gpt-oss-20b',
    moderationModel: process.env.GROQ_MODERATION_MODEL || 'openai/gpt-oss-safeguard-20b',
    summaryModel: process.env.GROQ_SUMMARY_MODEL || 'openai/gpt-oss-120b'
  },
  commentaryLlmMode: process.env.COMMENTARY_LLM_MODE || 'events',
  commentaryDailyCap: Math.max(0, Number(process.env.COMMENTARY_DAILY_CAP ?? 40)),
  nvidia: {
    apiKey: process.env.NVIDIA_API_KEY || '',
    baseUrl: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, ''),
    model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b',
    fastModel: process.env.NVIDIA_FAST_MODEL || ''
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  }
};
