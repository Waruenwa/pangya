const environments = ['development', 'test', 'production'] as const;
const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

export interface BackendConfig {
  host: string;
  port: number;
  nodeEnv: typeof environments[number];
  mongodbUri: string;
  corsOrigins: readonly string[];
  logLevel: typeof logLevels[number];
  dbConnectTimeoutMs: number;
  sessionSecret: string;
  sessionTtlSeconds: number;
  roomReconnectGraceMs: number;
  matchLoadingTimeoutMs: number;
}

function oneOf<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  const match = allowed.find(candidate => candidate === value);
  if (!match) throw new Error(`Invalid ${name}`);
  return match;
}

function integer(name: string, value: string, min: number, max: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`Invalid ${name}`);
  }
  return number;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  const nodeEnv = oneOf('NODE_ENV', env.NODE_ENV ?? 'development', environments);
  const host = env.HOST ?? '127.0.0.1';
  if (!host.trim() || /\s/.test(host)) throw new Error('Invalid HOST');
  const sessionSecret = env.SESSION_SECRET;
  if (!sessionSecret || !/^[a-fA-F0-9]{64}$/.test(sessionSecret)) throw new Error('Invalid SESSION_SECRET');
  const mongodbUri = env.MONGODB_URI;
  if (!mongodbUri || !/^mongodb(?:\+srv)?:\/\/.+/.test(mongodbUri)) throw new Error('Invalid MONGODB_URI');

  const corsOrigins = [...new Set((env.CORS_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',').map(origin => origin.trim()).filter(Boolean))];
  for (const origin of corsOrigins) {
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin) throw new Error();
    } catch {
      throw new Error('Invalid CORS_ORIGINS');
    }
  }
  if (!corsOrigins.length) throw new Error('Invalid CORS_ORIGINS');

  return {
    host, nodeEnv, mongodbUri, corsOrigins, sessionSecret,
    matchLoadingTimeoutMs: integer('MATCH_LOADING_TIMEOUT_MS', env.MATCH_LOADING_TIMEOUT_MS ?? '90000', 1000, 600000),
    roomReconnectGraceMs: integer('ROOM_RECONNECT_GRACE_MS', env.ROOM_RECONNECT_GRACE_MS ?? '120000', 1000, 600000),
    sessionTtlSeconds: integer('SESSION_TTL_SECONDS', env.SESSION_TTL_SECONDS ?? '604800', 1, 2592000),
    port: integer('PORT', env.PORT ?? '4000', nodeEnv === 'test' ? 0 : 1, 65535),
    logLevel: oneOf('LOG_LEVEL', env.LOG_LEVEL ?? 'info', logLevels),
    dbConnectTimeoutMs: integer('DB_CONNECT_TIMEOUT_MS', env.DB_CONNECT_TIMEOUT_MS ?? '5000', 100, 60000),
  };
}
