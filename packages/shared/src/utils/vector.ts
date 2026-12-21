export const EMBEDDING_DIM = 384;

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: expected ${a.length}, received ${b.length}`);
  }
  if (a.length === 0) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) {
    return 0;
  }

  return dot / denom;
}

export function normalizeVector(values: readonly number[]): number[] {
  let sumSq = 0;
  for (const v of values) {
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) {
    return values.map(() => 0);
  }
  return values.map((v) => v / norm);
}

/**
 * Generates a deterministic unit-length 384-dim mock vector seeded by an integer.
 * Useful for fast, zero-ML local tests and fixtures.
 */
export function createDeterministicVector(seed: number, dim: number = EMBEDDING_DIM): number[] {
  const values: number[] = new Array<number>(dim);
  let state = seed >>> 0 || 1;
  for (let i = 0; i < dim; i++) {
    // Simple xorshift32 PRNG for deterministic reproducible vectors
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    values[i] = ((state >>> 0) / 0xffffffff) * 2 - 1;
  }
  return normalizeVector(values);
}
