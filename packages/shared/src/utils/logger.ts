export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogRecord {
  ts: string;
  level: LogLevel;
  service: string;
  msg: string;
  request_id?: string;
  issue_key?: string;
  transport?: 'stdio' | 'http';
  status?: number | string;
  latency_ms?: number;
  [key: string]: unknown;
}

export interface Logger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(?:authorization|cookie|secret|password|token|signature|api[_-]?key|x-jira-email|jira_email)/i;

const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;

export function redactValue(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEY_PATTERN.test(key)) {
    return '[REDACTED]';
  }
  if (typeof value === 'string') {
    return value.replace(BEARER_PATTERN, 'Bearer [REDACTED]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(v, k);
    }
    return out;
  }
  return value;
}

export interface CreateLoggerOptions {
  service: string;
  level?: LogLevel;
  writeFn?: (line: string) => void;
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const minPriority = LEVEL_PRIORITY[options.level ?? 'info'];
  const writeFn =
    options.writeFn ??
    ((line: string) => {
      process.stderr.write(line + '\n');
    });

  const emit = (level: LogLevel, msg: string, meta?: Record<string, unknown>): void => {
    if (LEVEL_PRIORITY[level] < minPriority) {
      return;
    }
    const sanitizedMeta = meta ? (redactValue(meta) as Record<string, unknown>) : {};
    const record: LogRecord = {
      ...sanitizedMeta,
      ts: new Date().toISOString(),
      level,
      service: options.service,
      msg: String(redactValue(msg)),
    };
    writeFn(JSON.stringify(record));
  };

  return {
    debug: (msg, meta) => emit('debug', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta),
  };
}
