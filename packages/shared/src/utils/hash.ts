import { createHash } from 'node:crypto';

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const result: Record<string, unknown> = {};

  for (const key of sortedKeys) {
    const entry = record[key];
    if (entry !== undefined) {
      result[key] = canonicalize(entry);
    }
  }

  return result;
}

export function computeContentHash(input: string | object): string {
  const payload = typeof input === 'string' ? input : JSON.stringify(canonicalize(input));
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}
