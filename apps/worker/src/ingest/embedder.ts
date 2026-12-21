import { EMBEDDING_DIM, normalizeVector } from '@devflow/shared';
import type { FeatureExtractionPipeline } from '@huggingface/transformers';

export interface Embedder {
  readonly modelName: string;
  readonly dimension: number;
  embedTexts(texts: readonly string[]): Promise<number[][]>;
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'that',
  'the',
  'this',
  'to',
  'what',
  'when',
  'where',
  'which',
  'with',
]);

function fnv1aHash(token: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function tokenize(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));

  const features: string[] = [];
  for (const token of rawTokens) {
    features.push(token);
    // Light stem for plural/ed/ing overlap in offline tests
    if (token.length > 4 && token.endsWith('s')) {
      features.push(token.slice(0, -1));
    }
    if (token.length > 5 && token.endsWith('ing')) {
      features.push(token.slice(0, -3));
    }
    if (token.length > 4 && token.endsWith('ed')) {
      features.push(token.slice(0, -2));
    }
    // Character trigram for partial-word similarity
    if (token.length >= 5) {
      for (let i = 0; i <= token.length - 4; i++) {
        features.push(`#${token.slice(i, i + 4)}`);
      }
    }
  }
  return features;
}

/**
 * Lightweight, zero-ML, deterministic signed-hash embedder for fast offline Vitest runs
 * and low-RAM local development. Preserves lexical cosine similarity so RAG threshold
 * tests behave realistically without downloading ONNX weights.
 */
export class DeterministicHashEmbedder implements Embedder {
  readonly modelName = 'deterministic-hash-384';
  readonly dimension: number;

  constructor(dimension: number = EMBEDDING_DIM) {
    this.dimension = dimension;
  }

  async embedTexts(texts: readonly string[]): Promise<number[][]> {
    return texts.map((text) => {
      const vec = new Array<number>(this.dimension).fill(0);
      const features = tokenize(text);
      for (const feature of features) {
        const index = fnv1aHash(feature, 0x811c9dc5) % this.dimension;
        const sign = (fnv1aHash(feature, 0x9e3779b9) & 1) === 0 ? 1 : -1;
        const weight = feature.startsWith('#') ? 0.35 : 1.0;
        vec[index] = (vec[index] ?? 0) + sign * weight;
      }
      return normalizeVector(vec);
    });
  }
}

/**
 * Optional local CPU embedder powered by `@huggingface/transformers`
 * (`Xenova/all-MiniLM-L6-v2`, 384-dim, mean pooled + L2 normalized).
 * Loaded lazily on first `embedTexts` call so tests and lightweight dev never download weights.
 */
export class TransformersEmbedder implements Embedder {
  readonly modelName: string;
  readonly dimension: number;
  private pipelinePromise: Promise<FeatureExtractionPipeline> | null = null;

  constructor(modelName = 'Xenova/all-MiniLM-L6-v2', dimension: number = EMBEDDING_DIM) {
    this.modelName = modelName;
    this.dimension = dimension;
  }

  private async getPipeline(): Promise<FeatureExtractionPipeline> {
    if (!this.pipelinePromise) {
      this.pipelinePromise = import('@huggingface/transformers').then(async (mod) =>
        mod.pipeline('feature-extraction', this.modelName),
      );
    }
    return this.pipelinePromise;
  }

  async embedTexts(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    const extractor = await this.getPipeline();
    const output = await extractor([...texts], { pooling: 'mean', normalize: true });
    const vectors = output.tolist();
    return vectors.map((vec) => {
      if (vec.length !== this.dimension) {
        throw new Error(
          `Embedder ${this.modelName} returned ${vec.length} dims, expected ${this.dimension}.`,
        );
      }
      return normalizeVector(vec);
    });
  }
}
